import type { Prisma } from "@/generated/prisma/client";

/**
 * 「有効なスタッフ」の条件（管理者・担当者で、停止していない人）。
 * 担当者の候補・担当者にできる人・通知の宛先は、必ずこの条件で絞る。
 * 条件を各所に書き散らすと、停止者を外し忘れる穴になるので、ここ1か所に集めている。
 */
export const ACTIVE_STAFF_WHERE = {
  role: { in: ["ADMIN", "AGENT"] },
  disabledAt: null,
} satisfies Prisma.UserWhereInput;

/** 渡された id が「有効なスタッフ」ならその id、停止・降格・不在なら null。tx でも prisma でも渡せる */
export async function activeStaffId(
  client: { user: Pick<Prisma.TransactionClient["user"], "findFirst"> },
  id: number | null,
): Promise<number | null> {
  if (id === null) return null;
  const staff = await client.user.findFirst({ where: { id, ...ACTIVE_STAFF_WHERE }, select: { id: true } });
  return staff?.id ?? null;
}
