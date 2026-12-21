/**
 * Web Crypto PBKDF2-SHA256 password hasher optimized for Cloudflare Workers.
 * Runs in native BoringSSL inside workerd so password hashing stays well below
 * the Free Plan JS CPU budget while maintaining OWASP/NIST cryptographic strength.
 *
 * Stored format: `pbkdf2$<iterations>$<saltHex>$<derivedKeyHex>`
 */
const ALGORITHM_TAG = "pbkdf2";
const DEFAULT_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const KEY_BITS = 256;

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(data: { readonly hash: string; readonly password: string }): Promise<boolean>;
}

export class WebCryptoPbkdf2Hasher implements PasswordHasher {
  private readonly iterations: number;

  constructor(iterations = DEFAULT_ITERATIONS) {
    this.iterations = iterations;
  }

  public async hash(password: string): Promise<string> {
    const normalized = password.normalize("NFKC");
    const salt = new Uint8Array(SALT_BYTES);
    crypto.getRandomValues(salt);

    const derived = await derivePbkdf2Bytes(normalized, salt, this.iterations);
    return `${ALGORITHM_TAG}$${this.iterations}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
  }

  public async verify(data: { readonly hash: string; readonly password: string }): Promise<boolean> {
    const parts = data.hash.split("$");
    if (parts.length !== 4) return false;

    const [algorithm, iterationsRaw, saltHex, expectedHex] = parts;
    if (algorithm !== ALGORITHM_TAG) return false;

    const iterations = Number.parseInt(iterationsRaw ?? "", 10);
    if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 1_000_000) {
      return false;
    }

    const salt = hexToBytes(saltHex ?? "");
    const expected = hexToBytes(expectedHex ?? "");
    if (!salt || !expected || salt.length !== SALT_BYTES || expected.length !== KEY_BITS / 8) {
      return false;
    }

    const derived = await derivePbkdf2Bytes(data.password.normalize("NFKC"), salt, iterations);
    return constantTimeEqual(derived, expected);
  }
}

async function derivePbkdf2Bytes(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const derivedBuffer = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt as BufferSource,
      iterations,
    },
    keyMaterial,
    KEY_BITS,
  );

  return new Uint8Array(derivedBuffer);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    out += byte.toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}
