// 招待・リセットのトークンの発行。server-only を付けない：admin:create からも使うため。
import type { AuthTokenPurpose, Prisma } from "@/generated/prisma/client";
import { appOrigin } from "@/lib/app-origin";
import { hashToken, newToken } from "@/lib/token";

const HOUR = 60 * 60 * 1000;
/** 招待は 7 日、リセットは 24 時間 */
export const TOKEN_TTL_MS: Record<AuthTokenPurpose, number> = { INVITE: 7 * 24 * HOUR, RESET: 24 * HOUR };

type Db = Pick<Prisma.TransactionClient, "authToken">;

/**
 * そのユーザーのトークン（使用済みも含む）と、誰のものでも期限切れの行を消して、新しく1つ発行する。
 * 返すのは生のトークン（DB には SHA-256 だけ）。
 */
export async function issueAuthToken(
  db: Db,
  userId: number,
  purpose: AuthTokenPurpose,
  now: Date = new Date(),
): Promise<string> {
  await db.authToken.deleteMany({ where: { OR: [{ userId }, { expiresAt: { lt: now } }] } });
  const token = newToken();
  await db.authToken.create({
    data: { tokenHash: hashToken(token), userId, purpose, expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[purpose]) },
  });
  return token;
}

export const setupUrl = (token: string) => `${appOrigin()}/setup-password?token=${token}`;
