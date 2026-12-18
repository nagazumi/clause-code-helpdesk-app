import { describe, expect, it } from "vitest";
import { listPublishedFaqs } from "@/lib/faqs";
import { prisma } from "@/lib/prisma";
import { escapeLike } from "@/lib/search";
import { listTickets } from "@/lib/tickets";
import { createTicket, createUser } from "../support/factories";
import { loginAs } from "../support/session";

// 検索語の % と _ は LIKE のワイルドカード、\ はその退避文字。利用者が入力した文字は、
// ワイルドカードではなく、ただの文字として探す（検索語 "%" で全件ヒットしてはいけない）。

describe("escapeLike", () => {
  it("%・_・\\ を \\ で退避する", () => {
    expect(escapeLike("100%")).toBe("100\\%");
    expect(escapeLike("a_b")).toBe("a\\_b");
    expect(escapeLike("a\\b")).toBe("a\\\\b");
  });

  it("普通の文字はそのまま", () => {
    expect(escapeLike("ログイン abc 123")).toBe("ログイン abc 123");
  });
});

describe("チケット検索（スタッフ）", () => {
  async function setup() {
    const requester = await createUser({ name: "山本", role: "REQUESTER" });
    await loginAs(await createUser({ role: "AGENT" }));
    await createTicket(requester.id, { subject: "料金が100%増えた" });
    await createTicket(requester.id, { subject: "user_name が表示されない" });
    await createTicket(requester.id, { subject: "パス C:\\temp を開けない" });
    await createTicket(requester.id, { subject: "ただの問い合わせ" });
  }
  const subjects = async (q: string) => (await listTickets({ view: "all", q })).map((t) => t.subject);

  it("% は、% を含む件名だけにヒットする（全件にならない）", async () => {
    await setup();
    expect(await subjects("%")).toEqual(["料金が100%増えた"]);
  });

  it("_ は、_ を含む件名だけにヒットする（任意の1文字にならない）", async () => {
    await setup();
    expect(await subjects("_")).toEqual(["user_name が表示されない"]);
    expect(await subjects("user_name")).toEqual(["user_name が表示されない"]);
    expect(await subjects("user-name")).toEqual([]);
  });

  it("\\ も、ただの文字として探せる", async () => {
    await setup();
    expect(await subjects("C:\\temp")).toEqual(["パス C:\\temp を開けない"]);
  });

  it("普通の検索は、これまでどおり大文字小文字を区別せず部分一致する", async () => {
    await setup();
    expect(await subjects("USER_NAME")).toEqual(["user_name が表示されない"]);
    expect(await subjects("問い合わせ")).toEqual(["ただの問い合わせ"]);
  });
});

describe("FAQ 検索（ポータル）", () => {
  async function setup() {
    await prisma.faq.create({ data: { question: "割引は50%までですか", answer: "はい" } });
    await prisma.faq.create({ data: { question: "ID の書式", answer: "user_id を使います" } });
    await prisma.faq.create({ data: { question: "ふつうの質問", answer: "ふつうの回答" } });
  }
  const questions = async (q: string) => (await listPublishedFaqs(q)).map((f) => f.question);

  it("% は、% を含む FAQ だけにヒットする", async () => {
    await setup();
    expect(await questions("%")).toEqual(["割引は50%までですか"]);
  });

  it("_ は、回答の中の _ も、ただの文字として探す", async () => {
    await setup();
    expect(await questions("_")).toEqual(["ID の書式"]);
    expect(await questions("user-id")).toEqual([]);
  });

  it("普通の検索は、これまでどおり動く", async () => {
    await setup();
    expect(await questions("ふつう")).toEqual(["ふつうの質問"]);
  });
});
