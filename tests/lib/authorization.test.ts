import { describe, expect, it } from "vitest";
import { deleteFaq, listAllFaqs, listPublishedFaqs, saveFaq } from "@/lib/faqs";
import { prisma } from "@/lib/prisma";
import { addMessage, changeTicket } from "@/lib/ticket-mutations";
import { countTickets, getTicketDetail, listStaff, listTickets } from "@/lib/tickets";
import { createTicket, createUser } from "../support/factories";
import { expectRedirect, loginAs } from "../support/session";

// 認可は画面だけでなく、データを触る関数の先頭でも行う（Server Action は直接呼ばれうるため）。
// スタッフ専用の関数を、未ログイン・利用者が呼んだときに「弾かれる」「何も書き換わらない」ことを確かめる。

/** スタッフ専用の関数の一覧。ticketId / faqId は、呼ぶ時点で存在するものを渡す */
function staffOnlyCalls(ticketId: number, faqId: number) {
  const faqInput = { question: "Q", answer: "A", category: "OTHER", published: true, sortOrder: 0 };
  return [
    ["listTickets", () => listTickets({ view: "all" })],
    ["countTickets", () => countTickets()],
    ["getTicketDetail", () => getTicketDetail(ticketId)],
    ["listStaff", () => listStaff()],
    ["addMessage(REPLY)", () => addMessage(ticketId, "REPLY", "不正な返信")],
    ["addMessage(NOTE)", () => addMessage(ticketId, "NOTE", "不正なメモ")],
    ["changeTicket(status)", () => changeTicket(ticketId, "status", "RESOLVED")],
    ["changeTicket(priority)", () => changeTicket(ticketId, "priority", "URGENT")],
    ["changeTicket(assignee)", () => changeTicket(ticketId, "assignee", "none")],
    ["listAllFaqs", () => listAllFaqs()],
    ["saveFaq(追加)", () => saveFaq(faqInput)],
    ["saveFaq(編集)", () => saveFaq({ ...faqInput, id: faqId, question: "書き換え" })],
    ["deleteFaq", () => deleteFaq(faqId)],
  ] as const;
}

async function seed() {
  const requester = await createUser({ role: "REQUESTER" });
  const ticket = await createTicket(requester.id);
  const faq = await prisma.faq.create({ data: { question: "元の質問", answer: "元の回答" } });
  return { requester, ticket, faq };
}

/** 弾かれた後に、データが何も変わっていないこと */
async function expectNothingChanged(ticketId: number, faqId: number) {
  const ticket = await prisma.ticket.findUniqueOrThrow({ where: { id: ticketId } });
  expect(ticket).toMatchObject({ status: "NEW", priority: "NORMAL", assigneeId: null });
  expect(await prisma.ticketEvent.count()).toBe(0);
  expect(await prisma.notification.count()).toBe(0);
  expect(await prisma.faq.findMany()).toMatchObject([{ id: faqId, question: "元の質問" }]);
}

describe("スタッフ専用の関数", () => {
  it("未ログインは /login へ飛ばされ、何も書き換わらない", async () => {
    const { ticket, faq } = await seed();

    for (const [name, call] of staffOnlyCalls(ticket.id, faq.id)) {
      await expectRedirect(call(), "/login").catch((e) => {
        throw new Error(`${name}: ${e.message}`);
      });
    }
    await expectNothingChanged(ticket.id, faq.id);
  });

  it("利用者（REQUESTER）は /portal へ飛ばされ、何も書き換わらない", async () => {
    const { requester, ticket, faq } = await seed();
    await loginAs(requester);

    for (const [name, call] of staffOnlyCalls(ticket.id, faq.id)) {
      await expectRedirect(call(), "/portal").catch((e) => {
        throw new Error(`${name}: ${e.message}`);
      });
    }
    await expectNothingChanged(ticket.id, faq.id);
  });

  it("担当者（AGENT）は呼べる", async () => {
    const { ticket } = await seed();
    await loginAs(await createUser({ role: "AGENT" }));

    await expect(listTickets({ view: "all" })).resolves.toHaveLength(1);
    await expect(getTicketDetail(ticket.id)).resolves.toMatchObject({ id: ticket.id });
    await expect(listAllFaqs()).resolves.toHaveLength(1);
  });

  it("管理者（ADMIN）も呼べる", async () => {
    await seed();
    await loginAs(await createUser({ role: "ADMIN" }));

    await expect(listStaff()).resolves.toHaveLength(1);
  });
});

describe("FAQ の公開側（認可なしで呼べる）", () => {
  it("未ログインでも公開中の FAQ だけが見え、非公開は見えない", async () => {
    await prisma.faq.create({ data: { question: "公開", answer: "a", published: true } });
    await prisma.faq.create({ data: { question: "非公開", answer: "b", published: false } });

    const faqs = await listPublishedFaqs();

    expect(faqs.map((f) => f.question)).toEqual(["公開"]);
  });

  it("検索しても非公開の FAQ は出ない", async () => {
    await prisma.faq.create({ data: { question: "返金について", answer: "a", published: false } });

    expect(await listPublishedFaqs("返金")).toEqual([]);
  });
});
