import { describe, it, expect } from "vitest";
import { sha256Hex, generateToken, hashToken, safeEqual } from "../../src/lib/crypto.js";
import { clientInfo } from "../../src/lib/clientInfo.js";

const req = (headers: Record<string, string>, ip?: string) => ({ rawRequest: { headers, ip } }) as never;

describe("crypto", () => {
  it("sha256Hex of 'abc'", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe(sha256Hex("abc"));
  });
  it("generateToken is 43 base64url chars and random", () => {
    const a = generateToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(a);
  });
  it("hashToken is sha256Hex", () => {
    expect(hashToken("abc")).toBe(sha256Hex("abc"));
  });
  it("safeEqual", () => {
    expect(safeEqual("a", "ab")).toBe(false);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
  });
});

describe("clientInfo", () => {
  it("uses first x-forwarded-for entry", () => {
    expect(clientInfo(req({ "x-forwarded-for": "1.2.3.4, 10.0.0.1", "user-agent": "UA" })).ip).toBe("1.2.3.4");
  });
  it("falls back to rawRequest.ip then 'inconnu'", () => {
    expect(clientInfo(req({}, "5.6.7.8"))).toEqual({ ip: "5.6.7.8", userAgent: "inconnu" });
    expect(clientInfo(req({}))).toEqual({ ip: "inconnu", userAgent: "inconnu" });
  });
});
