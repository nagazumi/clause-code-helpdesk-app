import { beforeEach, describe, expect, it } from "vitest";
import { MAX_ANSWER, MAX_QUESTION, deleteFaq, saveFaq } from "@/lib/faqs";
import { prisma } from "@/lib/prisma";
import { createUser } from "../support/factories";
import { loginAs } from "../support/session";

// 入力の検証はアプリ側で行う（DB の列には長さ制限が無い）。不正な入力は拒否して、何も書かない。

const valid = { question: "返金はできますか", answer: "できます", category: "BILLING", published: true, sortOrder: 1 };

beforeEach(async () => {
  await loginAs(await createUser({ role: "AGENT" }));
});

describe("saveFaq の入力検証", () => {
  it("正しい入力は追加できる。前後の空白は除く", async () => {
    const result = await saveFaq({ ...valid, question: "  返金はできますか  " });

    expect(result).toEqual({ ok: true });
    expect(await prisma.faq.findFirstOrThrow()).toMatchObject({ question: "返金はできますか", category: "BILLING" });
  });

  it.each([
    ["質問が空", { question: "   " }],
    ["質問が長すぎる", { question: "あ".repeat(MAX_QUESTION + 1) }],
    ["回答が空", { answer: "" }],
    ["回答が長すぎる", { answer: "あ".repeat(MAX_ANSWER + 1) }],
    ["カテゴリが不正", { category: "HACK" }],
    ["表示順が負", { sortOrder: -1 }],
    ["表示順が小数", { sortOrder: 1.5 }],
    ["表示順が上限超え", { sortOrder: 10000 }],
    ["表示順が NaN", { sortOrder: Number.NaN }],
  ])("%s は拒否し、何も書かない", async (_label, override) => {
    const result = await saveFaq({ ...valid, ...override });

    expect(result.ok).toBe(false);
    expect(await prisma.faq.count()).toBe(0);
  });

  it("上限ちょうどの長さは通る", async () => {
    const result = await saveFaq({ ...valid, question: "あ".repeat(MAX_QUESTION), answer: "あ".repeat(MAX_ANSWER) });

    expect(result.ok).toBe(true);
  });

  it("既存の FAQ を編集できる", async () => {
    const faq = await prisma.faq.create({ data: { question: "旧", answer: "旧" } });

    expect(await saveFaq({ ...valid, id: faq.id })).toEqual({ ok: true });
    expect(await prisma.faq.findUniqueOrThrow({ where: { id: faq.id } })).toMatchObject({ question: valid.question });
  });

  it("削除済みの FAQ を編集しようとするとエラーになり、新しく作られない", async () => {
    const result = await saveFaq({ ...valid, id: 999999 });

    expect(result.ok).toBe(false);
    expect(await prisma.faq.count()).toBe(0);
  });
});

describe("deleteFaq", () => {
  it("指定した FAQ だけを削除する", async () => {
    const target = await prisma.faq.create({ data: { question: "消す", answer: "a" } });
    const keep = await prisma.faq.create({ data: { question: "残す", answer: "b" } });

    await deleteFaq(target.id);

    expect((await prisma.faq.findMany()).map((f) => f.id)).toEqual([keep.id]);
  });
});
