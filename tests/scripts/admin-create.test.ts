import { describe, expect, it } from "vitest";
import { assertOriginConfigured, createFirstAdmin, parseAdminArgs } from "@/lib/admin-bootstrap";
import { findSetupToken } from "@/lib/password-setup";
import { prisma } from "@/lib/prisma";
import { createUser } from "../support/factories";

describe("parseAdminArgs", () => {
  it("--email と --name を取り出す", () => {
    expect(parseAdminArgs(["--email", "Boss@Example.com", "--name", "管理者"])).toEqual({ email: "Boss@Example.com", name: "管理者" });
  });
  it("足りない・知らない引数はエラー", () => {
    expect(() => parseAdminArgs(["--email", "a@example.com"])).toThrow();
    expect(() => parseAdminArgs(["--name", "x"])).toThrow();
    expect(() => parseAdminArgs(["--email", "a@example.com", "--name", "x", "--role", "ADMIN"])).toThrow();
  });
});

describe("createFirstAdmin", () => {
  it("パスワード未設定の ADMIN を作り、招待リンクを返す", async () => {
    const result = await createFirstAdmin(prisma, { email: " Boss@Example.com ", name: "管理者" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "boss@example.com" } });
    expect(user).toMatchObject({ role: "ADMIN", passwordHash: null, name: "管理者" });
    expect(result.link).toContain("/setup-password?token=");
    expect(await findSetupToken(new URL(result.link).searchParams.get("token")!)).toMatchObject({ purpose: "INVITE" });
  });

  it("入力の形が悪い・既存のメールなら作らない", async () => {
    await createUser({ email: "dup@example.com" });
    expect((await createFirstAdmin(prisma, { email: "dup@example.com", name: "x" })).ok).toBe(false);
    expect((await createFirstAdmin(prisma, { email: "not-an-email", name: "x" })).ok).toBe(false);
    expect((await createFirstAdmin(prisma, { email: "ok@example.com", name: "  " })).ok).toBe(false);
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("既存の管理者の復旧", () => {
  it("有効な ADMIN のメールなら、新しいリセットリンクを返す（パスワードは触らない）", async () => {
    const admin = await createUser({ email: "boss@example.com", role: "ADMIN" });
    await prisma.user.update({ where: { id: admin.id }, data: { passwordHash: "keep" } });
    const result = await createFirstAdmin(prisma, { email: "Boss@example.com", name: "別名" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await findSetupToken(new URL(result.link).searchParams.get("token")!)).toMatchObject({ purpose: "RESET" });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: admin.id } });
    expect(after.passwordHash).toBe("keep");
    expect(after.name).toBe(admin.name);
  });

  it("停止中の ADMIN や ADMIN 以外には発行しない", async () => {
    await createUser({ email: "off@example.com", role: "ADMIN", disabled: true });
    await createUser({ email: "agent@example.com", role: "AGENT" });
    expect((await createFirstAdmin(prisma, { email: "off@example.com", name: "x" })).ok).toBe(false);
    expect((await createFirstAdmin(prisma, { email: "agent@example.com", name: "x" })).ok).toBe(false);
    expect(await prisma.authToken.count()).toBe(0);
  });
});

describe("assertOriginConfigured", () => {
  it("手元の DB なら APP_ORIGIN なしでよい。手元以外の DB では必須", () => {
    expect(() => assertOriginConfigured({ DATABASE_URL: "postgres://u:p@localhost:5433/db" })).not.toThrow();
    expect(() => assertOriginConfigured({ DATABASE_URL: "postgres://u:p@127.0.0.1:5433/db" })).not.toThrow();
    expect(() => assertOriginConfigured({ DATABASE_URL: "postgres://u:p@db.example.com/db" })).toThrow();
    expect(() => assertOriginConfigured({ DATABASE_URL: "postgres://u:p@db.example.com/db", APP_ORIGIN: "https://help.example.com" })).not.toThrow();
    expect(() => assertOriginConfigured({})).toThrow();
  });
});
