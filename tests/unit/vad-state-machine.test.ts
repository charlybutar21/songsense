import { describe, expect, it } from "vitest";
import { VadStateMachine } from "@/src/lib/audio/vad-state-machine";

function makeFrame(sampleCount: number, amplitude: number): Float32Array {
  const frame = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    frame[i] = i % 2 === 0 ? amplitude : -amplitude;
  }
  return frame;
}

describe("VadStateMachine", () => {
  // 1600 samples at 16kHz = 100ms per frame
  const FRAME_100MS = 1600;

  it("retains pre-roll audio before speech onset and emits once silence hangover elapses", () => {
    const vad = new VadStateMachine({
      sampleRate: 16_000,
      speechThreshold: 0.02,
      preRollMs: 300,
      minSpeechMs: 300,
      silenceHangoverMs: 500,
      maxUtteranceMs: 10_000,
    });

    // 4 quiet frames (400ms) -> pre-roll should retain ~300ms
    for (let i = 0; i < 4; i++) {
      const step = vad.processFrame(makeFrame(FRAME_100MS, 0.002));
      expect(step.phase).toBe("listening");
      expect(step.emitted).toBeNull();
    }

    // 4 voiced frames (400ms) -> enters recording
    for (let i = 0; i < 4; i++) {
      const step = vad.processFrame(makeFrame(FRAME_100MS, 0.08));
      expect(step.phase).toBe("recording");
      expect(step.emitted).toBeNull();
    }

    // 4 quiet frames (400ms) -> still waiting for 500ms silence hangover
    for (let i = 0; i < 4; i++) {
      const step = vad.processFrame(makeFrame(FRAME_100MS, 0.001));
      expect(step.phase).toBe("recording");
      expect(step.emitted).toBeNull();
    }

    // 5th quiet frame (500ms total silence) -> emits utterance including pre-roll and trimmed trailing silence
    const finalStep = vad.processFrame(makeFrame(FRAME_100MS, 0.001));
    expect(finalStep.phase).toBe("listening");
    expect(finalStep.emitted).not.toBeNull();
    // 300ms pre-roll + 400ms speech + 120ms retained tail silence = 820ms (380ms dead air trimmed)
    expect(finalStep.emitted?.durationMs).toBe(820);
  });

  it("discards brief clicks or coughs shorter than minSpeechMs", () => {
    const vad = new VadStateMachine({
      sampleRate: 16_000,
      speechThreshold: 0.02,
      preRollMs: 200,
      minSpeechMs: 300,
      silenceHangoverMs: 300,
      maxUtteranceMs: 10_000,
    });

    // Only 100ms of noise
    vad.processFrame(makeFrame(FRAME_100MS, 0.1));
    expect(vad.getPhase()).toBe("recording");

    // 300ms silence -> returns to listening with null emission
    vad.processFrame(makeFrame(FRAME_100MS, 0));
    vad.processFrame(makeFrame(FRAME_100MS, 0));
    const end = vad.processFrame(makeFrame(FRAME_100MS, 0));

    expect(end.phase).toBe("listening");
    expect(end.emitted).toBeNull();
  });

  it("splits long continuous speech automatically at maxUtteranceMs", () => {
    const vad = new VadStateMachine({
      sampleRate: 16_000,
      speechThreshold: 0.02,
      preRollMs: 0,
      minSpeechMs: 300,
      silenceHangoverMs: 800,
      maxUtteranceMs: 600,
    });

    let emittedCount = 0;
    for (let i = 0; i < 6; i++) {
      const step = vad.processFrame(makeFrame(FRAME_100MS, 0.06));
      if (step.emitted) {
        emittedCount++;
        expect(step.emitted.durationMs).toBe(600);
      }
    }

    expect(emittedCount).toBe(1);
    expect(vad.getPhase()).toBe("listening");
  });

  it("flushes active speech when user manually pauses", () => {
    const vad = new VadStateMachine({
      sampleRate: 16_000,
      speechThreshold: 0.02,
      preRollMs: 100,
      minSpeechMs: 200,
      silenceHangoverMs: 1000,
      maxUtteranceMs: 10_000,
    });

    vad.processFrame(makeFrame(FRAME_100MS, 0.05));
    vad.processFrame(makeFrame(FRAME_100MS, 0.05));
    vad.processFrame(makeFrame(FRAME_100MS, 0.05));

    const flushed = vad.flushCurrent();
    expect(flushed).not.toBeNull();
    expect(flushed?.durationMs).toBe(300);
    expect(vad.getPhase()).toBe("listening");
  });
});
