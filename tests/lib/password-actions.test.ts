import { describe, expect, it } from "vitest";
import { changePasswordAction, setupPasswordAction } from "@/app/actions/password";
import { issueAuthToken } from "@/lib/auth-tokens";
import { authenticate } from "@/lib/login";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/session";
import { createUser } from "../support/factories";
import { expectRedirect, loginAs } from "../support/session";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const GOOD = "a-new-good-password";

describe("setupPasswordAction", () => {
  it("確認用の入力が違えば、リンクを消費せずエラー", async () => {
    const user = await createUser();
    const token = await issueAuthToken(prisma, user.id, "INVITE");
    const state = await setupPasswordAction({}, form({ token, password: GOOD, confirm: "different-password" }));
    expect(state.error).toBeTruthy();
    expect(await prisma.authToken.count({ where: { usedAt: null } })).toBe(1);
  });

  it("無効なトークン・欠けた入力はエラー（例外にしない）", async () => {
    expect((await setupPasswordAction({}, form({ token: "bad", password: GOOD, confirm: GOOD }))).error).toBeTruthy();
    expect((await setupPasswordAction({}, form({}))).error).toBeTruthy();
    expect((await setupPasswordAction({}, form({ token: "a".repeat(43), password: "x".repeat(5000), confirm: "x".repeat(5000) }))).error).toBeTruthy();
  });

  it("成功すると、ログイン状態になり、役割に応じた画面へ移る", async () => {
    const staff = await createUser({ role: "AGENT" });
    const token = await issueAuthToken(prisma, staff.id, "INVITE");
    await expectRedirect(setupPasswordAction({}, form({ token, password: GOOD, confirm: GOOD })), "/admin");
    expect(await getSessionUserId()).toBe(staff.id);
    expect((await authenticate(staff.email, GOOD, {})).ok).toBe(true);

    const requester = await createUser({ role: "REQUESTER" });
    const t2 = await issueAuthToken(prisma, requester.id, "RESET");
    await expectRedirect(setupPasswordAction({}, form({ token: t2, password: GOOD, confirm: GOOD })), "/portal");
  });
});

describe("changePasswordAction", () => {
  it("未ログインは /login へ", async () => {
    await expectRedirect(changePasswordAction({}, form({ current: "a", password: GOOD, confirm: GOOD })), "/login");
  });

  it("成功すると、他の端末は締め出され、今の端末だけがログインしたまま", async () => {
    const user = await createUser();
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword("the-old-password") } });
    await prisma.session.create({ data: { tokenHash: "y".repeat(64), userId: user.id, expiresAt: new Date(Date.now() + 1e6) } });
    await loginAs(user);

    const state = await changePasswordAction({}, form({ current: "the-old-password", password: GOOD, confirm: GOOD }));
    expect(state.ok).toBe(true);
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
    expect(await getSessionUserId()).toBe(user.id);
  });

  it("確認の不一致・現在のパスワード違いはエラー", async () => {
    const user = await createUser();
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword("the-old-password") } });
    await loginAs(user);
    expect((await changePasswordAction({}, form({ current: "the-old-password", password: GOOD, confirm: "nope-nope-nope" }))).error).toBeTruthy();
    expect((await changePasswordAction({}, form({ current: "wrong-password-1", password: GOOD, confirm: GOOD }))).error).toBeTruthy();
  });
});
