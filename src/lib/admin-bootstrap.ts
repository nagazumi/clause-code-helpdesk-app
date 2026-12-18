// 最初の管理者を作る（npm run admin:create）。server-only を付けない：スクリプトから呼ぶため。
// DB クライアントは引数で受ける（スクリプトは自前のクライアントを持ち、テストは lib/prisma を渡す）。
import { parseArgs } from "node:util";
import type { PrismaClient } from "@/generated/prisma/client";
import { issueAuthToken, setupUrl } from "@/lib/auth-tokens";
import { normalizeEmail } from "@/lib/email";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME = 100;
const MAX_EMAIL = 254;

export function parseAdminArgs(argv: string[]): { email: string; name: string } {
  const { values } = parseArgs({ args: argv, options: { email: { type: "string" }, name: { type: "string" } }, strict: true });
  if (!values.email || !values.name) throw new Error("使い方: npm run admin:create -- --email <メール> --name <名前>");
  return { email: values.email, name: values.name };
}

/** 手元の DB 以外に作るとき、APP_ORIGIN が無いと localhost のリンクが出てしまうので止める */
export function assertOriginConfigured(env: Record<string, string | undefined>): void {
  if (env.APP_ORIGIN?.trim()) return;
  let host = "";
  try {
    host = new URL(env.DATABASE_URL ?? "").hostname;
  } catch {
    // 読めない URL は「手元ではない」として扱う
  }
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
    throw new Error("APP_ORIGIN を設定してください（例: APP_ORIGIN=https://help.example.com）。未設定だと localhost のリンクが出てしまいます。");
  }
}

export type BootstrapResult = { ok: true; link: string } | { ok: false; error: string };

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";

/**
 * パスワード未設定の ADMIN を作り、招待リンクを返す。
 * 有効な ADMIN のメールがすでにあるときは、その人のリセットリンクを返す（唯一の管理者がパスワードを失っても戻れる）。
 * それ以外の既存のメールは拒否する。
 */
export async function createFirstAdmin(db: PrismaClient, input: { email: string; name: string }): Promise<BootstrapResult> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  if (!name || name.length > MAX_NAME) return { ok: false, error: `名前は1〜${MAX_NAME}文字にしてください。` };
  if (!email || email.length > MAX_EMAIL || !EMAIL_PATTERN.test(email)) return { ok: false, error: "メールアドレスの形式が正しくありません。" };
  const duplicate = { ok: false, error: "このメールアドレスはすでに登録されています。" } as const;
  const existing = await db.user.findUnique({ where: { email }, select: { id: true, role: true, disabledAt: true } });
  if (existing) {
    if (existing.role !== "ADMIN" || existing.disabledAt !== null) return duplicate;
    return { ok: true, link: setupUrl(await issueAuthToken(db, existing.id, "RESET")) };
  }

  try {
    const link = await db.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { name, email, role: "ADMIN" } });
      return setupUrl(await issueAuthToken(tx, user.id, "INVITE"));
    });
    return { ok: true, link };
  } catch (error) {
    if (isUniqueViolation(error)) return duplicate; // 同時に同じメールで作られた
    throw error;
  }
}
