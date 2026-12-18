import type {
  Prisma,
  Priority,
  Role,
  TicketEventType,
  TicketStatus,
} from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

let sequence = 0;

/** テスト用のユーザーを作る。メールアドレスは呼ぶたびに重ならないよう連番にする */
export function createUser(overrides: { name?: string; email?: string; role?: Role; disabled?: boolean } = {}) {
  sequence += 1;
  return prisma.user.create({
    data: {
      name: overrides.name ?? `テストユーザー${sequence}`,
      email: overrides.email ?? `user${sequence}@example.com`,
      role: overrides.role ?? "REQUESTER",
      disabledAt: overrides.disabled ? new Date() : null,
    },
  });
}

type TicketOverrides = {
  subject?: string;
  status?: TicketStatus;
  priority?: Priority;
  dueAt?: Date | null;
  assigneeId?: number | null;
};

/** テスト用のチケットを作る。requesterId は必須（依頼者を決めないとテストにならないため） */
export function createTicket(requesterId: number, overrides: TicketOverrides = {}) {
  return prisma.ticket.create({
    data: {
      subject: overrides.subject ?? "テスト用の問い合わせ",
      description: "テスト用の本文",
      requesterId,
      status: overrides.status,
      priority: overrides.priority,
      dueAt: overrides.dueAt,
      assigneeId: overrides.assigneeId,
    },
  });
}

/** チケットにイベント（返信・内部メモ・変更履歴）を足す */
export function createEvent(
  ticketId: number,
  type: TicketEventType,
  fields: { authorId?: number; body?: string; meta?: Prisma.InputJsonValue } = {},
) {
  return prisma.ticketEvent.create({ data: { ticketId, type, ...fields } });
}
