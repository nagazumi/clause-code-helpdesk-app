import "server-only";
import { prisma } from "@/lib/prisma";

// 窓つきの回数制限（登録・起票）。保存先はログイン失敗と同じ login_throttles で、
// failures を「窓の中の回数」、updated_at を「窓の開始」として読む（ADR-0009）。
// 1時間以上古い行は、ログイン失敗の記録時に掃除される。キーは呼び出し側が throttleKey() で作る（用途ごとに kind を分ける）。

const SWEEP_AFTER_MS = 60 * 60 * 1000;

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

/**
 * 1回分を数える。窓の中の回数が limit 以下なら許可。窓は最初の1回から windowMs。
 * 加算は DB 側で原子的に行う（同時に呼ばれても、許可は limit 件まで）。
 * 拒否された試行も数えるが、窓の開始は動かさない（攻撃で、窓を延ばして締め出し続けられない）。
 */
export async function consumeRateLimit(
  key: string,
  options: { limit: number; windowMs: number; now?: Date },
): Promise<RateLimitResult> {
  const now = options.now ?? new Date();
  const windowStart = new Date(now.getTime() - options.windowMs);
  // 窓を過ぎた古い行は、ここで掃除する（キーは IP などで増えるため）。ログインの待ち時間の最中の行は消さない。
  // 掃除の基準は 1 時間。これより長い窓を使うキーを足すときは、基準を見直すこと
  await prisma.loginThrottle.deleteMany({
    where: {
      updatedAt: { lt: new Date(now.getTime() - SWEEP_AFTER_MS) },
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    },
  });
  const rows = await prisma.$queryRaw<{ failures: number; updated_at: Date }[]>`
    INSERT INTO login_throttles ("key", failures, updated_at)
    VALUES (${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      failures = CASE WHEN login_throttles.updated_at <= ${windowStart} THEN 1 ELSE login_throttles.failures + 1 END,
      updated_at = CASE WHEN login_throttles.updated_at <= ${windowStart} THEN ${now} ELSE login_throttles.updated_at END
    RETURNING failures, updated_at`;
  const { failures, updated_at: start } = rows[0];
  const allowed = failures <= options.limit;
  const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((start.getTime() + options.windowMs - now.getTime()) / 1000));
  return { allowed, retryAfterSeconds };
}
