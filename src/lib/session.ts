import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// POC 用の簡易セッション。パスワードは無いが、cookie は HMAC で署名して
// DevTools から userId を書き換えて別人になりすませないようにしている。
const COOKIE_NAME = "helpdesk_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function secret(): string {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error("SESSION_SECRET が未設定、または 32 文字未満です（.env.local を確認）");
  }
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

/** cookie の値 "<userId>.<署名>" を検証し、正しければ userId を返す */
function verify(value: string): number | null {
  const [payload, signature] = value.split(".");
  if (!payload || !signature || !/^\d+$/.test(payload)) return null;
  const expected = Buffer.from(sign(payload), "hex");
  const actual = Buffer.from(signature, "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }
  return Number(payload);
}

export async function getSessionUserId(): Promise<number | null> {
  const value = (await cookies()).get(COOKIE_NAME)?.value;
  return value ? verify(value) : null;
}

export async function setSession(userId: number): Promise<void> {
  const payload = String(userId);
  (await cookies()).set(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(COOKIE_NAME);
}
