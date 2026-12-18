import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authenticate } from "@/lib/login";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { SIGNUP_GLOBAL_LIMIT, SIGNUP_IP_LIMIT, SIGNUP_DUPLICATE_ERROR, signUp } from "@/lib/signup";
import { createUser } from "../support/factories";

const GOOD = "a-good-password-1";
const input = (over: Partial<{ name: string; email: string; password: string }> = {}) => ({
  name: "新しい利用者",
  email: "new@example.com",
  password: GOOD,
  ...over,
});

beforeEach(() => vi.stubEnv("ALLOW_SIGNUP", "1"));
afterEach(() => vi.unstubAllEnvs());

describe("signUp：開閉", () => {
  it("ALLOW_SIGNUP が無い・1 以外なら、何も作らない", async () => {
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("ALLOW_SIGNUP", value);
      const result = await signUp(input(), {});
      expect(result.ok).toBe(false);
    }
    expect(await prisma.user.count()).toBe(0);
  });
});

describe("signUp：登録", () => {
  it("利用者（REQUESTER）が作られ、そのパスワードでログインできる。メールは正規化する", async () => {
    const result = await signUp(input({ email: "  New@Example.COM " }), {});
    expect(result.ok).toBe(true);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "new@example.com" } });
    expect(user).toMatchObject({ role: "REQUESTER", disabledAt: null, name: "新しい利用者" });
    expect(result.ok && result.userId).toBe(user.id);
    expect((await authenticate("new@example.com", GOOD, {})).ok).toBe(true);
  });

  it("入力に役割を混ぜても、REQUESTER のまま", async () => {
    const result = await signUp({ ...input(), role: "ADMIN" } as never, {});
    expect(result.ok).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "new@example.com" } })).role).toBe("REQUESTER");
  });

  it("名前・メール・パスワードの規則を満たさなければ、作らない", async () => {
    for (const bad of [
      input({ name: "  " }),
      input({ name: "あ".repeat(101) }),
      input({ email: "not-an-email" }),
      input({ email: `${"a".repeat(250)}@example.com` }),
      input({ password: "short" }),
      input({ password: "x".repeat(129) }),
    ]) {
      expect((await signUp(bad, {})).ok).toBe(false);
    }
    expect(await prisma.user.count()).toBe(0);
  });

  it("すでにあるメール（大文字小文字違いも）は、曖昧な同じ文言で拒否し、既存のパスワードを変えない", async () => {
    const existing = await createUser({ email: "dup@example.com" });
    const hash = await hashPassword("existing-password-1");
    await prisma.user.update({ where: { id: existing.id }, data: { passwordHash: hash } });
    for (const email of ["dup@example.com", "DUP@Example.com "]) {
      const result = await signUp(input({ email }), {});
      expect(result).toEqual({ ok: false, error: SIGNUP_DUPLICATE_ERROR });
    }
    expect(await prisma.user.count()).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: existing.id } })).passwordHash).toBe(hash);
  });

  it("件数の確認をすり抜けて一意制約に当たっても（同時登録）、同じ文言で拒否する", async () => {
    await createUser({ email: "race@example.com" });
    vi.spyOn(prisma.user, "count").mockResolvedValueOnce(0);
    try {
      expect(await signUp(input({ email: "race@example.com" }), {})).toEqual({ ok: false, error: SIGNUP_DUPLICATE_ERROR });
    } finally {
      vi.restoreAllMocks();
    }
    expect(await prisma.user.count()).toBe(1);
  });

  it("同じメールで同時に登録しても、作られるのは1人", async () => {
    const results = await Promise.all(Array.from({ length: 4 }, () => signUp(input(), {})));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("signUp：上限", () => {
  it("同じ IP は 1時間に SIGNUP_IP_LIMIT 件まで。それを超えると作らない", async () => {
    for (let i = 0; i < SIGNUP_IP_LIMIT; i++) {
      expect((await signUp(input({ email: `u${i}@example.com` }), { ip: "203.0.113.9" })).ok).toBe(true);
    }
    const denied = await signUp(input({ email: "over@example.com" }), { ip: "203.0.113.9" });
    expect(denied.ok).toBe(false);
    expect(await prisma.user.count({ where: { email: "over@example.com" } })).toBe(0);
    // 別の IP は影響を受けない
    expect((await signUp(input({ email: "other@example.com" }), { ip: "198.51.100.1" })).ok).toBe(true);
  });

  it("IP が分からなくても、全体の上限が効く", async () => {
    for (let i = 0; i < SIGNUP_GLOBAL_LIMIT; i++) {
      await prisma.user.create({ data: { name: "x", email: `bulk${i}@example.com`, role: "REQUESTER" } });
    }
    // 全体の枠をほぼ使い切った状態にする
    const { throttleKey } = await import("@/lib/throttle");
    await prisma.loginThrottle.create({ data: { key: throttleKey("signup-global", "all"), failures: SIGNUP_GLOBAL_LIMIT, updatedAt: new Date() } });
    const denied = await signUp(input({ email: "late@example.com" }), {});
    expect(denied.ok).toBe(false);
    expect(await prisma.user.count({ where: { email: "late@example.com" } })).toBe(0);
  });

  it("IP が上限に達したときは、全体の枠を使わない（1つの IP が全体を埋められない）", async () => {
    for (let i = 0; i < SIGNUP_IP_LIMIT + 5; i++) await signUp(input({ email: `u${i}@example.com` }), { ip: "203.0.113.9" });
    const { throttleKey } = await import("@/lib/throttle");
    const row = await prisma.loginThrottle.findUniqueOrThrow({ where: { key: throttleKey("signup-global", "all") } });
    expect(row.failures).toBe(SIGNUP_IP_LIMIT);
  });

  it("DB に生の IP を保存しない", async () => {
    await signUp(input(), { ip: "203.0.113.77" });
    const keys = (await prisma.loginThrottle.findMany()).map((r) => r.key).join(" ");
    expect(keys).not.toContain("203.0.113.77");
  });
});
