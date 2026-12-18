"use server";

import { redirect } from "next/navigation";
import { isStaff, requireUser } from "@/lib/auth";
import { changeOwnPassword, completePasswordSetup } from "@/lib/password-setup";
import { setSession } from "@/lib/session";

export type PasswordFormState = { ok?: boolean; error?: string };

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");
// 長すぎる入力は、ハッシュに回す前に捨てる（lib 側の規則は 128 文字）
const MAX_INPUT = 256;
const MISMATCH = "確認用のパスワードが一致しません。";
const BAD_INPUT = "入力が正しくありません。";

/** 招待・リセットのリンクからパスワードを設定し、そのままログインする */
export async function setupPasswordAction(_prev: PasswordFormState, formData: FormData): Promise<PasswordFormState> {
  const token = text(formData.get("token"));
  const password = text(formData.get("password"));
  const confirm = text(formData.get("confirm"));
  if (!token || token.length > MAX_INPUT || password.length > MAX_INPUT || confirm.length > MAX_INPUT) return { error: BAD_INPUT };
  if (password !== confirm) return { error: MISMATCH };

  const result = await completePasswordSetup(token, password);
  if (!result.ok) return { error: result.error };
  // 全セッションは消えているので、この端末の新しいセッションだけを作る
  await setSession(result.userId);
  redirect(isStaff(result.role) ? "/admin" : "/portal");
}

/** ログイン中の本人が、現在のパスワードを添えて変更する。他の端末のセッションは全て切れる */
export async function changePasswordAction(_prev: PasswordFormState, formData: FormData): Promise<PasswordFormState> {
  const user = await requireUser();
  const current = text(formData.get("current"));
  const password = text(formData.get("password"));
  const confirm = text(formData.get("confirm"));
  if (current.length > MAX_INPUT || password.length > MAX_INPUT || confirm.length > MAX_INPUT) return { error: BAD_INPUT };
  if (password !== confirm) return { error: MISMATCH };

  const result = await changeOwnPassword(current, password);
  if (!result.ok) return { error: result.error };
  await setSession(user.id);
  return { ok: true };
}
