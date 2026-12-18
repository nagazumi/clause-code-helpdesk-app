"use server";

import { redirect } from "next/navigation";
import { isStaff } from "@/lib/auth";
import { authenticate, GENERIC_LOGIN_ERROR } from "@/lib/login";
import { clientIp } from "@/lib/request-ip";
import { clearSession, setSession } from "@/lib/session";

export type LoginState = { error?: string; email?: string };

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

// 入力の長さの上限（認証に回す前に捨てる。HMAC や正規化を、でたらめに長い値で重くさせない）
const MAX_EMAIL = 254;
const MAX_PASSWORD = 256;

/** メール＋パスワードでログインする。失敗の理由は区別せず、同じ文言を返す */
export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = text(formData.get("email"));
  const password = text(formData.get("password"));
  if (email.length > MAX_EMAIL || password.length > MAX_PASSWORD) {
    return { error: GENERIC_LOGIN_ERROR, email: email.slice(0, MAX_EMAIL) };
  }
  const result = await authenticate(email, password, { ip: await clientIp() });
  // パスワードは返さない。メールだけを入力欄に戻す
  if (!result.ok) return { error: result.error, email };

  await setSession(result.userId);
  redirect(isStaff(result.role) ? "/admin" : "/portal");
}

export async function logoutAction() {
  await clearSession();
  redirect("/login");
}
