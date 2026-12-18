import { describe, expect, it } from "vitest";
import { throttleKey } from "@/lib/throttle";
import { addCustomerReply, createTicket as createPortalTicket, getMyTicket, listMyTickets, TICKET_USER_LIMIT } from "@/lib/portal";
import { prisma } from "@/lib/prisma";
import { createEvent, createTicket, createUser } from "../support/factories";
import { expectRedirect, loginAs } from "../support/session";

// 【最重要】内部情報（内部メモ・優先度や担当者の変更履歴・期限）を利用者に見せない。
// lib/portal.ts は「画面で隠す」のではなく、クエリの時点でそもそも取得しない。
// ここでは取得結果そのものに内部情報が入っていないことを確かめる。

const SECRET_NOTE = "内部メモ：この顧客は返金の常習者なので注意";
const STAFF_ONLY_NAME = "内部担当の田中";

/** 全種類のイベントが付いたチケットを作る（利用者に見せてよいのは REPLY と STATUS_CHANGE だけ） */
async function setup() {
  const requester = await createUser({ name: "山本 美咲", role: "REQUESTER" });
  const staff = await createUser({ name: STAFF_ONLY_NAME, role: "AGENT" });
  const ticket = await createTicket(requester.id, {
    priority: "URGENT",
    dueAt: new Date("2030-01-01T00:00:00Z"),
    assigneeId: staff.id,
  });
  await createEvent(ticket.id, "CREATED", { authorId: requester.id });
  await createEvent(ticket.id, "REPLY", { authorId: staff.id, body: "確認します" });
  await createEvent(ticket.id, "NOTE", { authorId: staff.id, body: SECRET_NOTE });
  await createEvent(ticket.id, "PRIORITY_CHANGE", { authorId: staff.id, meta: { from: "NORMAL", to: "URGENT" } });
  await createEvent(ticket.id, "ASSIGNEE_CHANGE", { authorId: staff.id, meta: { from: null, to: STAFF_ONLY_NAME } });
  await createEvent(ticket.id, "STATUS_CHANGE", { authorId: staff.id, meta: { from: "NEW", to: "IN_PROGRESS" } });
  return { requester, staff, ticket };
}

describe("getMyTicket（利用者に返す内容）", () => {
  it("会話は REPLY と STATUS_CHANGE だけで、NOTE・優先度・担当者の変更履歴は含まれない", async () => {
    const { requester, ticket } = await setup();
    await loginAs(requester);

    const result = await getMyTicket(ticket.id);

    expect(result).not.toBeNull();
    const types = result!.events.map((e) => e.type);
    expect(types.sort()).toEqual(["REPLY", "STATUS_CHANGE"]);
  });

  it("内部メモの本文・優先度・期限が、返す値のどこにも含まれない", async () => {
    const { requester, ticket } = await setup();
    await loginAs(requester);

    const json = JSON.stringify(await getMyTicket(ticket.id));

    expect(json).not.toContain(SECRET_NOTE);
    expect(json).not.toContain("NOTE");
    expect(json).not.toContain("PRIORITY_CHANGE");
    expect(json).not.toContain("ASSIGNEE_CHANGE");
    expect(json).not.toContain("URGENT"); // 優先度の値（変更履歴の meta にも入る）
    expect(json).not.toContain("priority");
    expect(json).not.toContain("dueAt");
    expect(json).not.toContain("2030-01-01"); // 期限の日付
  });

  it("チケット本体の項目は、利用者向けに決めたものだけ", async () => {
    const { requester, ticket } = await setup();
    await loginAs(requester);

    const result = await getMyTicket(ticket.id);

    expect(Object.keys(result!).sort()).toEqual(
      ["assignee", "createdAt", "description", "events", "id", "requester", "status", "subject", "updatedAt"].sort(),
    );
  });

  it("他の人のチケットは取得できない（存在しない場合と同じ null）", async () => {
    const { ticket } = await setup();
    const stranger = await createUser({ role: "REQUESTER" });
    await loginAs(stranger);

    expect(await getMyTicket(ticket.id)).toBeNull();
  });

  it("スタッフがポータル経由で他人のチケットを見ても、自分が依頼者でなければ取得できない", async () => {
    const { ticket, staff } = await setup();
    await loginAs(staff);

    expect(await getMyTicket(ticket.id)).toBeNull();
  });

  it("未ログインは /login へ", async () => {
    const { ticket } = await setup();
    await expectRedirect(getMyTicket(ticket.id), "/login");
  });
});

describe("listMyTickets", () => {
  it("自分のチケットだけを返し、項目は id・件名・状態・更新日時だけ", async () => {
    const me = await createUser({ role: "REQUESTER" });
    const other = await createUser({ role: "REQUESTER" });
    const mine = await createTicket(me.id, { subject: "私の問い合わせ", priority: "URGENT" });
    await createTicket(other.id, { subject: "他人の問い合わせ" });
    await loginAs(me);

    const list = await listMyTickets();

    expect(list.map((t) => t.id)).toEqual([mine.id]);
    expect(Object.keys(list[0]).sort()).toEqual(["id", "status", "subject", "updatedAt"]);
  });

  it("未ログインは /login へ", async () => {
    await expectRedirect(listMyTickets(), "/login");
  });
});

