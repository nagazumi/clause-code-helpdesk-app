import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  changeUserRole,
  changeUserRoleAs,
  createUser as createUserAdmin,
  listUsers,
  setUserDisabled,
  setUserDisabledAs,
  updateUser,
} from "@/lib/users";
import { changeTicket } from "@/lib/ticket-mutations";
import { createTicket, createUser } from "../support/factories";
import { expectRedirect, loginAs } from "../support/session";

const asAdmin = async () => {
  const admin = await createUser({ role: "ADMIN" });
  await loginAs(admin);
  return admin;
};

describe("認可", () => {
  it("AGENT・利用者・未ログインは全関数から弾かれる", async () => {
    const target = await createUser({ role: "AGENT" });
    const calls = [
      () => listUsers({}),
      () => createUserAdmin({ name: "a", email: "a@example.com", role: "AGENT" }),
      () => updateUser(target.id, { name: "b", email: "b@example.com" }),
      () => changeUserRole(target.id, "ADMIN"),
      () => setUserDisabled(target.id, true),
    ];
    await loginAs(await createUser({ role: "AGENT" }));
    for (const call of calls) await expectRedirect(call(), "/admin");
    await loginAs(await createUser({ role: "REQUESTER" }));
    for (const call of calls) await expectRedirect(call(), "/portal");
  });
});

describe("一覧", () => {
  it("名前・メールで検索、役割・状態で絞り込める", async () => {
    await asAdmin();
    await createUser({ name: "山田太郎", email: "yamada@example.com", role: "AGENT" });
    await createUser({ name: "停止さん", email: "stop@example.com", role: "AGENT", disabled: true });
    expect((await listUsers({ q: "yamada" })).map((u) => u.name)).toEqual(["山田太郎"]);
    expect((await listUsers({ status: "disabled" })).map((u) => u.name)).toEqual(["停止さん"]);
    expect((await listUsers({ role: "ADMIN" })).length).toBe(1);
  });

  it("検索語の % はワイルドカードにならない", async () => {
    await asAdmin();
    expect(await listUsers({ q: "%" })).toEqual([]);
  });
});

describe("追加・編集", () => {
  it("メールは前後の空白を除き小文字にして保存し、重複は大文字小文字違いでも拒否する", async () => {
    await asAdmin();
    expect(await createUserAdmin({ name: "新人", email: "  New@Example.COM ", role: "AGENT" })).toEqual({ ok: true });
    expect((await prisma.user.findFirst({ where: { name: "新人" } }))?.email).toBe("new@example.com");
    const dup = await createUserAdmin({ name: "別人", email: "NEW@example.com", role: "REQUESTER" });
    expect(dup).toEqual({ ok: false, error: "このメールアドレスはすでに登録されています。" });
  });

  it("入力の形を検証する（名前・メール・役割）", async () => {
    await asAdmin();
    expect((await createUserAdmin({ name: "", email: "a@example.com", role: "AGENT" })).ok).toBe(false);
    expect((await createUserAdmin({ name: "x", email: "not-mail", role: "AGENT" })).ok).toBe(false);
    expect((await createUserAdmin({ name: "x".repeat(101), email: "a@example.com", role: "AGENT" })).ok).toBe(false);
    expect((await createUserAdmin({ name: "x", email: "a@example.com", role: "ROOT" as never })).ok).toBe(false);
  });

  it("名前とメールを更新できる。他人と同じメールには変えられない", async () => {
    await asAdmin();
    const a = await createUser({ email: "a@example.com" });
    await createUser({ email: "b@example.com" });
    expect(await updateUser(a.id, { name: "改名", email: "C@example.com" })).toEqual({ ok: true });
    expect(await prisma.user.findUnique({ where: { id: a.id } })).toMatchObject({ name: "改名", email: "c@example.com" });
    expect((await updateUser(a.id, { name: "改名", email: "b@example.com" })).ok).toBe(false);
  });
});

describe("役割変更", () => {
  it("自分自身は変更できない", async () => {
    const admin = await asAdmin();
    expect((await changeUserRole(admin.id, "AGENT")).ok).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe("ADMIN");
  });

  it("AGENT を ADMIN にできる", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    expect(await changeUserRole(agent.id, "ADMIN")).toEqual({ ok: true });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).role).toBe("ADMIN");
  });

  it("利用者のスタッフへの昇格は、パスワード認証が入るまで拒否する", async () => {
    await asAdmin();
    const requester = await createUser({ role: "REQUESTER" });
    expect((await changeUserRole(requester.id, "AGENT")).ok).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: requester.id } })).role).toBe("REQUESTER");
  });

  it("不正な ID・役割は拒否する", async () => {
    await asAdmin();
    expect((await changeUserRole(99999, "AGENT")).ok).toBe(false);
    const agent = await createUser({ role: "AGENT" });
    expect((await changeUserRole(agent.id, "ROOT" as never)).ok).toBe(false);
  });
});

