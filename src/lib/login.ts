import "server-only";
import { createHmac } from "node:crypto";
import type { Role } from "@/generated/prisma/client";
import { normalizeEmail } from "@/lib/email";
import { hashPassword, needsRehash, validatePassword, verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";

/** どの失敗理由でも、この同じ文言を返す（アカウントの有無・停止・制限中を区別させない） */
export const GENERIC_LOGIN_ERROR = "メールアドレスかパスワードが違います";

export type LoginResult = { ok: true; userId: number; role: Role } | { ok: false; error: string };
export type LoginContext = {
  /** 信頼するプロキシの背後にいるときだけ、呼び出し側が渡す。無ければ IP では制限しない */
  ip?: string | null;
  /** テストで時刻を固定するための注入口 */
  now?: Date;
};

// 段階的な待ち時間：しきい値回の失敗から 30 秒、以後 2 倍ずつ、15 分で頭打ち。
// アカウントのロックではなく待ち時間なので、本人は時間が経てば入れる。
const EMAIL_THRESHOLD = 5;
const IP_THRESHOLD = 20; // 同じ IP を共有する人（会社など）を巻き込みにくいよう、メールより緩くする
const BASE_DELAY_SECONDS = 30;
const MAX_DELAY_SECONDS = 15 * 60;
const WINDOW_MS = 60 * 60 * 1000;
const TIMING_PASSWORD = "timing-equalizer-not-a-real-password";

function pepper(): string {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error("SESSION_SECRET が未設定、または 32 文字未満です（.env.local を確認）");
  }
  return value;
}

/** 生のメール・IP を DB に残さない。素のハッシュだと辞書で逆引きされるので HMAC にする */
const keyOf = (kind: "email" | "ip", value: string) =>
  createHmac("sha256", pepper()).update(`${kind}:${value}`).digest("hex");

let dummyHash: Promise<string> | undefined;
/** 存在しない・使えないアカウントのときに照合する相手。毎回同じ計算量を使わせる */
const getDummyHash = () => {
  dummyHash ??= hashPassword(`dummy-${Math.random()}-${Date.now()}`).catch((error) => {
    dummyHash = undefined; // 失敗を覚え込まない（次のログインで作り直す）
    throw error;
  });
  return dummyHash;
};

const delaySeconds = (failures: number, threshold: number) =>
  failures < threshold ? 0 : Math.min(BASE_DELAY_SECONDS * 2 ** (failures - threshold), MAX_DELAY_SECONDS);

async function recordFailure(key: string, threshold: number, now: Date) {
  // 1時間以上前の失敗は数え直す（待ち時間の最中のものは消さない）。他のキーの古い記録もここで掃除する
  // （でたらめなメールを送り続けて、記録を増やし続けられないようにする）
  await prisma.loginThrottle.deleteMany({
    where: {
      updatedAt: { lt: new Date(now.getTime() - WINDOW_MS) },
      OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
    },
  });
  // 加算は DB 側で行う（同時の失敗を取りこぼさない）
  const row = await prisma.loginThrottle.upsert({
    where: { key },
    create: { key, failures: 1, updatedAt: now },
    update: { failures: { increment: 1 }, updatedAt: now },
  });
  const delay = delaySeconds(row.failures, threshold);
  if (delay > 0) {
    await prisma.loginThrottle.update({ where: { key }, data: { lockedUntil: new Date(now.getTime() + delay * 1000) } });
  }
}

async function isLocked(throttles: { key: string }[], now: Date): Promise<boolean> {
  const count = await prisma.loginThrottle.count({
    where: { key: { in: throttles.map((t) => t.key) }, lockedUntil: { gt: now } },
  });
  return count > 0;
}

export async function authenticate(rawEmail: string, password: string, context: LoginContext): Promise<LoginResult> {
  const now = context.now ?? new Date();
  const email = normalizeEmail(rawEmail);
  const emailKey = keyOf("email", email);
  const ipKey = context.ip ? keyOf("ip", context.ip) : null;
  const throttles = [
    { key: emailKey, threshold: EMAIL_THRESHOLD },
    ...(ipKey ? [{ key: ipKey, threshold: IP_THRESHOLD }] : []),
  ];

  const locked = await isLocked(throttles, now);

  const user = locked
    ? null
    : await prisma.user.findFirst({
        where: { email, disabledAt: null, passwordHash: { not: null } },
        select: { id: true, role: true, passwordHash: true },
      });

  // どの場合も、パスワードの照合（scrypt）を必ず1回行う。早く返すと、アカウントの有無が応答時間で分かってしまう
  const usable = user?.passwordHash != null && validatePassword(password.normalize("NFKC")) === null;
  const matched = await verifyPassword(
    usable ? password : TIMING_PASSWORD,
    usable ? user.passwordHash! : await getDummyHash(),
  );

  // 照合している間に、並行するリクエストの失敗で制限がかかっていたら、成功にしない
  // （並列に大量の推測を送っても、制限が効くようにする）
  const lockedNow = usable && matched && (await isLocked(throttles, now));

  if (usable && matched && !lockedNow) {
    await prisma.loginThrottle.deleteMany({ where: { key: emailKey } });
    if (needsRehash(user.passwordHash!)) {
      await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
    }
    return { ok: true, userId: user.id, role: user.role };
  }

  // 待ち時間の最中の失敗は数え増やさない（他人が試し続けて、本人を締め出し続けられないようにする）
  if (!locked && !lockedNow) {
    for (const { key, threshold } of throttles) await recordFailure(key, threshold, now);
  }
  return { ok: false, error: GENERIC_LOGIN_ERROR };
}
