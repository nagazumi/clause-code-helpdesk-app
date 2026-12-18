import "server-only";
import type { AuthTokenPurpose, Role } from "@/generated/prisma/client";
import { requireUser } from "@/lib/auth";
import { authenticate } from "@/lib/login";
import { hashPassword, validatePassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { hashToken, TOKEN_PATTERN } from "@/lib/token";

/** 無効・期限切れ・使用済み・停止中のどれでも、同じ文言を返す */
export const INVALID_LINK_ERROR = "このリンクは無効か、期限が切れています。管理者に新しいリンクを頼んでください。";

export type SetupResult = { ok: true; userId: number; role: Role } | { ok: false; error: string };
export type ChangeResult = { ok: true } | { ok: false; error: string };

/**
 * リンクが使えるかを調べる。**読むだけで、何も書き換えない**
 * （チャットのリンクプレビューや、メールの先読みで、リンクが使えなくならないようにする）。
 */
export async function findSetupToken(token: string): Promise<{ name: string; purpose: AuthTokenPurpose } | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const row = await prisma.authToken.findFirst({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: new Date() }, user: { disabledAt: null } },
    select: { purpose: true, user: { select: { name: true } } },
  });
  return row ? { name: row.user.name, purpose: row.purpose } : null;
}

/**
 * パスワードを設定する。リンクの消費は、条件付きの updateMany の件数で決める
 * （同時に何回送られても、成功は1回だけ）。成功したら、そのユーザーの全セッションと他のリンクを消す。
 */
export async function completePasswordSetup(token: string, password: string, now: Date = new Date()): Promise<SetupResult> {
  const invalid = { ok: false, error: INVALID_LINK_ERROR } as const;
  if (!TOKEN_PATTERN.test(token)) return invalid;
  const problem = validatePassword(password);
  if (problem) return { ok: false, error: problem };

  const passwordHash = await hashPassword(password); // 遅いので、トランザクションの外で行う
  const tokenHash = hashToken(token);
  return prisma.$transaction(async (tx): Promise<SetupResult> => {
    const consumed = await tx.authToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now }, user: { disabledAt: null } },
      data: { usedAt: now },
    });
    if (consumed.count !== 1) return invalid;
    const row = await tx.authToken.findUniqueOrThrow({
      where: { tokenHash },
      select: { userId: true, user: { select: { role: true } } },
    });
    await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: row.userId } });
    await tx.authToken.deleteMany({ where: { userId: row.userId, usedAt: null } });
    return { ok: true, userId: row.userId, role: row.user.role };
  });
}

/**
 * ログイン中の本人が、現在のパスワードを添えて変更する。
 * 現在のパスワードの照合は authenticate()（失敗の回数の制限・応答時間の均一化）を使う。
 * 成功したら全セッションを消す（呼び出し側が、自分のセッションだけ作り直す）。
 */
export async function changeOwnPassword(current: string, next: string): Promise<ChangeResult> {
  const me = await requireUser();
  const problem = validatePassword(next);
  if (problem) return { ok: false, error: problem };
  const user = await prisma.user.findUnique({ where: { id: me.id }, select: { email: true } });
  if (!user) return { ok: false, error: "ユーザーが見つかりません。" };
  const checked = await authenticate(user.email, current, {});
  if (!checked.ok || checked.userId !== me.id) return { ok: false, error: "現在のパスワードが違います。" };

  const passwordHash = await hashPassword(next);
  await prisma.$transaction([
    prisma.user.update({ where: { id: me.id }, data: { passwordHash } }),
    prisma.session.deleteMany({ where: { userId: me.id } }),
    prisma.authToken.deleteMany({ where: { userId: me.id } }),
  ]);
  return { ok: true };
}
