import "server-only";
import { requireStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { escapeLike } from "@/lib/search";
import { CATEGORIES } from "@/lib/ticket-labels";

export const MAX_QUESTION = 200;
export const MAX_ANSWER = 2000;
const MAX_SORT_ORDER = 9999;

export type FaqInput = {
  id?: number;
  question: string;
  answer: string;
  category: string;
  published: boolean;
  sortOrder: number;
};

export type FaqResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): FaqResult => ({ ok: false, error });

/** 公開中の FAQ。ポータルは未ログインでも見られるので、認可なしで呼べる */
export function listPublishedFaqs(query?: string) {
  const q = query?.trim();
  return prisma.faq.findMany({
    where: {
      published: true,
      ...(q
        ? {
            OR: [
              { question: { contains: escapeLike(q), mode: "insensitive" } },
              { answer: { contains: escapeLike(q), mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, question: true, answer: true, category: true },
  });
}

/** 非公開も含めた全件（管理用） */
export async function listAllFaqs() {
  await requireStaff();
  return prisma.faq.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
}

export async function saveFaq(input: FaqInput): Promise<FaqResult> {
  await requireStaff();

  const question = input.question.trim();
  const answer = input.answer.trim();
  const category = CATEGORIES.find((c) => c === input.category);
  if (!question) return fail("質問を入力してください。");
  if (question.length > MAX_QUESTION) return fail(`質問は${MAX_QUESTION}文字以内にしてください。`);
  if (!answer) return fail("回答を入力してください。");
  if (answer.length > MAX_ANSWER) return fail(`回答は${MAX_ANSWER}文字以内にしてください。`);
  if (!category) return fail("カテゴリを選んでください。");
  if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0 || input.sortOrder > MAX_SORT_ORDER) {
    return fail(`表示順は0〜${MAX_SORT_ORDER}の整数で入力してください。`);
  }

  const data = { question, answer, category, published: input.published, sortOrder: input.sortOrder };
  if (input.id === undefined) {
    await prisma.faq.create({ data });
    return { ok: true };
  }
  const updated = await prisma.faq.updateMany({ where: { id: input.id }, data });
  return updated.count === 0 ? fail("この FAQ は既に削除されています。") : { ok: true };
}

export async function deleteFaq(id: number): Promise<FaqResult> {
  await requireStaff();
  await prisma.faq.deleteMany({ where: { id } });
  return { ok: true };
}
