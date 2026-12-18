import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signupAction } from "@/app/actions/signup";
import { authenticate } from "@/lib/login";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/session";
import { createUser } from "../support/factories";
import { expectRedirect, loginAs } from "../support/session";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const GOOD = "a-good-password-1";
const valid = { name: "新しい利用者", email: "new@example.com", password: GOOD, confirm: GOOD };

beforeEach(() => vi.stubEnv("ALLOW_SIGNUP", "1"));
afterEach(() => vi.unstubAllEnvs());

describe("signupAction", () => {
  it("ALLOW_SIGNUP が無ければ、何も作らない（Server Action は直接呼ばれうる）", async () => {
    vi.stubEnv("ALLOW_SIGNUP", "");
    const state = await signupAction({}, form(valid));
    expect(state.error).toBeTruthy();
    expect(await prisma.user.count()).toBe(0);
  });

  it("成功すると、登録した本人としてログインし、/portal へ移る", async () => {
    await expectRedirect(signupAction({}, form(valid)), "/portal");
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "new@example.com" } });
    expect(user.role).toBe("REQUESTER");
    expect(await getSessionUserId()).toBe(user.id);
    expect((await authenticate("new@example.com", GOOD, {})).ok).toBe(true);
  });

  it("role をフォームに混ぜても、REQUESTER のまま", async () => {
    await expectRedirect(signupAction({}, form({ ...valid, role: "ADMIN" })), "/portal");
    expect((await prisma.user.findUniqueOrThrow({ where: { email: "new@example.com" } })).role).toBe("REQUESTER");
  });

  it("確認用の入力が違う・欠けた入力・長すぎる入力は、エラーを返して何も作らない。名前とメールは返す（パスワードは返さない）", async () => {
    const mismatch = await signupAction({}, form({ ...valid, confirm: "different-password-1" }));
    expect(mismatch.error).toBeTruthy();
    expect(mismatch.values).toEqual({ name: valid.name, email: valid.email });
    expect(JSON.stringify(mismatch)).not.toContain(GOOD);
    expect((await signupAction({}, form({}))).error).toBeTruthy();
    expect((await signupAction({}, form({ ...valid, password: "x".repeat(5000), confirm: "x".repeat(5000) }))).error).toBeTruthy();
    expect(await prisma.user.count()).toBe(0);
  });

  it("登録に失敗（重複など）しても、ログイン状態にならない", async () => {
    await prisma.user.create({ data: { name: "既存", email: "new@example.com", role: "ADMIN" } });
    const state = await signupAction({}, form(valid));
    expect(state.error).toBeTruthy();
    expect(await getSessionUserId()).toBeNull();
  });

  it("すでにログインしている人には、登録させない（ログイン中のセッションを奪わない）", async () => {
    const staff = await createUser({ role: "AGENT" });
    await loginAs(staff);
    const state = await signupAction({}, form(valid));
    expect(state.error).toBeTruthy();
    expect(await prisma.user.count({ where: { email: "new@example.com" } })).toBe(0);
    expect(await getSessionUserId()).toBe(staff.id);
  });
});
