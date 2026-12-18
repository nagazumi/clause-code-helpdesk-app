import { describe, expect, it, vi } from "vitest";
import { authenticate, GENERIC_LOGIN_ERROR } from "@/lib/login";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { createUser } from "../support/factories";

const PASSWORD = "correct-horse-battery";

async function userWithPassword(overrides: Parameters<typeof createUser>[0] = {}) {
  const user = await createUser(overrides);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(PASSWORD) } });
  return user;
}

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 18, 12, 0, seconds));

describe("authenticate（秘密の設定が無くても）", () => {
  it("LOGIN_THROTTLE_PEPPER が無くても、ログインと失敗の制限が動く", async () => {
    vi.stubEnv("LOGIN_THROTTLE_PEPPER", "");
    try {
      await userWithPassword({ email: "nopepper@example.com" });
      expect((await authenticate("nopepper@example.com", PASSWORD, {})).ok).toBe(true);
      for (let i = 0; i < 5; i++) await authenticate("nopepper@example.com", "wrong-password-x", { now: at(i) });
      expect((await prisma.loginThrottle.findFirstOrThrow()).lockedUntil).not.toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("authenticate", () => {
  it("正しいメール・パスワードで成功する（メールは大文字小文字・前後の空白を無視）", async () => {
    const user = await userWithPassword({ email: "taro@example.com", role: "AGENT" });
    expect(await authenticate("  Taro@Example.COM ", PASSWORD, {})).toEqual({ ok: true, userId: user.id, role: "AGENT" });
  });

  it("失敗の理由（誤り・未登録・パスワード未設定・停止中）は、どれも同じ結果", async () => {
    await userWithPassword({ email: "ok@example.com" });
    await createUser({ email: "nopass@example.com" });
    await userWithPassword({ email: "stopped@example.com", disabled: true });
    const results = [
      await authenticate("ok@example.com", "wrong-password-x", {}),
      await authenticate("nobody@example.com", PASSWORD, {}),
      await authenticate("nopass@example.com", PASSWORD, {}),
      await authenticate("stopped@example.com", PASSWORD, {}),
      await authenticate("ok@example.com", "", {}),
      await authenticate("ok@example.com", "x".repeat(100_000), {}),
    ];
    for (const r of results) expect(r).toEqual({ ok: false, error: GENERIC_LOGIN_ERROR });
    expect(GENERIC_LOGIN_ERROR).toBe("メールアドレスかパスワードが違います");
  });

  it("未登録・未設定・停止中でも、パスワードの検証（ダミー含む）を必ず1回行う", async () => {
    const password = await import("@/lib/password");
    const { vi } = await import("vitest");
    const spy = vi.spyOn(password, "verifyPassword");
    await userWithPassword({ email: "ok@example.com" });
    await createUser({ email: "nopass@example.com" });
    for (const email of ["ok@example.com", "nobody@example.com", "nopass@example.com"]) {
      spy.mockClear();
      await authenticate(email, "wrong-password-x", {});
      expect(spy).toHaveBeenCalledTimes(1);
    }
    spy.mockRestore();
  });

  it("成功したとき、保存したハッシュのコストが古ければ作り直す", async () => {
    const user = await userWithPassword({ email: "a@example.com" });
    const weak = (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash!.replace("$1024$", "$512$");
    // 512 のハッシュは検証できないので、同じパスワードで 512 のハッシュを作る
    const { scryptSync } = await import("node:crypto");
    const salt = Buffer.alloc(16, 7);
    const hash = scryptSync(PASSWORD.normalize("NFKC"), salt, 64, { N: 512, r: 8, p: 1 });
    void weak;
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: `scrypt$512$8$1$${salt.toString("base64url")}$${hash.toString("base64url")}` },
    });
    expect((await authenticate("a@example.com", PASSWORD, {})).ok).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toMatch(/^scrypt\$1024\$/);
  });
});

describe("試行制限（段階的な待ち時間）", () => {
  it("5回失敗すると待ち時間に入り、正しいパスワードでも待ち時間の間は入れない。過ぎれば入れる", async () => {
    await userWithPassword({ email: "t@example.com" });
    for (let i = 0; i < 5; i++) await authenticate("t@example.com", "wrong-password-x", { now: at(i) });
    expect((await authenticate("t@example.com", PASSWORD, { now: at(10) })).ok).toBe(false);
    expect((await authenticate("t@example.com", PASSWORD, { now: at(60 * 60) })).ok).toBe(true);
  });

  it("待ち時間は失敗のたびに長くなり、15分で頭打ちになる", async () => {
    let now = at(0);
    const delays: number[] = [];
    for (let i = 0; i < 14; i++) {
      await authenticate("max@example.com", "wrong-password-x", { now });
      const row = await prisma.loginThrottle.findFirstOrThrow();
      delays.push(row.lockedUntil ? (row.lockedUntil.getTime() - now.getTime()) / 1000 : 0);
      now = new Date((row.lockedUntil ?? now).getTime() + 1000);
    }
    expect(delays.slice(0, 4)).toEqual([0, 0, 0, 0]);
    expect(delays.slice(4, 8)).toEqual([30, 60, 120, 240]);
    expect(Math.max(...delays)).toBe(900);
    expect(delays.at(-1)).toBe(900);
  });

  it("存在しないメールも同じように数える（アカウントの有無が分からない）", async () => {
    for (let i = 0; i < 5; i++) await authenticate("ghost@example.com", "wrong-password-x", { now: at(i) });
    const rows = await prisma.loginThrottle.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].failures).toBe(5);
    expect(rows[0].lockedUntil).not.toBeNull();
  });

  it("制限中の失敗は数え増やさない（本人を締め出し続けられない）", async () => {
    await userWithPassword({ email: "t@example.com" });
    for (let i = 0; i < 5; i++) await authenticate("t@example.com", "wrong-password-x", { now: at(i) });
    const before = (await prisma.loginThrottle.findFirstOrThrow()).failures;
    for (let i = 0; i < 10; i++) await authenticate("t@example.com", "wrong-password-x", { now: at(10 + i) });
    expect((await prisma.loginThrottle.findFirstOrThrow()).failures).toBe(before);
  });

  it("成功するとそのメールの失敗回数をリセットする", async () => {
    await userWithPassword({ email: "t@example.com" });
    for (let i = 0; i < 3; i++) await authenticate("t@example.com", "wrong-password-x", { now: at(i) });
    expect((await authenticate("t@example.com", PASSWORD, { now: at(10) })).ok).toBe(true);
    expect(await prisma.loginThrottle.count()).toBe(0);
  });

  it("1時間以上あいた失敗は、数え直す", async () => {
    for (let i = 0; i < 3; i++) await authenticate("t@example.com", "wrong-password-x", { now: at(i) });
    await authenticate("t@example.com", "wrong-password-x", { now: at(2 * 60 * 60) });
    expect((await prisma.loginThrottle.findFirstOrThrow()).failures).toBe(1);
  });

  it("DB に生のメールアドレスや IP を保存しない", async () => {
    await authenticate("secret-person@example.com", "wrong-password-x", { ip: "203.0.113.9" });
    const keys = (await prisma.loginThrottle.findMany()).map((r) => r.key).join(" ");
    expect(keys).not.toContain("secret-person");
    expect(keys).not.toContain("203.0.113.9");
  });

  it("IP は、渡されたとき（信頼するプロキシがあるとき）だけ数える。メールとは別に制限する", async () => {
    await authenticate("a@example.com", "wrong-password-x", {});
    expect(await prisma.loginThrottle.count()).toBe(1);
    await authenticate("b@example.com", "wrong-password-x", { ip: "203.0.113.9" });
    expect(await prisma.loginThrottle.count()).toBe(3);
    for (let i = 0; i < 20; i++) await authenticate(`user${i}@example.com`, "wrong-password-x", { ip: "198.51.100.1", now: at(i) });
    await userWithPassword({ email: "victim@example.com" });
    expect((await authenticate("victim@example.com", PASSWORD, { ip: "198.51.100.1", now: at(30) })).ok).toBe(false);
    expect((await authenticate("victim@example.com", PASSWORD, { now: at(30) })).ok).toBe(true);
  });
});

describe("並列の試行（レビュー指摘）", () => {
  it("照合の最中に別のリクエストが制限をかけたら、正しいパスワードでも成功にしない", async () => {
    await userWithPassword({ email: "burst@example.com" });
    await authenticate("burst@example.com", "wrong-password-x", { now: at(0) }); // 行を作っておく
    const password = await import("@/lib/password");
    const { vi } = await import("vitest");
    const real = password.verifyPassword;
    const spy = vi.spyOn(password, "verifyPassword").mockImplementationOnce(async (pw, stored) => {
      // 照合している間に、並行する別のリクエストの失敗で制限がかかった状況を作る
      await prisma.loginThrottle.updateMany({ data: { lockedUntil: at(600) } });
      return real(pw, stored);
    });
    expect((await authenticate("burst@example.com", PASSWORD, { now: at(1) })).ok).toBe(false);
    spy.mockRestore();
  });

  it("ダミーハッシュの計算が一度失敗しても、次のログインで作り直す", async () => {
    const { vi } = await import("vitest");
    vi.resetModules(); // ダミーハッシュのキャッシュが空の、新しいモジュールで試す
    const password = await import("@/lib/password");
    const fresh = await import("@/lib/login");
    const spy = vi.spyOn(password, "hashPassword").mockRejectedValueOnce(new Error("scrypt failed"));
    await expect(fresh.authenticate("ghost1@example.com", "wrong-password-x", {})).rejects.toThrow("scrypt failed");
    spy.mockRestore();
    expect(await fresh.authenticate("ghost2@example.com", "wrong-password-x", {})).toEqual({
      ok: false,
      error: fresh.GENERIC_LOGIN_ERROR,
    });
  });

  it("失敗のたびに、1時間以上前の古い記録（待ち時間が終わったもの）を掃除する", async () => {
    await prisma.loginThrottle.create({ data: { key: "stale-1", failures: 3, updatedAt: at(-2 * 3600) } });
    await prisma.loginThrottle.create({ data: { key: "stale-locked", failures: 9, lockedUntil: at(3600), updatedAt: at(-2 * 3600) } });
    await authenticate("someone@example.com", "wrong-password-x", { now: at(0) });
    const keys = (await prisma.loginThrottle.findMany()).map((r) => r.key);
    expect(keys).not.toContain("stale-1");
    expect(keys).toContain("stale-locked");
  });
});
