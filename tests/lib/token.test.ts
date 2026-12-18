import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashToken, newToken, TOKEN_PATTERN } from "@/lib/token";

describe("token", () => {
  it("32 byte のランダムな base64url で、毎回違う", () => {
    const a = newToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(TOKEN_PATTERN.test(a)).toBe(true);
    expect(newToken()).not.toBe(a);
  });

  it("DB に置くのは SHA-256 の16進", () => {
    expect(hashToken("abc")).toBe(createHash("sha256").update("abc").digest("hex"));
  });

  it("形が違う値は TOKEN_PATTERN に通らない", () => {
    for (const bad of ["", "short", "a".repeat(44), `${"a".repeat(42)}!`, "../".repeat(15)]) {
      expect(TOKEN_PATTERN.test(bad)).toBe(false);
    }
  });
});