describe("addCustomerReply", () => {
  it("他人のチケットには返信できず、何も書き込まれない", async () => {
    const { ticket } = await setup();
    const stranger = await createUser({ role: "REQUESTER" });
    await loginAs(stranger);
    const before = await prisma.ticketEvent.count();

    const result = await addCustomerReply(ticket.id, "のぞき見");

    expect(result.ok).toBe(false);
    expect(await prisma.ticketEvent.count()).toBe(before);
  });

  it("自分のチケットへの返信は REPLY として記録される（NOTE にはならない）", async () => {
    const { requester, ticket } = await setup();
    await loginAs(requester);

    const result = await addCustomerReply(ticket.id, "追加情報です");

    expect(result.ok).toBe(true);
    const last = await prisma.ticketEvent.findFirstOrThrow({ where: { ticketId: ticket.id }, orderBy: { id: "desc" } });
    expect(last).toMatchObject({ type: "REPLY", body: "追加情報です", authorId: requester.id });
  });

  it("未ログインは /login へ", async () => {
    const { ticket } = await setup();
    await expectRedirect(addCustomerReply(ticket.id, "x"), "/login");
  });
});

describe("createTicket（ポータルからの起票）", () => {
  it("未ログインは /login へ飛ばし、何も作らない", async () => {
    await expectRedirect(
      createPortalTicket({ subject: "件名", description: "本文", category: "OTHER" }),
      "/login",
    );
    expect(await prisma.ticket.count()).toBe(0);
  });

  it("依頼者は常にログイン中の本人になり、優先度は通常になる（利用者は指定できない）", async () => {
    const me = await createUser({ role: "REQUESTER" });
    await loginAs(me);

    const result = await createPortalTicket({ subject: "件名", description: "本文", category: "BUG" });

    expect(result.ok).toBe(true);
    const ticket = await prisma.ticket.findFirstOrThrow();
    expect(ticket).toMatchObject({ requesterId: me.id, priority: "NORMAL", category: "BUG" });
  });

  it("不正なカテゴリ・空の件名・長すぎる件名は拒否する", async () => {
    await loginAs(await createUser({ role: "REQUESTER" }));

    const badCategory = await createPortalTicket({ subject: "件名", description: "本文", category: "HACK" });
    const emptySubject = await createPortalTicket({ subject: "  ", description: "本文", category: "OTHER" });
    const longSubject = await createPortalTicket({ subject: "あ".repeat(101), description: "本文", category: "OTHER" });

    expect([badCategory.ok, emptySubject.ok, longSubject.ok]).toEqual([false, false, false]);
    expect(await prisma.ticket.count()).toBe(0);
  });
});

describe("起票の上限（スタッフ全員に通知が飛ぶため）", () => {
  const valid = { subject: "件名", description: "本文", category: "OTHER" };

  it("同じ利用者は 1時間に TICKET_USER_LIMIT 件まで。超えるとチケットも通知も作らない", async () => {
    await createUser({ role: "AGENT" });
    const requester = await createUser({ role: "REQUESTER" });
    await loginAs(requester);
    for (let i = 0; i < TICKET_USER_LIMIT; i++) expect((await createPortalTicket(valid)).ok).toBe(true);
    const notifications = await prisma.notification.count();
    const denied = await createPortalTicket(valid);
    expect(denied.ok).toBe(false);
    expect(await prisma.ticket.count()).toBe(TICKET_USER_LIMIT);
    expect(await prisma.notification.count()).toBe(notifications);
  });

  it("別の利用者の枠は使わない", async () => {
    const a = await createUser({ role: "REQUESTER" });
    const b = await createUser({ role: "REQUESTER" });
    await loginAs(a);
    for (let i = 0; i < TICKET_USER_LIMIT + 1; i++) await createPortalTicket(valid);
    await loginAs(b);
    expect((await createPortalTicket(valid)).ok).toBe(true);
  });

  it("全体の上限は設けない（アカウントを量産されても、正規の利用者の起票を止められないように。ADR-0009）", async () => {
    // 多数の利用者が起票した後でも、新しい利用者は自分の枠の範囲で起票できる
    for (let i = 0; i < 25; i++) {
      await loginAs(await createUser({ role: "REQUESTER" }));
      for (let j = 0; j < TICKET_USER_LIMIT; j++) expect((await createPortalTicket(valid)).ok).toBe(true);
    }
    await loginAs(await createUser({ role: "REQUESTER" }));
    expect((await createPortalTicket(valid)).ok).toBe(true);
    expect(await prisma.loginThrottle.count({ where: { key: throttleKey("ticket-global", "all") } })).toBe(0);
  });

  it("入力が不正な試行は、枠を使わない", async () => {
    await loginAs(await createUser({ role: "REQUESTER" }));
    for (let i = 0; i < TICKET_USER_LIMIT + 2; i++) await createPortalTicket({ ...valid, subject: "" });
    expect((await createPortalTicket(valid)).ok).toBe(true);
  });
});
