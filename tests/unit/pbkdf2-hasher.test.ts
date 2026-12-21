import { describe, expect, it } from "vitest";
import { WebCryptoPbkdf2Hasher } from "@/src/infrastructure/auth/pbkdf2-hasher";

describe("WebCryptoPbkdf2Hasher", () => {
  const hasher = new WebCryptoPbkdf2Hasher(20_000);

  it("hashes passwords with unique random salts and verifies matching input", async () => {
    const hashA = await hasher.hash("S3cur3-LyricPass!");
    const hashB = await hasher.hash("S3cur3-LyricPass!");

    expect(hashA).not.toBe(hashB);
    expect(hashA.startsWith("pbkdf2$20000$")).toBe(true);
    await expect(hasher.verify({ hash: hashA, password: "S3cur3-LyricPass!" })).resolves.toBe(true);
    await expect(hasher.verify({ hash: hashA, password: "wrong-password" })).resolves.toBe(false);
  });

  it("rejects malformed or tampered hashes safely", async () => {
    await expect(
      hasher.verify({ hash: "scrypt$invalid$format", password: "test" }),
    ).resolves.toBe(false);
    await expect(
      hasher.verify({ hash: "pbkdf2$100$abcd$ef01", password: "test" }),
    ).resolves.toBe(false);
  });
});
