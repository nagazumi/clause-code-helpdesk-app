import "server-only";
import type { AuthTokenPurpose, Prisma, Role } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/auth";
import { appOrigin } from "@/lib/app-origin";
import { issueAuthToken, setupUrl } from "@/lib/auth-tokens";
import { normalizeEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { escapeLike } from "@/lib/search";
import { ACTIVE_STAFF_WHERE, activeStaffId } from "@/lib/staff";

// ユーザー管理（管理者だけ）。どの公開関数も先頭で requireAdmin() を呼ぶ。
// 変更系は、管理操作を1本に直列化する advisory lock の中で行い、ロックを取った後に
// 実行者がまだ有効な ADMIN かを読み直す（ADR-0005）。

/** 管理操作の advisory lock のキー。changeTicket の担当変更も同じキーの共有ロックを取る */
export const USER_ADMIN_LOCK = 7_104_001;

export const MAX_NAME = 100;
const MAX_EMAIL = 254;
const LIST_LIMIT = 100;
const ROLES: readonly Role[] = ["ADMIN", "AGENT", "REQUESTER"];
const PURPOSES: readonly AuthTokenPurpose[] = ["INVITE", "RESET"];
const ORIGIN_ERROR = "APP_ORIGIN が設定されていないため、リンクを発行できません。";

/** リンクの先頭が組み立てられるか。本番で APP_ORIGIN が無いとき、発行の途中で落ちないよう先に確かめる */
function originProblem(): string | null {
  try {
    appOrigin();
    return null;
  } catch {
    return ORIGIN_ERROR;
  }
}

/** link は、招待・リセットのリンクを発行したときだけ付く（発行直後に1回だけ表示する） */
export type UserResult = { ok: true; link?: string } | { ok: false; error: string };
const fail = (error: string): UserResult => ({ ok: false, error });

/** 付け替え先。undefined = 指定なし、null = 未割り当て、number = そのスタッフ */
export type ReassignTo = number | null | undefined;

export type UserFilter = { q?: string; role?: Role; status?: "active" | "disabled" };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 名前とメールの検証。通れば正規化した値、通らなければ画面に出す文言（自己登録 lib/signup.ts と共用） */
export function validateProfile(name: string, rawEmail: string): { name: string; email: string } | string {
  const trimmed = name.trim();
  const email = normalizeEmail(rawEmail);
  if (!trimmed) return "名前を入力してください。";
  if (trimmed.length > MAX_NAME) return `名前は${MAX_NAME}文字以内にしてください。`;
  if (!email || email.length > MAX_EMAIL || !EMAIL_PATTERN.test(email)) {
    return "メールアドレスの形式が正しくありません。";
  }
  return { name: trimmed, email };
}

/** 付け替え先の候補（有効なスタッフ全員。一覧の件数上限とは別に取る） */
export async function listAssignableStaff() {
  await requireAdmin();
  return prisma.user.findMany({ where: ACTIVE_STAFF_WHERE, orderBy: { id: "asc" }, select: { id: true, name: true } });
}

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
const DUPLICATE = "このメールアドレスはすでに登録されています。";

export async function listUsers(filter: UserFilter) {
  await requireAdmin();
  const q = filter.q?.trim();
  return prisma.user.findMany({
    where: {
      ...(q
        ? {
            OR: [
              { name: { contains: escapeLike(q), mode: "insensitive" } },
              { email: { contains: escapeLike(q), mode: "insensitive" } },
            ],
          }
        : {}),
      ...(filter.role ? { role: filter.role } : {}),
      ...(filter.status === "disabled" ? { disabledAt: { not: null } } : {}),
      ...(filter.status === "active" ? { disabledAt: null } : {}),
    },
    orderBy: { id: "asc" },
    take: LIST_LIMIT,
    select: { id: true, name: true, email: true, role: true, disabledAt: true },
  });
}

export async function createUser(input: { name: string; email: string; role: Role }): Promise<UserResult> {
  const admin = await requireAdmin();
  const profile = validateProfile(input.name, input.email);
  if (typeof profile === "string") return fail(profile);
  if (!ROLES.includes(input.role)) return fail("役割が正しくありません。");
  // 権限の読み直しのため、他の管理操作と同じロックの中で書く
  return withAdminLock(admin.id, async (tx) => {
    if ((await tx.user.count({ where: { email: profile.email } })) > 0) return fail(DUPLICATE);
    try {
      await tx.user.create({ data: { ...profile, role: input.role } });
    } catch (error) {
      if (isUniqueViolation(error)) return fail(DUPLICATE);
      throw error;
    }
    return { ok: true };
  });
}

export async function updateUser(id: number, input: { name: string; email: string }): Promise<UserResult> {
  const admin = await requireAdmin();
  const profile = validateProfile(input.name, input.email);
  if (typeof profile === "string") return fail(profile);
  return withAdminLock(admin.id, async (tx) => {
    if ((await tx.user.count({ where: { email: profile.email, id: { not: id } } })) > 0) return fail(DUPLICATE);
    const updated = await tx.user.updateMany({ where: { id }, data: profile });
    return updated.count === 0 ? fail("ユーザーが見つかりません。") : { ok: true };
  });
}

export async function changeUserRole(id: number, role: Role, reassignTo?: ReassignTo): Promise<UserResult> {
  const admin = await requireAdmin();
  return changeUserRoleAs(admin.id, id, role, reassignTo);
}

export async function setUserDisabled(id: number, disabled: boolean, reassignTo?: ReassignTo): Promise<UserResult> {
  const admin = await requireAdmin();
  return setUserDisabledAs(admin.id, id, disabled, reassignTo);
}

/**
 * 認可（requireAdmin）を済ませた後の本体。actorId の権限はロック取得後に読み直す。
 * 公開しているのは、同時実行のテストで実行者を指定するため。Server Action からは呼ばない。
 */
export function changeUserRoleAs(actorId: number, id: number, role: Role, reassignTo?: ReassignTo): Promise<UserResult> {
  return withAdminLock(actorId, async (tx) => {
    if (!ROLES.includes(role)) return fail("役割が正しくありません。");
    if (id === actorId) return fail("自分自身の役割は変更できません。");
    const target = await tx.user.findUnique({ where: { id } });
    if (!target) return fail("ユーザーが見つかりません。");
    if (target.role === role) return { ok: true };
    const promoting = target.role === "REQUESTER";
    if (promoting) {
      if (target.disabledAt !== null) return fail("停止中のユーザーは昇格できません。先に再開してください。");
      const problem = originProblem();
      if (problem) return fail(problem);
    }

    if (target.role === "ADMIN" && target.disabledAt === null && role !== "ADMIN") {
      const others = await countActiveAdmins(tx, target.id);
      if (others === 0) return fail("最後の管理者は降格できません。");
    }
    if (role === "REQUESTER") {
      const reassigned = await reassignOpenTickets(tx, actorId, target, reassignTo);
      if (reassigned) return reassigned;
      await purgeStaffNotifications(tx, target.id);
    }
    // 役割が変わったら、発行済みのリンクは使えなくする
    await tx.authToken.deleteMany({ where: { userId: id } });
    if (!promoting) {
      await tx.user.update({ where: { id }, data: { role } });
      return { ok: true };
    }
    // 利用者→スタッフ：以前のパスワードとセッションで、新しい権限を使わせない（乗っ取り対策、ADR-0007）。
    // 招待リンクでパスワードを設定し直すまで、ログインできない
    await tx.user.update({ where: { id }, data: { role, passwordHash: null } });
    await tx.session.deleteMany({ where: { userId: id } });
    return { ok: true, link: setupUrl(await issueAuthToken(tx, id, "INVITE")) };
  });
}

/** 招待・リセットのリンクを発行する（管理者だけ）。古い未使用のリンクは使えなくなる */
export async function issueAuthLink(id: number, purpose: AuthTokenPurpose): Promise<UserResult> {
  const admin = await requireAdmin();
  if (!PURPOSES.includes(purpose)) return fail("リンクの種類が正しくありません。");
  const problem = originProblem();
  if (problem) return fail(problem);
  return withAdminLock(admin.id, async (tx) => {
    const target = await tx.user.findFirst({ where: { id, disabledAt: null }, select: { id: true } });
    if (!target) return fail("ユーザーが見つからないか、停止中です。");
    return { ok: true, link: setupUrl(await issueAuthToken(tx, id, purpose)) };
  });
}

export function setUserDisabledAs(actorId: number, id: number, disabled: boolean, reassignTo?: ReassignTo): Promise<UserResult> {
  return withAdminLock(actorId, async (tx) => {
    if (id === actorId) return fail("自分自身は停止できません。");
    const target = await tx.user.findUnique({ where: { id } });
    if (!target) return fail("ユーザーが見つかりません。");
    if (!disabled) {
      await tx.user.update({ where: { id }, data: { disabledAt: null } });
      return { ok: true };
    }
    if (target.disabledAt !== null) return { ok: true };
    if (target.role === "ADMIN" && (await countActiveAdmins(tx, target.id)) === 0) {
      return fail("最後の管理者は停止できません。");
    }
    if (target.role !== "REQUESTER") {
      const reassigned = await reassignOpenTickets(tx, actorId, target, reassignTo);
      if (reassigned) return reassigned;
      await purgeStaffNotifications(tx, target.id);
    }
    await tx.user.update({ where: { id }, data: { disabledAt: new Date() } });
    // 停止したら、ログイン中のセッションも全て消す（次のリクエストから入れない）
    await tx.session.deleteMany({ where: { userId: id } });
    await tx.authToken.deleteMany({ where: { userId: id } });
    return { ok: true };
  });
}

type Tx = Prisma.TransactionClient;

/** 管理操作を1本に直列化する。ロックを取った後に、実行者がまだ有効な ADMIN かを確かめる */
function withAdminLock(actorId: number, fn: (tx: Tx) => Promise<UserResult>): Promise<UserResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${USER_ADMIN_LOCK})`;
    const actor = await tx.user.findFirst({ where: { id: actorId, role: "ADMIN", disabledAt: null }, select: { id: true } });
    if (!actor) return fail("この操作を行う権限がありません。");
    return fn(tx);
  }, { timeout: 30_000 });
}

const countActiveAdmins = (tx: Tx, excludeId: number) =>
  tx.user.count({ where: { role: "ADMIN", disabledAt: null, id: { not: excludeId } } });

/**
 * 未解決（RESOLVED 以外）の担当チケットを付け替える。担当があるのに付け替え先の指定が無いとエラーを返す。
 * 付け替え先は、本人以外の有効なスタッフか null（未割り当て）。
 */
async function reassignOpenTickets(
  tx: Tx,
  actorId: number,
  target: { id: number; name: string },
  to: ReassignTo,
): Promise<UserResult | null> {
  const tickets = await tx.ticket.findMany({
    where: { assigneeId: target.id, status: { not: "RESOLVED" } },
    select: { id: true },
  });
  if (tickets.length === 0) return null;
  if (to === undefined) return fail(`未解決の担当チケットが${tickets.length}件あります。付け替え先を選んでください。`);

  let next: { id: number; name: string } | null = null;
  if (to !== null) {
    if (to === target.id || (await activeStaffId(tx, to)) === null) return fail("付け替え先が正しくありません。");
    next = await tx.user.findUniqueOrThrow({ where: { id: to }, select: { id: true, name: true } });
  }
  const ids = tickets.map((t) => t.id);
  await tx.ticket.updateMany({ where: { id: { in: ids } }, data: { assigneeId: next?.id ?? null } });
  await tx.ticketEvent.createMany({
    data: ids.map((ticketId) => ({
      ticketId,
      type: "ASSIGNEE_CHANGE" as const,
      authorId: actorId,
      meta: { from: target.name, to: next?.name ?? null },
    })),
  });
  if (next && next.id !== actorId) {
    await tx.notification.createMany({
      data: ids.map((ticketId) => ({ userId: next.id, ticketId, message: `#${ticketId} があなたに割り当てられました` })),
    });
  }
  return null;
}

/** スタッフ向けの通知を消す。自分が依頼者のチケットの通知は、利用者としての通知なので残す */
async function purgeStaffNotifications(tx: Tx, userId: number) {
  await tx.notification.deleteMany({
    where: { userId, OR: [{ ticketId: null }, { ticket: { requesterId: { not: userId } } }] },
  });
}
