import { describe, expect, it } from "vitest";
import {
  arrayBufferToBase64,
  downsampleToRate,
  encodePcmToWav,
  TARGET_AUDIO_SAMPLE_RATE,
} from "@/src/lib/audio/wav-encoder";

function readAscii(view: DataView, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

describe("WAV encoder & downsampler", () => {
  it("downsamples 48kHz audio cleanly to 16kHz mono", () => {
    const input = new Float32Array(4800);
    input.fill(0.5);

    const output = downsampleToRate(input, 48_000, TARGET_AUDIO_SAMPLE_RATE);
    expect(output.length).toBe(1600);
    expect(output[0]).toBeCloseTo(0.5, 4);
    expect(output[1599]).toBeCloseTo(0.5, 4);
  });

  it("encodes mono Float32 PCM into a valid 16-bit RIFF/WAVE header and clamps peaks", () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1.5, -1.5]);
    const wav = encodePcmToWav(samples, 16_000);
    const view = new DataView(wav);

    expect(wav.byteLength).toBe(44 + samples.length * 2);
    expect(readAscii(view, 0, 4)).toBe("RIFF");
    expect(readAscii(view, 8, 4)).toBe("WAVE");
    expect(readAscii(view, 12, 4)).toBe("fmt ");
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16_000); // sample rate
    expect(view.getUint16(34, true)).toBe(16); // bits per sample
    expect(readAscii(view, 36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(samples.length * 2);

    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(44 + 6, true)).toBe(32_767); // clamped +1.0
    expect(view.getInt16(44 + 8, true)).toBe(-32_768); // clamped -1.0
  });

  it("converts ArrayBuffer to valid base64 without losing bytes", () => {
    const samples = new Float32Array(2000).fill(0.25);
    const wav = encodePcmToWav(samples, 16_000);
    const base64 = arrayBufferToBase64(wav);

    expect(base64.length).toBeGreaterThan(100);
    const decoded = Buffer.from(base64, "base64");
    expect(decoded.byteLength).toBe(wav.byteLength);
    expect(decoded.subarray(0, 4).toString("ascii")).toBe("RIFF");
  });
});
