import { describe, expect, it } from "vitest";
import { isSignupAllowed } from "@/lib/signup-config";

describe("isSignupAllowed", () => {
  it("ALLOW_SIGNUP が '1' のときだけ true（既定は閉じている）", () => {
    expect(isSignupAllowed({ ALLOW_SIGNUP: "1" })).toBe(true);
    for (const value of [undefined, "", "0", "true", "yes", " 1", "1 "]) {
      expect(isSignupAllowed({ ALLOW_SIGNUP: value })).toBe(false);
    }
    expect(isSignupAllowed({})).toBe(false);
  });
});
