"use client";

import type { MeetingAudioSource } from "@/src/domain/entities/meeting";
import {
  DEFAULT_VAD_CONFIG,
  VadStateMachine,
  type VadConfig,
  type VadPhase,
} from "@/src/lib/audio/vad-state-machine";
import {
  arrayBufferToBase64,
  downsampleToRate,
  encodePcmToWav,
  TARGET_AUDIO_SAMPLE_RATE,
} from "@/src/lib/audio/wav-encoder";

export interface CapturedUtterancePayload {
  readonly audioBase64: string;
  readonly mimeType: "audio/wav";
  readonly durationMs: number;
  readonly audioSource: MeetingAudioSource;
}

export interface LiveAudioControllerCallbacks {
  readonly onPhaseChange: (phase: VadPhase | "idle") => void;
  readonly onLevelChange: (normalizedLevel: number) => void;
  readonly onUtteranceReady: (payload: CapturedUtterancePayload) => void;
  readonly onStreamEnded: (reason?: string) => void;
}

export function isTabAudioSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices !== "undefined" &&
    typeof navigator.mediaDevices.getDisplayMedia === "function"
  );
}

/**
 * Browser audio capture orchestrator supporting Microphone, Online Meeting Tab Audio
 * (Zoom / Google Meet / Teams via getDisplayMedia), and Mixed (Mic + Tab) modes.
 * Automatically detects speech via VadStateMachine and emits 16kHz mono WAV segments.
 */
export class LiveAudioController {
  private readonly vad: VadStateMachine;
  private audioContext: AudioContext | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private activeStreams: MediaStream[] = [];
  private currentSource: MeetingAudioSource = "mic";
  private lastPhase: VadPhase | "idle" = "idle";
  private lastLevelEmitMs = 0;
  private running = false;

  constructor(
    private readonly callbacks: LiveAudioControllerCallbacks,
    vadConfig?: Partial<VadConfig>,
  ) {
    this.vad = new VadStateMachine({
      ...DEFAULT_VAD_CONFIG,
      ...vadConfig,
      sampleRate: TARGET_AUDIO_SAMPLE_RATE,
    });
  }

  public isRunning(): boolean {
    return this.running;
  }

  public updateVadConfig(partial: Partial<VadConfig>): void {
    this.vad.updateConfig({
      ...partial,
      sampleRate: TARGET_AUDIO_SAMPLE_RATE,
    });
  }

  public async start(source: MeetingAudioSource): Promise<void> {
    if (this.running) {
      await this.stop(false);
    }

    if (typeof window === "undefined" || !navigator.mediaDevices) {
      throw new Error("Browser ini belum mendukung akses audio secara langsung.");
    }

    this.currentSource = source;
    const streamsToMix: MediaStream[] = [];

    try {
      if (source === "mic" || source === "mixed") {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        streamsToMix.push(micStream);
      }

      if (source === "tab" || source === "mixed") {
        if (!isTabAudioSupported()) {
          throw new Error(
            "Tangkap audio tab meeting hanya didukung di browser desktop (Chrome/Edge). Gunakan mode Mikrofon pada perangkat ini.",
          );
        }

        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          } as MediaTrackConstraints,
        });

        const audioTracks = displayStream.getAudioTracks();
        if (audioTracks.length === 0) {
          stopAllTracks(displayStream);
          throw new Error(
            "Audio tab tidak terdeteksi. Saat memilih tab meeting (Zoom/Meet/Teams), pastikan kotak 'Share tab audio / Bagikan audio tab' dicentang.",
          );
        }

        // Video track is required by browsers to open the picker, but we do not process video frames.
        for (const audioTrack of audioTracks) {
          audioTrack.onended = () => {
            if (this.running) {
              void this.stop(true).then(() => {
                this.callbacks.onStreamEnded(
                  "Berbagi audio tab dihentikan. Klik Mulai Mendengarkan untuk menyambungkan kembali.",
                );
              });
            }
          };
        }

        streamsToMix.push(displayStream);
      }
    } catch (error) {
      for (const stream of streamsToMix) {
        stopAllTracks(stream);
      }
      throw normalizePermissionError(error);
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    const mixerGain = ctx.createGain();
    mixerGain.gain.value = 1;

    for (const stream of streamsToMix) {
      const audioOnlyStream = new MediaStream(stream.getAudioTracks());
      const sourceNode = ctx.createMediaStreamSource(audioOnlyStream);
      sourceNode.connect(mixerGain);
    }

    // ScriptProcessorNode keeps zero extra public-asset worklet wiring while running cleanly across browsers.
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    const silentOut = ctx.createGain();
    silentOut.gain.value = 0;

    this.vad.reset();
    this.running = true;
    this.activeStreams = streamsToMix;
    this.audioContext = ctx;
    this.processorNode = processor;
    this.lastPhase = "listening";
    this.callbacks.onPhaseChange("listening");

    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      if (!this.running) return;
      const input = event.inputBuffer.getChannelData(0);
      const downsampled = downsampleToRate(input, ctx.sampleRate, TARGET_AUDIO_SAMPLE_RATE);
      const step = this.vad.processFrame(downsampled);

      if (step.phase !== this.lastPhase) {
        this.lastPhase = step.phase;
        this.callbacks.onPhaseChange(step.phase);
      }

      const now = performance.now();
      if (now - this.lastLevelEmitMs >= 65) {
        this.lastLevelEmitMs = now;
        const normalized = Math.min(1, step.rms * 10);
        this.callbacks.onLevelChange(normalized);
      }

      if (step.emitted) {
        this.emitUtterance(step.emitted.samples, step.emitted.durationMs);
      }
    };

    mixerGain.connect(processor);
    processor.connect(silentOut);
    silentOut.connect(ctx.destination);
  }

  public async stop(flushPending = true): Promise<void> {
    if (!this.running && this.activeStreams.length === 0) {
      return;
    }

    this.running = false;

    if (flushPending) {
      const pending = this.vad.flushCurrent();
      if (pending) {
        this.emitUtterance(pending.samples, pending.durationMs);
      }
    } else {
      this.vad.reset();
    }

    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // Ignore disconnect error on already closed node
      }
      this.processorNode = null;
    }

    for (const stream of this.activeStreams) {
      stopAllTracks(stream);
    }
    this.activeStreams = [];

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      await ctx.close().catch(() => undefined);
    }

    this.lastPhase = "idle";
    this.callbacks.onLevelChange(0);
    this.callbacks.onPhaseChange("idle");
  }

  private emitUtterance(samples: Float32Array, durationMs: number): void {
    const wavBuffer = encodePcmToWav(samples, TARGET_AUDIO_SAMPLE_RATE);
    const audioBase64 = arrayBufferToBase64(wavBuffer);
    this.callbacks.onUtteranceReady({
      audioBase64,
      mimeType: "audio/wav",
      durationMs,
      audioSource: this.currentSource,
    });
  }
}

function stopAllTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.onended = null;
    track.stop();
  }
}

function normalizePermissionError(error: unknown): Error {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return new Error(
        "Izin audio ditolak atau dibatalkan. Izinkan akses mikrofon / tab audio di browser untuk mulai mendengarkan.",
      );
    }
    if (error.name === "NotFoundError") {
      return new Error("Perangkat mikrofon tidak ditemukan pada perangkat ini.");
    }
  }
  return error instanceof Error
    ? error
    : new Error("Gagal memulai perekaman audio otomatis.");
}
