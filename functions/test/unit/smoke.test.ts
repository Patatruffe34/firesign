import { describe, it, expect } from "vitest";
import { MAX_PDF_BYTES, TOKEN_TTL_DAYS } from "../../src/shared/config.js";
describe("config", () => {
  it("has spec values", () => {
    expect(MAX_PDF_BYTES).toBe(10485760);
    expect(TOKEN_TTL_DAYS).toBe(30);
  });
});
