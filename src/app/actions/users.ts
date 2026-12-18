"use server";

import { refresh } from "next/cache";
import type { AuthTokenPurpose, Role } from "@/generated/prisma/client";
import { changeUserRole, createUser, issueAuthLink, setUserDisabled, updateUser, type ReassignTo } from "@/lib/users";

export type UserFormState = {
  ok?: boolean;
  error?: string;
  /** 入力内容。エラー時にフォームへ戻して、書いた内容を失わせない */
  values?: { name: string; email: string; role: string };
};
/** link は、招待・リセットのリンクを発行したとき（昇格を含む）だけ付く */
export type UserActionResult = { error?: string; link?: string };

const ROLES: readonly Role[] = ["ADMIN", "AGENT", "REQUESTER"];
const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");
const validId = (id: unknown): id is number => typeof id === "number" && Number.isInteger(id) && id >= 1;

/** フォームの付け替え先：'' = 指定なし、'none' = 未割り当て、数字 = そのスタッフ。それ以外は null（不正） */
function parseReassign(raw: unknown): { value: ReassignTo } | null {
  if (raw === "" || raw === undefined) return { value: undefined };
  if (raw === "none") return { value: null };
  if (typeof raw === "string" && /^\d+$/.test(raw) && Number(raw) >= 1) return { value: Number(raw) };
  return null;
}

export async function saveUserAction(_prev: UserFormState, formData: FormData): Promise<UserFormState> {
  const values = { name: text(formData.get("name")), email: text(formData.get("email")), role: text(formData.get("role")) };

  const rawId = text(formData.get("id"));
  const id = rawId === "" ? undefined : Number(rawId);
  if (id !== undefined && !validId(id)) return { error: "ユーザーが見つかりません。", values };

  let result;
  if (id === undefined) {
    const role = ROLES.find((r) => r === values.role);
    if (!role) return { error: "役割を選んでください。", values };
    result = await createUser({ name: values.name, email: values.email, role });
  } else {
    // 編集では役割を受け取らない（役割の変更は changeUserRoleAction だけ）
    result = await updateUser(id, { name: values.name, email: values.email });
  }
  if (!result.ok) return { error: result.error, values };
  refresh();
  return { ok: true, values: id === undefined ? undefined : values };
}

export async function changeUserRoleAction(id: number, role: string, reassign: string): Promise<UserActionResult> {
  const next = ROLES.find((r) => r === role);
  const to = parseReassign(reassign);
  if (!validId(id) || !next || !to) return { error: "入力が正しくありません。" };
  const result = await changeUserRole(id, next, to.value);
  if (!result.ok) return { error: result.error };
  // リンクを返すとき（昇格）は、ここで再描画しない。絞り込み中だと行が消えて、リンクが見えなくなる。
  // 画面側が、リンクを閉じるときに更新する
  if (!result.link) refresh();
  return { link: result.link };
}

const PURPOSES: readonly AuthTokenPurpose[] = ["INVITE", "RESET"];

export async function issueAuthLinkAction(id: number, purpose: string): Promise<UserActionResult> {
  const kind = PURPOSES.find((p) => p === purpose);
  if (!validId(id) || !kind) return { error: "入力が正しくありません。" };
  const result = await issueAuthLink(id, kind);
  if (!result.ok) return { error: result.error };
  return { link: result.link };
}

export async function setUserDisabledAction(id: number, disabled: boolean, reassign: string): Promise<UserActionResult> {
  const to = parseReassign(reassign);
  if (!validId(id) || typeof disabled !== "boolean" || !to) return { error: "入力が正しくありません。" };
  const result = await setUserDisabled(id, disabled, to.value);
  if (!result.ok) return { error: result.error };
  refresh();
  return {};
}
