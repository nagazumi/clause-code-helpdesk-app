import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { addMessage, changeTicket } from "@/lib/ticket-mutations";
import { createTicket, createUser } from "../support/factories";
import { loginAs } from "../support/session";

// 変更・履歴・通知は同じトランザクションで書く。ここでは「3つが揃って書かれる」ことと、
// 「内部メモと優先度の変更は利用者に通知しない」ことを確かめる。

async function setup(ticketOverrides: Parameters<typeof createTicket>[1] = {}) {
  const requester = await createUser({ name: "山本", role: "REQUESTER" });
  const agent = await createUser({ name: "田中", role: "AGENT" });
  const other = await createUser({ name: "中村", role: "AGENT" });
  const ticket = await createTicket(requester.id, ticketOverrides);
  await loginAs(agent);
  return { requester, agent, other, ticket };
}

const events = (ticketId: number) => prisma.ticketEvent.findMany({ where: { ticketId }, orderBy: { id: "asc" } });
const notificationsOf = (userId: number) => prisma.notification.findMany({ where: { userId } });

describe("changeTicket: ステータス", () => {
  it("チケット更新・履歴・依頼者への通知が揃って書かれる", async () => {
    const { requester, agent, ticket } = await setup();

    const result = await changeTicket(ticket.id, "status", "IN_PROGRESS");

    expect(result).toEqual({ ok: true });
    expect(await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({ status: "IN_PROGRESS" });
    expect(await events(ticket.id)).toMatchObject([
      { type: "STATUS_CHANGE", authorId: agent.id, meta: { from: "NEW", to: "IN_PROGRESS" } },
    ]);
    expect(await notificationsOf(requester.id)).toHaveLength(1);
  });

  it("解決済みにすると resolvedAt が入り、戻すと消える", async () => {
    const { ticket } = await setup();

    await changeTicket(ticket.id, "status", "RESOLVED");
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolvedAt).not.toBeNull();

    await changeTicket(ticket.id, "status", "IN_PROGRESS");
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).resolvedAt).toBeNull();
  });

  it("同じ値への変更は何も書かない", async () => {
    const { ticket } = await setup({ status: "IN_PROGRESS" });

    expect(await changeTicket(ticket.id, "status", "IN_PROGRESS")).toEqual({ ok: true });
    expect(await events(ticket.id)).toHaveLength(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it("不正な値と存在しないチケットは拒否し、何も書かない", async () => {
    const { ticket } = await setup();

    const bad = await changeTicket(ticket.id, "status", "HACKED");
    const missing = await changeTicket(999999, "status", "RESOLVED");

    expect([bad.ok, missing.ok]).toEqual([false, false]);
    expect(await events(ticket.id)).toHaveLength(0);
    expect(await prisma.notification.count()).toBe(0);
    expect(await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({ status: "NEW" });
  });
});

describe("changeTicket: 優先度", () => {
  it("履歴は残るが、依頼者には通知しない（優先度は内部情報）", async () => {
    const { requester, ticket } = await setup();

    await changeTicket(ticket.id, "priority", "URGENT");

    expect(await events(ticket.id)).toMatchObject([{ type: "PRIORITY_CHANGE", meta: { from: "NORMAL", to: "URGENT" } }]);
    expect(await notificationsOf(requester.id)).toHaveLength(0);
  });

  it("不正な値は拒否する", async () => {
    const { ticket } = await setup();

    expect((await changeTicket(ticket.id, "priority", "SUPER")).ok).toBe(false);
    expect(await events(ticket.id)).toHaveLength(0);
  });
});

describe("changeTicket: 担当者", () => {
  it("履歴（名前で記録）と、新しい担当者への通知が書かれる。依頼者には通知しない", async () => {
    const { requester, other, ticket } = await setup();

    await changeTicket(ticket.id, "assignee", String(other.id));

    expect(await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({ assigneeId: other.id });
    expect(await events(ticket.id)).toMatchObject([{ type: "ASSIGNEE_CHANGE", meta: { from: null, to: "中村" } }]);
    expect(await notificationsOf(other.id)).toHaveLength(1);
    expect(await notificationsOf(requester.id)).toHaveLength(0);
  });

  it("自分を担当にしても、自分には通知しない", async () => {
    const { agent, ticket } = await setup();

    await changeTicket(ticket.id, "assignee", String(agent.id));

    expect(await notificationsOf(agent.id)).toHaveLength(0);
  });

  it("利用者は担当者にできない", async () => {
    const { requester, ticket } = await setup();

    const result = await changeTicket(ticket.id, "assignee", String(requester.id));

    expect(result.ok).toBe(false);
    expect(await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({ assigneeId: null });
    expect(await events(ticket.id)).toHaveLength(0);
  });

  it("未割り当てに戻せる", async () => {
    const { agent, ticket } = await setup({ assigneeId: undefined });
    await changeTicket(ticket.id, "assignee", String(agent.id));

    await changeTicket(ticket.id, "assignee", "none");

    expect(await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toMatchObject({ assigneeId: null });
  });
});

describe("addMessage", () => {
  it("返信（REPLY）は依頼者に通知する", async () => {
    const { requester, agent, ticket } = await setup();

    expect(await addMessage(ticket.id, "REPLY", "確認しました")).toEqual({ ok: true });

    expect(await events(ticket.id)).toMatchObject([{ type: "REPLY", body: "確認しました", authorId: agent.id }]);
    expect(await notificationsOf(requester.id)).toHaveLength(1);
  });

  it("内部メモ（NOTE）は依頼者に絶対に通知しない。担当者（本人以外）にだけ知らせる", async () => {
    const { requester, other, ticket } = await setup({});
    await prisma.ticket.update({ where: { id: ticket.id }, data: { assigneeId: other.id } });

    await addMessage(ticket.id, "NOTE", "この顧客は要注意");

    expect(await notificationsOf(requester.id)).toHaveLength(0);
    expect(await notificationsOf(other.id)).toHaveLength(1);
  });

  it("自分が担当のチケットに書いた内部メモは、誰にも通知しない", async () => {
    const { agent, ticket } = await setup();
    await prisma.ticket.update({ where: { id: ticket.id }, data: { assigneeId: agent.id } });

    await addMessage(ticket.id, "NOTE", "メモ");

    expect(await prisma.notification.count()).toBe(0);
  });

  it("空の本文・長すぎる本文・存在しないチケットは拒否し、何も書かない", async () => {
    const { ticket } = await setup();

    const empty = await addMessage(ticket.id, "REPLY", "   ");
    const tooLong = await addMessage(ticket.id, "REPLY", "あ".repeat(5001));
    const missing = await addMessage(999999, "REPLY", "本文");

    expect([empty.ok, tooLong.ok, missing.ok]).toEqual([false, false, false]);
    expect(await events(ticket.id)).toHaveLength(0);
    expect(await prisma.notification.count()).toBe(0);
  });
});
