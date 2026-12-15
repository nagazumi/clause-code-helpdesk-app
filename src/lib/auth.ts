import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUserId } from "@/lib/session";

export type CurrentUser = { id: number; name: string; role: Role };

/** スタッフ（管理者・担当者）か。利用者（REQUESTER）はスタッフ画面に入れない */
export function isStaff(role: Role): boolean {
  return role === "ADMIN" || role === "AGENT";
}

/**
 * ログイン中のユーザー。未ログインなら null。
 * cookie を読むため、呼ぶコンポーネントは <Suspense> の内側に置くこと。
 * 同じリクエスト内では cache() で DB 問い合わせを1回にまとめる。
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const userId = await getSessionUserId();
  if (userId === null) return null;
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, role: true },
  });
});

/** 未ログインなら /login へ。ログイン済みのユーザーを返す */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** スタッフでなければ弾く。画面の表示制御とは別に、データ取得・更新の直前でも必ず呼ぶ */
export async function requireStaff(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!isStaff(user.role)) redirect("/portal");
  return user;
}
