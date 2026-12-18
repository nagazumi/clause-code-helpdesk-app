import { afterEach, describe, expect, it, vi } from "vitest";
import { cookieJar } from "../support/cookie-store";

// このファイルだけ、リクエストの headers を差し替える（x-forwarded-for を持たせる）
const forwarded = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => cookieJar,
  headers: async () => new Headers(forwarded.value ? { "x-forwarded-for": forwarded.value } : {}),
}));

import { signupAction } from "@/app/actions/signup";
import { clientIp } from "@/lib/request-ip";
import { SIGNUP_IP_LIMIT } from "@/lib/signup";
import { prisma } from "@/lib/prisma";

afterEach(() => {
  vi.unstubAllEnvs();
  forwarded.value = null;
});

describe("clientIp", () => {
  it("TRUSTED_PROXY が 1 でなければ、ヘッダーがあっても null（偽装できるので信じない）", async () => {
    forwarded.value = "203.0.113.9";
    expect(await clientIp()).toBeNull();
    vi.stubEnv("TRUSTED_PROXY", "true");
    expect(await clientIp()).toBeNull();
  });

  it("TRUSTED_PROXY=1 なら、末尾から TRUSTED_PROXY_HOPS 番目を使う（既定は末尾）", async () => {
    vi.stubEnv("TRUSTED_PROXY", "1");
    forwarded.value = "6.6.6.6, 203.0.113.9";
    expect(await clientIp()).toBe("203.0.113.9");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "2");
    expect(await clientIp()).toBe("6.6.6.6");
  });

  it("ヘッダーが無い・段数が不正（NaN など）なら null", async () => {
    vi.stubEnv("TRUSTED_PROXY", "1");
    expect(await clientIp()).toBeNull();
    forwarded.value = "203.0.113.9";
    vi.stubEnv("TRUSTED_PROXY_HOPS", "abc");
    expect(await clientIp()).toBeNull();
  });
});

describe("自己登録の IP の上限（Server Action 経由）", () => {
  it("信頼するプロキシの背後なら、同じ IP の登録は SIGNUP_IP_LIMIT 件まで", async () => {
    vi.stubEnv("ALLOW_SIGNUP", "1");
    vi.stubEnv("TRUSTED_PROXY", "1");
    forwarded.value = "203.0.113.9";
    const attempt = async (i: number) => {
      cookieJar.clear(); // 登録の成功でログイン状態になるので、毎回外す
      const data = new FormData();
      for (const [k, v] of Object.entries({ name: "x", email: `u${i}@example.com`, password: "a-good-password-1", confirm: "a-good-password-1" })) data.set(k, v);
      try {
        return (await signupAction({}, data)).error ?? "ok";
      } catch {
        return "ok"; // 成功は redirect() が例外を投げる
      }
    };
    for (let i = 0; i < SIGNUP_IP_LIMIT; i++) expect(await attempt(i)).toBe("ok");
    expect(await attempt(99)).not.toBe("ok");
    expect(await prisma.user.count()).toBe(SIGNUP_IP_LIMIT);
  });
});
