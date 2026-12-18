import { describe, expect, it } from "vitest";
import { issueAuthToken } from "@/lib/auth-tokens";
import { authenticate } from "@/lib/login";
import { hashPassword } from "@/lib/password";
import { changeOwnPassword, completePasswordSetup, findSetupToken } from "@/lib/password-setup";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/token";
import { createUser } from "../support/factories";
import { cookieJar } from "../support/cookie-store";
import { expectRedirect, loginAs } from "../support/session";

const GOOD = "a-new-good-password";
const invite = async (userId: number, purpose: "INVITE" | "RESET" = "INVITE", now?: Date) =>
  issueAuthToken(prisma, userId, purpose, now);

describe("リンクの確認（findSetupToken）", () => {
  it("GET 相当の確認では、何も書き換えない", async () => {
    const user = await createUser();
    const token = await invite(user.id);
    expect(await findSetupToken(token)).toMatchObject({ name: user.name, purpose: "INVITE" });
    expect(await findSetupToken(token)).not.toBeNull();
    expect((await prisma.authToken.findFirstOrThrow()).usedAt).toBeNull();
  });

  it("形が違う・存在しない・期限切れ・使用済み・停止中は null", async () => {
    const user = await createUser();
    expect(await findSetupToken("short")).toBeNull();
    expect(await findSetupToken("a".repeat(43))).toBeNull();

    const expired = await invite(user.id, "INVITE", new Date(Date.now() - 8 * 24 * 3600 * 1000));
    expect(await findSetupToken(expired)).toBeNull();

    const used = await invite(user.id);
    await completePasswordSetup(used, GOOD);
    expect(await findSetupToken(used)).toBeNull();

    const disabled = await createUser({ disabled: true });
    expect(await findSetupToken(await invite(disabled.id))).toBeNull();
  });

  it("DB には生のトークンを置かず、SHA-256 だけを持つ", async () => {
    const token = await invite((await createUser()).id);
    const rows = await prisma.authToken.findMany();
    expect(rows[0].tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("期限は招待 7 日、リセット 24 時間", async () => {
    const user = await createUser();
    const now = new Date("2026-01-01T00:00:00Z");
    await invite(user.id, "INVITE", now);
    expect((await prisma.authToken.findFirstOrThrow()).expiresAt.getTime()).toBe(now.getTime() + 7 * 24 * 3600 * 1000);
    await invite(user.id, "RESET", now);
    const rows = await prisma.authToken.findMany();
    expect(rows).toHaveLength(1); // 新しく発行すると、古い未使用のものは消える
    expect(rows[0].purpose).toBe("RESET");
    expect(rows[0].expiresAt.getTime()).toBe(now.getTime() + 24 * 3600 * 1000);
  });
});

describe("パスワードの設定（completePasswordSetup）", () => {
  it("成功すると、新しいパスワードでログインでき、全セッションが消え、リンクは使用済みになる", async () => {
    const user = await createUser({ role: "AGENT" });
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword("the-old-password") } });
    await loginAs(user);
    const token = await invite(user.id, "RESET");

    const result = await completePasswordSetup(token, GOOD);
    expect(result).toEqual({ ok: true, userId: user.id, role: "AGENT" });
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    expect((await authenticate(user.email, GOOD, {})).ok).toBe(true);
    expect((await authenticate(user.email, "the-old-password", {})).ok).toBe(false);
    expect(await prisma.authToken.count({ where: { userId: user.id, usedAt: null } })).toBe(0);
  });

  it("同じリンクの再利用は失敗し、パスワードは最初のまま", async () => {
    const user = await createUser();
    const token = await invite(user.id);
    expect((await completePasswordSetup(token, GOOD)).ok).toBe(true);
    const again = await completePasswordSetup(token, "another-password-1");
    expect(again.ok).toBe(false);
    expect((await authenticate(user.email, GOOD, {})).ok).toBe(true);
  });

  it("同時に2回送っても、成功は1回だけ", async () => {
    const user = await createUser();
    const token = await invite(user.id);
    const results = await Promise.all([
      completePasswordSetup(token, "first-password-1"),
      completePasswordSetup(token, "second-password-2"),
      completePasswordSetup(token, "third-password-3"),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("期限切れ・不正な形・停止中ユーザーは失敗し、同じ文言を返す", async () => {
    const user = await createUser();
    const expired = await invite(user.id, "INVITE", new Date(Date.now() - 8 * 24 * 3600 * 1000));
    const disabled = await createUser({ disabled: true });
    const forDisabled = await invite(disabled.id);
    const errors = new Set<string>();
    for (const token of [expired, "bad", "a".repeat(43), forDisabled]) {
      const r = await completePasswordSetup(token, GOOD);
      expect(r.ok).toBe(false);
      if (!r.ok) errors.add(r.error);
    }
    expect(errors.size).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: disabled.id } })).passwordHash).toBeNull();
  });

  it("パスワードの規則を満たさなければ、リンクを消費しない", async () => {
    const user = await createUser();
    const token = await invite(user.id);
    expect((await completePasswordSetup(token, "short")).ok).toBe(false);
    expect((await completePasswordSetup(token, "x".repeat(129))).ok).toBe(false);
    expect(await findSetupToken(token)).not.toBeNull();
    expect((await completePasswordSetup(token, GOOD)).ok).toBe(true);
  });
});

describe("本人のパスワード変更（changeOwnPassword）", () => {
  const setup = async () => {
    const user = await createUser({ role: "AGENT" });
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword("the-old-password") } });
    return user;
  };

  it("未ログインは /login へ", async () => {
    await expectRedirect(changeOwnPassword("the-old-password", GOOD), "/login");
  });

  it("現在のパスワードが違えば失敗し、何も変わらない", async () => {
    const user = await setup();
    await loginAs(user);
    expect((await changeOwnPassword("wrong-password-1", GOOD)).ok).toBe(false);
    expect((await authenticate(user.email, "the-old-password", {})).ok).toBe(true);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
  });

  it("間違いは、ログインと同じ失敗回数に数えられる", async () => {
    const user = await setup();
    await loginAs(user);
    for (let i = 0; i < 5; i++) await changeOwnPassword("wrong-password-1", GOOD);
    // 5回の失敗で待ち時間に入るので、正しいパスワードでも通らない
    expect((await changeOwnPassword("the-old-password", GOOD)).ok).toBe(false);
  });

  it("新しいパスワードの規則を満たさなければ失敗", async () => {
    const user = await setup();
    await loginAs(user);
    expect((await changeOwnPassword("the-old-password", "short")).ok).toBe(false);
  });

  it("成功すると、新しいパスワードでログインでき、他の端末を含む全セッションが消える", async () => {
    const user = await setup();
    await loginAs(user);
    cookieJar.clear();
    await loginAs(user); // 別の端末のセッション
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(2);
    await invite(user.id, "RESET");

    expect((await changeOwnPassword("the-old-password", GOOD)).ok).toBe(true);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.authToken.count({ where: { userId: user.id } })).toBe(0);
    expect((await authenticate(user.email, GOOD, {})).ok).toBe(true);
    expect((await authenticate(user.email, "the-old-password", {})).ok).toBe(false);
  });
});
