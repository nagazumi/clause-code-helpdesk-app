import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { clearSession, getSessionUserId, setSession } from "@/lib/session";
import { setUserDisabledAs } from "@/lib/users";
import { cookieJar } from "../support/cookie-store";
import { createUser } from "../support/factories";
import { loginAs } from "../support/session";

const COOKIE = "helpdesk_session"; // テスト環境（NODE_ENV=test）の名前。本番は __Host- 付き
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

describe("DB セッション", () => {
  it("cookie にはランダムなトークンを入れ、DB にはその SHA-256 だけを保存する", async () => {
    const user = await createUser();
    await setSession(user.id);
    const token = cookieJar.get(COOKIE)!.value;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const rows = await prisma.session.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(sha256(token));
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(await getSessionUserId()).toBe(user.id);
  });

  it("cookie は httpOnly・sameSite=lax・path=/ で、期限は7日", async () => {
    await setSession((await createUser()).id);
    expect(cookieJar.optionsOf(COOKIE)).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
    const row = await prisma.session.findFirstOrThrow();
    const days = (row.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
  });

  it("古い形式の cookie（<id>.<署名>）・極端に長い値・知らない値は未ログイン扱い", async () => {
    const user = await createUser();
    for (const value of [`${user.id}.${"a".repeat(64)}`, "x".repeat(5000), "short", "a".repeat(43)]) {
      cookieJar.set(COOKIE, value);
      expect(await getSessionUserId()).toBeNull();
    }
  });

  it("期限切れのセッションは未ログイン扱い", async () => {
    const user = await createUser();
    await setSession(user.id);
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await getSessionUserId()).toBeNull();
  });

  it("ログアウトで DB の行が消え、cookie を持ち続けても入れない", async () => {
    const user = await createUser();
    await setSession(user.id);
    const token = cookieJar.get(COOKIE)!.value;
    await clearSession();
    expect(await prisma.session.count()).toBe(0);
    cookieJar.set(COOKIE, token);
    expect(await getSessionUserId()).toBeNull();
  });

  it("ログインし直すと新しいトークンになり、前の cookie のセッションは消える（セッション固定対策）", async () => {
    const user = await createUser();
    await setSession(user.id);
    const first = cookieJar.get(COOKIE)!.value;
    await setSession(user.id);
    const second = cookieJar.get(COOKIE)!.value;
    expect(second).not.toBe(first);
    expect(await prisma.session.count()).toBe(1);
    cookieJar.set(COOKIE, first);
    expect(await getSessionUserId()).toBeNull();
  });

  it("ログイン時に、期限切れの行を掃除する", async () => {
    const old = await createUser();
    await prisma.session.create({ data: { tokenHash: "x".repeat(64), userId: old.id, expiresAt: new Date(Date.now() - 1000) } });
    await setSession((await createUser()).id);
    expect(await prisma.session.count()).toBe(1);
  });

  it("描画中（getSessionUserId）に cookie を書き換えない", async () => {
    cookieJar.set(COOKIE, "a".repeat(43));
    await getSessionUserId();
    expect(cookieJar.get(COOKIE)?.value).toBe("a".repeat(43));
  });

  it("管理者がユーザーを停止すると、そのユーザーの全セッションが消える", async () => {
    const admin = await createUser({ role: "ADMIN" });
    const agent = await createUser({ role: "AGENT" });
    await prisma.session.createMany({
      data: [
        { tokenHash: "a".repeat(64), userId: agent.id, expiresAt: new Date(Date.now() + 1e6) },
        { tokenHash: "b".repeat(64), userId: agent.id, expiresAt: new Date(Date.now() + 1e6) },
        { tokenHash: "c".repeat(64), userId: admin.id, expiresAt: new Date(Date.now() + 1e6) },
      ],
    });
    expect(await setUserDisabledAs(admin.id, agent.id, true, null)).toEqual({ ok: true });
    expect((await prisma.session.findMany()).map((s) => s.userId)).toEqual([admin.id]);
  });

  it("loginAs（テスト用）で作ったセッションで getCurrentUser が動く", async () => {
    const user = await createUser({ role: "AGENT" });
    await loginAs(user);
    expect(await getCurrentUser()).toMatchObject({ id: user.id, role: "AGENT" });
  });
});
