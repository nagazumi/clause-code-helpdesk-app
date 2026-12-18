import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

// サーバー側セッション。cookie にはランダムなトークン（32 byte）だけを入れ、DB にはその SHA-256 だけを持つ
// （DB が漏れても cookie は作れない）。期限は DB の expires_at で判定し、行を消せば即座に無効になる。
// 本番の cookie 名は __Host- 付き（secure・path=/・Domain なしを、ブラウザが強制する）。
const COOKIE_NAME = process.env.NODE_ENV === "production" ? "__Host-helpdesk_session" : "helpdesk_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
// 43 文字の base64url（32 byte）以外は、DB を引く前に捨てる。古い形式（"<id>.<署名>"）や極端に長い値もここで落ちる
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function currentToken(): Promise<string | null> {
  const value = (await cookies()).get(COOKIE_NAME)?.value;
  return value && TOKEN_PATTERN.test(value) ? value : null;
}

/**
 * ログイン中の userId。無い・期限切れ・形式が違うときは null。
 * 描画中に呼ばれるので、cookie の書き換えや期限の延長はしない。
 */
export async function getSessionUserId(): Promise<number | null> {
  const token = await currentToken();
  if (!token) return null;
  const session = await prisma.session.findFirst({
    where: { tokenHash: hashToken(token), expiresAt: { gt: new Date() } },
    select: { userId: true },
  });
  return session?.userId ?? null;
}

export async function setSession(userId: number): Promise<void> {
  // 今の cookie のセッションは消して、新しいトークンを発行する（セッション固定対策）。期限切れの行もここで掃除する
  const previous = await currentToken();
  await prisma.session.deleteMany({
    where: { OR: [{ expiresAt: { lt: new Date() } }, ...(previous ? [{ tokenHash: hashToken(previous) }] : [])] },
  });

  const token = randomBytes(32).toString("base64url");
  await prisma.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + MAX_AGE_SECONDS * 1000) },
  });
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  const token = await currentToken();
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  (await cookies()).delete(COOKIE_NAME);
}
