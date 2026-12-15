"use server";

import { refresh } from "next/cache";
import {
  addMessage,
  changeTicket,
  type MutationResult,
  type TicketField,
} from "@/lib/ticket-mutations";

// Server Action は公開エンドポイントと同じで、どんな引数でも呼ばれうる。
// 型を信用せず、ここで形を確かめてから lib 側（認可つき）へ渡す。

function toTicketId(value: unknown): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id >= 1 && id <= 2_147_483_647 ? id : null;
}

export async function postMessageAction(formData: FormData): Promise<MutationResult> {
  const ticketId = toTicketId(formData.get("ticketId"));
  if (ticketId === null) return { ok: false, error: "チケットが見つかりません。" };

  const kind = formData.get("kind") === "note" ? "NOTE" : "REPLY";
  const body = formData.get("body");
  if (typeof body !== "string") return { ok: false, error: "本文を入力してください。" };

  const result = await addMessage(ticketId, kind, body);
  if (result.ok) refresh();
  return result;
}

const FIELDS: TicketField[] = ["status", "priority", "assignee"];

export async function changeTicketAction(
  ticketId: number,
  field: string,
  value: string,
): Promise<MutationResult> {
  const id = toTicketId(ticketId);
  const target = FIELDS.find((f) => f === field);
  if (id === null || !target || typeof value !== "string") {
    return { ok: false, error: "変更内容が正しくありません。" };
  }

  const result = await changeTicket(id, target, value);
  if (result.ok) refresh();
  return result;
}
