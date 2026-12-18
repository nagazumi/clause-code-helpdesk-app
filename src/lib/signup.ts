import "server-only";
import { hashPassword, validatePassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit } from "@/lib/rate-limit";
import { isSignupAllowed } from "@/lib/signup-config";
import { throttleKey } from "@/lib/throttle";
import { validateProfile } from "@/lib/users";

// 利用者の自己登録（ADR-0009）。メール確認が無いので、他人のメールで先に登録できる点は HANDOVER の未決事項。
// 役割は常に REQUESTER（入力から受け取らない）。

export const SIGNUP_IP_LIMIT = 5;
export const SIGNUP_GLOBAL_LIMIT = 100;
const WINDOW_MS = 60 * 60 * 1000;

/**
 * すでにあるメールのときの文言。存在を明示はしないが、成功なら /portal に移るので、応答からメールの有無は分かる
 * （列挙は可能。メール確認を入れるまで受け入れる。ADR-0009）。重複のときも scrypt を計算するのは、応答時間の差を小さくするため
 */
export const SIGNUP_DUPLICATE_ERROR = "登録できませんでした。入力を確認するか、すでに登録済みの場合はログインしてください。";
const CLOSED_ERROR = "現在、新規登録は受け付けていません。";
const BUSY_ERROR = "登録の受付が混み合っています。しばらくしてからやり直してください。";

export type SignupResult = { ok: true; userId: number } | { ok: false; error: string };
export type SignupContext = {
  /** 信頼するプロキシの背後にいるときだけ、呼び出し側が渡す。無ければ IP では制限しない（全体の上限だけが効く） */
  ip?: string | null;
  now?: Date;
};

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

export async function signUp(input: { name: string; email: string; password: string }, context: SignupContext): Promise<SignupResult> {
  if (!isSignupAllowed()) return { ok: false, error: CLOSED_ERROR };

  const profile = validateProfile(input.name, input.email);
  if (typeof profile === "string") return { ok: false, error: profile };
  const problem = validatePassword(input.password);
  if (problem) return { ok: false, error: problem };

  // 入力が正しいときだけ枠を使う。IP の枠が尽きていたら、全体の枠は使わない（1つの IP が全体を埋められないように）
  const now = context.now ?? new Date();
  if (context.ip) {
    const byIp = await consumeRateLimit(throttleKey("signup-ip", context.ip), { limit: SIGNUP_IP_LIMIT, windowMs: WINDOW_MS, now });
    if (!byIp.allowed) return { ok: false, error: BUSY_ERROR };
  }
  const global = await consumeRateLimit(throttleKey("signup-global", "all"), { limit: SIGNUP_GLOBAL_LIMIT, windowMs: WINDOW_MS, now });
  if (!global.allowed) return { ok: false, error: BUSY_ERROR };

  // 重複のときも同じ計算をしてから返す（応答時間で、メールの有無を分からせない）
  const passwordHash = await hashPassword(input.password);
  if ((await prisma.user.count({ where: { email: profile.email } })) > 0) return { ok: false, error: SIGNUP_DUPLICATE_ERROR };
  try {
    const user = await prisma.user.create({
      data: { name: profile.name, email: profile.email, role: "REQUESTER", passwordHash },
      select: { id: true },
    });
    return { ok: true, userId: user.id };
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: SIGNUP_DUPLICATE_ERROR };
    throw error;
  }
}
