import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken } from "./crypto";

const TEST_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const OTHER_KEY = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

describe("AES-256-GCM token encryption", () => {
  it("encrypts and decrypts arbitrary token strings cleanly", () => {
    const plaintext = "mal_access_token_eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig";
    const encrypted = encryptToken(plaintext, TEST_KEY);

    expect(encrypted).not.toContain(plaintext);
    expect(encrypted.split(":")).toHaveLength(3);
    expect(decryptToken(encrypted, TEST_KEY)).toBe(plaintext);
  });

  it("uses a fresh random IV on every encryption", () => {
    const a = encryptToken("same-secret-token", TEST_KEY);
    const b = encryptToken("same-secret-token", TEST_KEY);
    expect(a).not.toBe(b);
    expect(decryptToken(a, TEST_KEY)).toBe("same-secret-token");
    expect(decryptToken(b, TEST_KEY)).toBe("same-secret-token");
  });

  it("fails decryption with wrong key or tampered ciphertext", () => {
    const encrypted = encryptToken("secret-token", TEST_KEY);
    expect(() => decryptToken(encrypted, OTHER_KEY)).toThrow();

    const parts = encrypted.split(":");
    const cipherPart = parts[2]!;
    const flippedCipher = `${cipherPart.startsWith("A") ? "B" : "A"}${cipherPart.slice(1)}`;
    const tampered = `${parts[0]}:${parts[1]}:${flippedCipher}`;
    expect(() => decryptToken(tampered, TEST_KEY)).toThrow();

    const tagPart = parts[1]!;
    const flippedTag = `${tagPart.startsWith("A") ? "B" : "A"}${tagPart.slice(1)}`;
    expect(() => decryptToken(`${parts[0]}:${flippedTag}:${cipherPart}`, TEST_KEY)).toThrow();
  });

  it("rejects invalid key length or malformed payloads", () => {
    expect(() => encryptToken("abc", "short-key")).toThrow(/64-character hex/);
    expect(() => decryptToken("not-a-valid-payload", TEST_KEY)).toThrow(/format/);
    expect(() => decryptToken("aa:bb:cc", TEST_KEY)).toThrow(/IV or auth tag/);
  });
});
