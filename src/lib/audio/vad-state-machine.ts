import { TARGET_AUDIO_SAMPLE_RATE } from "@/src/lib/audio/wav-encoder";

export type VadPhase = "listening" | "recording";

export interface VadConfig {
  readonly sampleRate: number;
  /** RMS volume threshold above which audio counts as speech (typical: 0.012 - 0.035). */
  readonly speechThreshold: number;
  /** Milliseconds of audio retained before speech onset so first syllables are never clipped. */
  readonly preRollMs: number;
  /** Minimum total speech duration required before emitting an utterance (filters short clicks). */
  readonly minSpeechMs: number;
  /** Continuous silence duration after speech that finalizes and emits the utterance. */
  readonly silenceHangoverMs: number;
  /** Hard cap on a single utterance so long monologues still stream translations periodically. */
  readonly maxUtteranceMs: number;
  /** Tail silence kept after the last speech frame to trim dead air and shrink WAV uploads. */
  readonly trailingSilenceKeepMs?: number;
}

export interface EmittedUtterance {
  readonly samples: Float32Array;
  readonly durationMs: number;
}

export interface VadStepResult {
  readonly phase: VadPhase;
  readonly rms: number;
  readonly isSpeechFrame: boolean;
  readonly emitted: EmittedUtterance | null;
}

export const DEFAULT_VAD_CONFIG: VadConfig = {
  sampleRate: TARGET_AUDIO_SAMPLE_RATE,
  speechThreshold: 0.016,
  preRollMs: 250,
  minSpeechMs: 250,
  silenceHangoverMs: 550,
  maxUtteranceMs: 6_500,
  trailingSilenceKeepMs: 120,
};

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    sumSquares += v * v;
  }
  return Math.sqrt(sumSquares / samples.length);
}

/**
 * Pure client-side Voice Activity Detection (VAD) state machine.
 * Automatically transitions between quiet listening and active utterance recording,
 * retaining pre-roll frames and flushing utterances on silence or max duration.
 */
export class VadStateMachine {
  private config: VadConfig;
  private phase: VadPhase = "listening";
  private preRollChunks: Float32Array[] = [];
  private preRollSamples = 0;
  private recordingChunks: Float32Array[] = [];
  private recordingSamples = 0;
  private voicedMs = 0;
  private silenceMs = 0;

  constructor(config?: Partial<VadConfig>) {
    this.config = { ...DEFAULT_VAD_CONFIG, ...config };
  }

  public getPhase(): VadPhase {
    return this.phase;
  }

  public updateConfig(partial: Partial<VadConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  public reset(): void {
    this.phase = "listening";
    this.preRollChunks = [];
    this.preRollSamples = 0;
    this.recordingChunks = [];
    this.recordingSamples = 0;
    this.voicedMs = 0;
    this.silenceMs = 0;
  }

  public processFrame(frame: Float32Array): VadStepResult {
    if (frame.length === 0) {
      return {
        phase: this.phase,
        rms: 0,
        isSpeechFrame: false,
        emitted: null,
      };
    }

    const rms = computeRms(frame);
    const frameMs = (frame.length / this.config.sampleRate) * 1000;
    const isSpeechFrame = rms >= this.config.speechThreshold;
    const copy = new Float32Array(frame);

    if (this.phase === "listening") {
      if (isSpeechFrame) {
        this.phase = "recording";
        this.recordingChunks = [...this.preRollChunks, copy];
        this.recordingSamples = this.preRollSamples + copy.length;
        this.preRollChunks = [];
        this.preRollSamples = 0;
        this.voicedMs = frameMs;
        this.silenceMs = 0;
      } else {
        this.pushPreRoll(copy);
      }

      return {
        phase: this.phase,
        rms,
        isSpeechFrame,
        emitted: null,
      };
    }

    // Currently recording an active utterance
    this.recordingChunks.push(copy);
    this.recordingSamples += copy.length;

    if (isSpeechFrame) {
      this.voicedMs += frameMs;
      this.silenceMs = 0;
    } else {
      this.silenceMs += frameMs;
    }

    const totalRecordedMs = (this.recordingSamples / this.config.sampleRate) * 1000;

    if (this.silenceMs >= this.config.silenceHangoverMs) {
      const trimMs = Math.max(0, this.silenceMs - (this.config.trailingSilenceKeepMs ?? 120));
      const emitted = this.finalizeCurrentUtterance(trimMs);
      return {
        phase: this.phase,
        rms,
        isSpeechFrame,
        emitted,
      };
    }

    if (totalRecordedMs >= this.config.maxUtteranceMs) {
      const emitted = this.finalizeCurrentUtterance(0);
      return {
        phase: this.phase,
        rms,
        isSpeechFrame,
        emitted,
      };
    }

    return {
      phase: this.phase,
      rms,
      isSpeechFrame,
      emitted: null,
    };
  }

  /**
   * Flushes any in-progress utterance (for example, when the user clicks Pause or Stop).
   */
  public flushCurrent(): EmittedUtterance | null {
    if (this.phase !== "recording") {
      return null;
    }
    return this.finalizeCurrentUtterance();
  }

  private finalizeCurrentUtterance(trimTrailingMs = 0): EmittedUtterance | null {
    const shouldEmit = this.voicedMs >= this.config.minSpeechMs && this.recordingSamples > 0;
    let merged: Float32Array | null = null;
    if (shouldEmit) {
      const fullMerged = mergeFloat32Chunks(this.recordingChunks, this.recordingSamples);
      const trimSamples = Math.min(
        Math.max(0, Math.round((trimTrailingMs / 1000) * this.config.sampleRate)),
        Math.max(0, fullMerged.length - Math.round((this.config.minSpeechMs / 1000) * this.config.sampleRate)),
      );
      merged = trimSamples > 0 ? fullMerged.subarray(0, fullMerged.length - trimSamples) : fullMerged;
    }
    const durationMs = merged ? Math.round((merged.length / this.config.sampleRate) * 1000) : 0;

    this.phase = "listening";
    this.recordingChunks = [];
    this.recordingSamples = 0;
    this.voicedMs = 0;
    this.silenceMs = 0;

    return merged ? { samples: merged, durationMs } : null;
  }

  private pushPreRoll(chunk: Float32Array): void {
    const maxPreRollSamples = Math.max(
      1,
      Math.round((this.config.preRollMs / 1000) * this.config.sampleRate),
    );
    this.preRollChunks.push(chunk);
    this.preRollSamples += chunk.length;

    while (this.preRollChunks.length > 1 && this.preRollSamples - (this.preRollChunks[0]?.length ?? 0) >= maxPreRollSamples) {
      const dropped = this.preRollChunks.shift();
      if (dropped) {
        this.preRollSamples -= dropped.length;
      }
    }
  }
}

function mergeFloat32Chunks(chunks: readonly Float32Array[], totalLength: number): Float32Array {
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}
