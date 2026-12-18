import { describe, expect, it } from "vitest";
import { getCurrentUser, requireStaff, requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createUser } from "./factories";
import { expectRedirect, loginAs, logout } from "./session";

// テスト基盤そのものの動作確認。ここが通れば、以降のテストは
// 「空の DB から始まる」「本物の session.ts でログイン状態を作れる」前提で書ける。

describe("テスト DB", () => {
  it("各テストは空の DB から始まる", async () => {
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.ticket.count()).toBe(0);
  });

  it("ID はテストごとに 1 から振り直される", async () => {
    const first = await createUser({ role: "AGENT" });
    expect(first.id).toBe(1);
  });

  it("開発用の DB ではなく、_test の DB に接続している", async () => {
    const [{ current_database }] = await prisma.$queryRaw<{ current_database: string }[]>`
      SELECT current_database()
    `;
    expect(current_database.endsWith("_test")).toBe(true);
  });
});

describe("ログイン状態（本物の session.ts + next/headers のモック）", () => {
  it("ログインしていなければ getCurrentUser は null", async () => {
    expect(await getCurrentUser()).toBeNull();
  });

  it("loginAs したユーザーを getCurrentUser が返す", async () => {
    const user = await createUser({ name: "田中", role: "AGENT" });
    await loginAs(user);
    expect(await getCurrentUser()).toEqual({ id: user.id, name: "田中", role: "AGENT" });
  });

  it("logout すると未ログインに戻る", async () => {
    await loginAs(await createUser({ role: "AGENT" }));
    await logout();
    expect(await getCurrentUser()).toBeNull();
  });

  it("未ログインの requireUser は /login へ飛ばす", async () => {
    await expectRedirect(requireUser(), "/login");
  });

  it("利用者の requireStaff は /portal へ飛ばす", async () => {
    await loginAs(await createUser({ role: "REQUESTER" }));
    await expectRedirect(requireStaff(), "/portal");
  });

  it("スタッフの requireStaff は通る", async () => {
    const staff = await createUser({ role: "AGENT" });
    await loginAs(staff);
    await expect(requireStaff()).resolves.toMatchObject({ id: staff.id });
  });
});
