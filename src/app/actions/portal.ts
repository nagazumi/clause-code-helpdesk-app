"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { addCustomerReply, createTicket } from "@/lib/portal";

export type NewTicketState = {
  error?: string;
  /** エラー時にフォームへ戻す入力内容 */
  values?: { subject: string; category: string; description: string };
};

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

export async function createTicketAction(
  _prev: NewTicketState,
  formData: FormData,
): Promise<NewTicketState> {
  const values = {
    subject: text(formData.get("subject")),
    category: text(formData.get("category")),
    description: text(formData.get("description")),
  };
  const result = await createTicket(values);
  if (!result.ok) return { error: result.error, values };
  redirect(`/portal/tickets/${result.id}`);
}

export async function portalReplyAction(
  formData: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ticketId = Number(text(formData.get("ticketId")));
  if (!Number.isInteger(ticketId) || ticketId < 1 || ticketId > 2_147_483_647) {
    return { ok: false, error: "チケットが見つかりません。" };
  }
  const result = await addCustomerReply(ticketId, text(formData.get("body")));
  if (result.ok) refresh();
  return result;
}
