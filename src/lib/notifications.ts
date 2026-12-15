import "server-only";
import { prisma } from "@/lib/prisma";

// 通知は「自分宛」だけを扱う。userId は必ず呼び出し側がログイン中のユーザーから渡す
// （画面から受け取った値をそのまま使わない）。

export async function listNotifications(userId: number) {
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, message: true, ticketId: true, readAt: true, createdAt: true },
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, unread };
}

/** id が自分宛のものだけ既読にする（他人の通知 id を指定されても何も起きない） */
export async function markRead(userId: number, id: number) {
  await prisma.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: new Date() },
  });
}

export async function markAllRead(userId: number) {
  await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
}
