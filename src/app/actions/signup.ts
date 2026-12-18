"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { clientIp } from "@/lib/request-ip";
import { setSession } from "@/lib/session";
import { signUp } from "@/lib/signup";
import { isSignupAllowed } from "@/lib/signup-config";

export type SignupState = {
  error?: string;
  /** エラー時にフォームへ戻す入力（パスワードは返さない） */
  values?: { name: string; email: string };
};

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");
// 長すぎる入力は、検証やハッシュに回す前に捨てる（lib 側の規則はもっと短い）
const MAX_INPUT = 256;

/** 利用者の自己登録。役割は受け取らない（lib が REQUESTER に固定する） */
export async function signupAction(_prev: SignupState, formData: FormData): Promise<SignupState> {
  const values = { name: text(formData.get("name")).slice(0, MAX_INPUT), email: text(formData.get("email")).slice(0, MAX_INPUT) };
  if (!isSignupAllowed()) return { error: "現在、新規登録は受け付けていません。", values };

  // ログイン中の人が登録すると、setSession が今のセッションを置き換えてしまう（スタッフが締め出される）
  if (await getCurrentUser()) return { error: "すでにログインしています。登録するには、先にログアウトしてください。", values };

  const password = text(formData.get("password"));
  const confirm = text(formData.get("confirm"));
  if (password.length > MAX_INPUT || confirm.length > MAX_INPUT) return { error: "入力が正しくありません。", values };
  if (password !== confirm) return { error: "確認用のパスワードが一致しません。", values };

  const result = await signUp({ ...values, password }, { ip: await clientIp() });
  if (!result.ok) return { error: result.error, values };
  await setSession(result.userId);
  redirect("/portal");
}
