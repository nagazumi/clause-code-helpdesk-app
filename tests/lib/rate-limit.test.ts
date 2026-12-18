import { describe, expect, it } from "vitest";
import { consumeRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

const HOUR = 60 * 60 * 1000;
const at = (seconds: number) => new Date(Date.UTC(2026, 11, 18, 12, 0, seconds));
const opts = (now: Date, limit = 3) => ({ limit, windowMs: HOUR, now });

describe("consumeRateLimit", () => {
  it("上限までは許可し、上限を超えると拒否する（待ち時間も返す）", async () => {
    for (let i = 0; i < 3; i++) expect((await consumeRateLimit("k1", opts(at(i)))).allowed).toBe(true);
    const denied = await consumeRateLimit("k1", opts(at(10)));
    expect(denied.allowed).toBe(false);
    // 窓は最初の1回（at(0)）から1時間。at(10) からは残り 3590 秒
    expect(denied.retryAfterSeconds).toBe(3590);
  });

  it("窓が明けると数え直す", async () => {
    for (let i = 0; i < 4; i++) await consumeRateLimit("k2", opts(at(i)));
    expect((await consumeRateLimit("k2", opts(at(0 + 60 * 60)))).allowed).toBe(true);
    expect((await prisma.loginThrottle.findUniqueOrThrow({ where: { key: "k2" } })).failures).toBe(1);
  });

  it("拒否された試行は窓を延ばさない（攻撃で締め出し続けられない）", async () => {
    for (let i = 0; i < 10; i++) await consumeRateLimit("k3", opts(at(i)));
    expect((await consumeRateLimit("k3", opts(at(60 * 60 + 1)))).allowed).toBe(true);
  });

  it("キーが違えば別々に数える", async () => {
    for (let i = 0; i < 3; i++) await consumeRateLimit("a", opts(at(i)));
    expect((await consumeRateLimit("a", opts(at(5)))).allowed).toBe(false);
    expect((await consumeRateLimit("b", opts(at(5)))).allowed).toBe(true);
  });

  it("同時に呼んでも、許可は上限の件数だけ", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => consumeRateLimit("race", opts(at(1), 5))));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });

  it("窓を過ぎた古い行は、数えるついでに掃除する（行が増え続けない）", async () => {
    const old = new Date(at(0).getTime() - 2 * HOUR);
    await prisma.loginThrottle.create({ data: { key: "stale", failures: 3, updatedAt: old } });
    await prisma.loginThrottle.create({ data: { key: "locked", failures: 9, updatedAt: old, lockedUntil: new Date(at(0).getTime() + HOUR) } });
    await consumeRateLimit("fresh", opts(at(0)));
    expect(await prisma.loginThrottle.findUnique({ where: { key: "stale" } })).toBeNull();
    // ログインの待ち時間の最中の行は消さない
    expect(await prisma.loginThrottle.findUnique({ where: { key: "locked" } })).not.toBeNull();
    expect(await prisma.loginThrottle.findUnique({ where: { key: "fresh" } })).not.toBeNull();
  });
});
