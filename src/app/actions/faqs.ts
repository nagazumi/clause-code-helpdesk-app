"use server";

import { refresh } from "next/cache";
import { deleteFaq, saveFaq } from "@/lib/faqs";

export type FaqFormState = {
  ok?: boolean;
  error?: string;
  /** 入力内容。エラー時にフォームへ戻して、書いた文章を失わせない */
  values?: { question: string; answer: string; category: string; published: boolean; sortOrder: string };
};

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

export async function saveFaqAction(_prev: FaqFormState, formData: FormData): Promise<FaqFormState> {
  const values = {
    question: text(formData.get("question")),
    answer: text(formData.get("answer")),
    category: text(formData.get("category")),
    published: formData.get("published") === "on",
    sortOrder: text(formData.get("sortOrder")),
  };

  const rawId = text(formData.get("id"));
  const id = rawId === "" ? undefined : Number(rawId);
  if (id !== undefined && (!Number.isInteger(id) || id < 1)) {
    return { error: "FAQ が見つかりません。", values };
  }

  const result = await saveFaq({
    id,
    ...values,
    sortOrder: values.sortOrder.trim() === "" ? 0 : Number(values.sortOrder),
  });
  if (!result.ok) return { error: result.error, values };

  refresh();
  // 追加のときは次の入力に備えて空に戻す。編集のときは保存した内容を表示し続ける
  return { ok: true, values: id === undefined ? undefined : values };
}

export async function deleteFaqAction(id: number): Promise<void> {
  if (!Number.isInteger(id) || id < 1) return;
  await deleteFaq(id);
  refresh();
}
