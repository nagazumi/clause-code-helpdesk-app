import { describe, expect, it } from "vitest";
import { loginAction, logoutAction } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { createUser } from "../support/factories";
import { expectRedirect } from "../support/session";

const PASSWORD = "correct-horse-battery";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
async function withPassword(overrides: Parameters<typeof createUser>[0]) {
  const user = await createUser(overrides);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(PASSWORD) } });
  return user;
}

describe("ログイン（loginAction）", () => {
  it("スタッフは /admin、利用者は /portal へ。ログイン状態になる", async () => {
    const agent = await withPassword({ email: "agent@example.com", role: "AGENT" });
    await expectRedirect(loginAction({}, form({ email: "agent@example.com", password: PASSWORD })), "/admin");
    expect((await getCurrentUser())?.id).toBe(agent.id);
    await expectRedirect(logoutAction(), "/login");
    await withPassword({ email: "req@example.com", role: "REQUESTER" });
    await expectRedirect(loginAction({}, form({ email: "req@example.com", password: PASSWORD })), "/portal");
  });

  it("失敗すると、同じ文言のエラーを返し、メールは入力欄に戻すがパスワードは返さない。セッションは作らない", async () => {
    await withPassword({ email: "agent@example.com", role: "AGENT" });
    const state = await loginAction({}, form({ email: "agent@example.com", password: "wrong-password-x" }));
    expect(state).toEqual({ error: "メールアドレスかパスワードが違います", email: "agent@example.com" });
    expect(JSON.stringify(state)).not.toContain("wrong-password-x");
    expect(await getCurrentUser()).toBeNull();
    expect(await prisma.session.count()).toBe(0);
  });

  it("停止中のユーザーは、パスワードが正しくてもログインできない", async () => {
    await withPassword({ email: "stopped@example.com", role: "AGENT", disabled: true });
    const state = await loginAction({}, form({ email: "stopped@example.com", password: PASSWORD }));
    expect(state.error).toBeTruthy();
    expect(await getCurrentUser()).toBeNull();
  });

  it("パスワード未設定のユーザーは入れない。フォームの値が文字列でなくても落ちない", async () => {
    await createUser({ email: "nopass@example.com" });
    expect((await loginAction({}, form({ email: "nopass@example.com", password: PASSWORD }))).error).toBeTruthy();
    expect((await loginAction({}, new FormData())).error).toBeTruthy();
  });
});

describe("入力の長さ（レビュー指摘）", () => {
  it("極端に長いメール・パスワードは、認証に回さず同じエラーにする", async () => {
    const { vi } = await import("vitest");
    const login = await import("@/lib/login");
    const spy = vi.spyOn(login, "authenticate");
    const long = "a".repeat(10_000);
    expect((await loginAction({}, form({ email: `${long}@example.com`, password: PASSWORD }))).error).toBe("メールアドレスかパスワードが違います");
    expect((await loginAction({}, form({ email: "a@example.com", password: long }))).error).toBe("メールアドレスかパスワードが違います");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
