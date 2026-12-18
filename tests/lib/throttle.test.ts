import { createHash, createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetPepperWarning } from "@/lib/throttle";
import { throttleKey } from "@/lib/throttle";

describe("throttleKey", () => {
  it("64 文字の16進で、元の値を含まない", () => {
    const key = throttleKey("email", "secret-person@example.com", "");
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).not.toContain("secret-person");
  });

  it("同じ入力なら同じキー。種類や値が違えば別のキー", () => {
    expect(throttleKey("email", "a", "")).toBe(throttleKey("email", "a", ""));
    expect(throttleKey("email", "a", "")).not.toBe(throttleKey("ip", "a", ""));
    expect(throttleKey("email", "a", "")).not.toBe(throttleKey("email", "b", ""));
  });

  it("pepper が無い（未設定・空）ときは、素の SHA-256。設定すると HMAC になり、値が変わる", () => {
    expect(throttleKey("ip", "203.0.113.9", undefined)).toBe(createHash("sha256").update("ip:203.0.113.9").digest("hex"));
    expect(throttleKey("ip", "203.0.113.9", "")).toBe(throttleKey("ip", "203.0.113.9", undefined));
    const peppered = throttleKey("ip", "203.0.113.9", "pepper-1");
    expect(peppered).toBe(createHmac("sha256", "pepper-1").update("ip:203.0.113.9").digest("hex"));
    expect(peppered).not.toBe(throttleKey("ip", "203.0.113.9", undefined));
    expect(peppered).not.toBe(throttleKey("ip", "203.0.113.9", "pepper-2"));
  });

  it("引数を省くと、環境変数 LOGIN_THROTTLE_PEPPER を読む", () => {
    const before = process.env.LOGIN_THROTTLE_PEPPER;
    try {
      process.env.LOGIN_THROTTLE_PEPPER = "from-env";
      expect(throttleKey("email", "x")).toBe(throttleKey("email", "x", "from-env"));
      delete process.env.LOGIN_THROTTLE_PEPPER;
      expect(throttleKey("email", "x")).toBe(throttleKey("email", "x", undefined));
    } finally {
      if (before === undefined) delete process.env.LOGIN_THROTTLE_PEPPER;
      else process.env.LOGIN_THROTTLE_PEPPER = before;
    }
  });

  describe("本番で pepper が無いとき", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
      resetPepperWarning();
    });

    it("警告を1回だけ出す（止めはしない）", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("NODE_ENV", "production");
      resetPepperWarning();
      expect(throttleKey("email", "a", undefined)).toMatch(/^[0-9a-f]{64}$/);
      throttleKey("email", "b", undefined);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain("LOGIN_THROTTLE_PEPPER");
    });

    it("pepper があるとき、開発のときは出さない", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.stubEnv("NODE_ENV", "production");
      resetPepperWarning();
      throttleKey("email", "a", "pepper");
      vi.stubEnv("NODE_ENV", "development");
      throttleKey("email", "a", undefined);
      expect(warn).not.toHaveBeenCalled();
    });
  });
});