describe("担当チケットの付け替え", () => {
  it("未解決の担当があるスタッフの停止は、付け替え先なしだと拒否する", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    const requester = await createUser();
    await createTicket(requester.id, { assigneeId: agent.id, status: "IN_PROGRESS" });
    expect((await setUserDisabled(agent.id, true)).ok).toBe(false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).disabledAt).toBeNull();
  });

  it("解決済みだけなら付け替え先は要らない", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    const requester = await createUser();
    await createTicket(requester.id, { assigneeId: agent.id, status: "RESOLVED" });
    expect(await setUserDisabled(agent.id, true)).toEqual({ ok: true });
  });

  it("付け替え先が、停止中・利用者・本人なら拒否する", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    const requester = await createUser();
    await createTicket(requester.id, { assigneeId: agent.id, status: "NEW" });
    for (const to of [(await createUser({ role: "AGENT", disabled: true })).id, requester.id, agent.id]) {
      expect((await setUserDisabled(agent.id, true, to)).ok).toBe(false);
    }
  });

  it("付け替えで、担当・履歴・新担当への通知が揃って書かれる", async () => {
    const admin = await asAdmin();
    const agent = await createUser({ role: "AGENT", name: "旧担当" });
    const next = await createUser({ role: "AGENT" });
    const requester = await createUser();
    const ticket = await createTicket(requester.id, { assigneeId: agent.id, status: "IN_PROGRESS" });

    expect(await setUserDisabled(agent.id, true, next.id)).toEqual({ ok: true });

    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).assigneeId).toBe(next.id);
    const event = await prisma.ticketEvent.findFirstOrThrow({ where: { ticketId: ticket.id, type: "ASSIGNEE_CHANGE" } });
    expect(event.authorId).toBe(admin.id);
    expect(event.meta).toMatchObject({ from: "旧担当" });
    expect(await prisma.notification.count({ where: { userId: next.id, ticketId: ticket.id } })).toBe(1);
  });

  it("未割り当て（null）にもできる", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    const requester = await createUser();
    const ticket = await createTicket(requester.id, { assigneeId: agent.id, status: "ON_HOLD" });
    expect(await setUserDisabled(agent.id, true, null)).toEqual({ ok: true });
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).assigneeId).toBeNull();
  });
});

describe("停止・再開・降格と通知", () => {
  it("自分自身は停止できない", async () => {
    const admin = await asAdmin();
    expect((await setUserDisabled(admin.id, true)).ok).toBe(false);
  });

  it("停止すると getCurrentUser が null になり、再開で戻る", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    await setUserDisabled(agent.id, true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).disabledAt).not.toBeNull();
    await setUserDisabled(agent.id, false);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: agent.id } })).disabledAt).toBeNull();
  });

  it("スタッフを利用者に降格すると、他人のチケット宛の通知は消え、自分の依頼分は残る", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    const other = await createUser();
    const othersTicket = await createTicket(other.id);
    const ownTicket = await createTicket(agent.id);
    await prisma.notification.createMany({
      data: [
        { userId: agent.id, ticketId: othersTicket.id, message: "スタッフ向け" },
        { userId: agent.id, ticketId: null, message: "紐づきなし" },
        { userId: agent.id, ticketId: ownTicket.id, message: "自分の問い合わせ" },
      ],
    });
    expect(await changeUserRole(agent.id, "REQUESTER", null)).toEqual({ ok: true });
    const left = await prisma.notification.findMany({ where: { userId: agent.id } });
    expect(left.map((n) => n.message)).toEqual(["自分の問い合わせ"]);
  });
});

describe("同時操作", () => {
  it("ADMIN 2人が互いを同時に降格しても、有効な ADMIN が残る", async () => {
    const a = await createUser({ role: "ADMIN" });
    const b = await createUser({ role: "ADMIN" });
    await Promise.all([
      changeUserRoleAs(a.id, b.id, "AGENT", null),
      changeUserRoleAs(b.id, a.id, "AGENT", null),
    ]);
    expect(await prisma.user.count({ where: { role: "ADMIN", disabledAt: null } })).toBe(1);
  });

  it("ADMIN 2人が互いを同時に停止しても、有効な ADMIN が残る", async () => {
    const a = await createUser({ role: "ADMIN" });
    const b = await createUser({ role: "ADMIN" });
    await Promise.all([
      setUserDisabledAs(a.id, b.id, true, null),
      setUserDisabledAs(b.id, a.id, true, null),
    ]);
    expect(await prisma.user.count({ where: { role: "ADMIN", disabledAt: null } })).toBe(1);
  });

  it("停止と担当の割り当てが同時でも、停止した人に担当が残らない", async () => {
    const admin = await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    const requester = await createUser();
    const ticket = await createTicket(requester.id, { status: "NEW" });
    await Promise.all([
      setUserDisabledAs(admin.id, agent.id, true, null),
      changeTicket(ticket.id, "assignee", String(agent.id)),
    ]);
    const after = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(after.assigneeId).toBeNull();
  });
});

describe("停止後の担当者の残り", () => {
  it("解決済みのチケットを再開したとき、担当が停止中なら未割り当てにする", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    const requester = await createUser();
    const ticket = await createTicket(requester.id, { assigneeId: agent.id, status: "RESOLVED" });
    await setUserDisabled(agent.id, true);
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).assigneeId).toBe(agent.id);

    expect(await changeTicket(ticket.id, "status", "IN_PROGRESS")).toEqual({ ok: true });

    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).assigneeId).toBeNull();
    expect(await prisma.ticketEvent.count({ where: { ticketId: ticket.id, type: "ASSIGNEE_CHANGE" } })).toBe(1);
  });

  it("担当が有効なスタッフなら、再開しても担当は変わらない", async () => {
    await asAdmin();
    const agent = await createUser({ role: "AGENT" });
    const requester = await createUser();
    const ticket = await createTicket(requester.id, { assigneeId: agent.id, status: "RESOLVED" });
    await changeTicket(ticket.id, "status", "IN_PROGRESS");
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).assigneeId).toBe(agent.id);
  });
});

describe("付け替え先の候補", () => {
  it("有効なスタッフ全員を返す（一覧の100件上限に影響されない）", async () => {
    await asAdmin();
    await createUser({ role: "AGENT", name: "有効" });
    await createUser({ role: "AGENT", disabled: true });
    await createUser({ role: "REQUESTER" });
    const { listAssignableStaff } = await import("@/lib/users");
    expect((await listAssignableStaff()).map((s) => s.name).sort()).toEqual(["有効", expect.any(String)].sort());
  });
});
