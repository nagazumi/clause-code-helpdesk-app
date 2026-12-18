import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { requireStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ACTIVE_STAFF_WHERE } from "@/lib/staff";
import { PRIORITIES, STATUSES, STATUS_LABEL } from "@/lib/ticket-labels";

// スタッフ画面からのチケット更新。どの関数も先頭で requireStaff() を呼ぶ
// （Server Action は画面を経由せず直接呼ばれうるため、ここで必ず認可する）。
// 変更履歴（ticket_events）と通知（notifications）は、チケットの更新と同じトランザクションで書く。

export type MutationResult = { ok: true } | { ok: false; error: string };

const MAX_BODY_LENGTH = 5000;
const fail = (error: string): MutationResult => ({ ok: false, error });

export async function addMessage(
  ticketId: number,
  kind: "REPLY" | "NOTE",
  rawBody: string,
): Promise<MutationResult> {
  const user = await requireStaff();

  const body = rawBody.trim();
  if (!body) return fail("本文を入力してください。");
  if (body.length > MAX_BODY_LENGTH) {
    return fail(`本文は${MAX_BODY_LENGTH}文字以内にしてください。`);
  }

  const ticket = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: { requesterId: true, assigneeId: true },
  });
  if (!ticket) return fail("チケットが見つかりません。");

  // 担当者が停止・降格していたら、内部メモを知らせない（その人は見られない）
  const notifyAssigneeId =
    kind === "NOTE" && ticket.assigneeId !== null && ticket.assigneeId !== user.id
      ? ((await prisma.user.findFirst({ where: { id: ticket.assigneeId, ...ACTIVE_STAFF_WHERE }, select: { id: true } }))?.id ?? null)
      : null;

  const operations: Prisma.PrismaPromise<unknown>[] = [
    prisma.ticketEvent.create({
      data: { ticketId, type: kind, body, authorId: user.id },
    }),
    prisma.ticket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } }),
  ];

  if (kind === "REPLY") {
    // 返信は利用者に届く。内部メモは担当者にだけ知らせ、利用者には絶対に通知しない
    operations.push(
      prisma.notification.create({
        data: {
          userId: ticket.requesterId,
          ticketId,
          message: `チケット #${ticketId} に担当者から返信がありました`,
        },
      }),
    );
  } else if (notifyAssigneeId !== null) {
    operations.push(
      prisma.notification.create({
        data: {
          userId: notifyAssigneeId,
          ticketId,
          message: `${user.name}さんが #${ticketId} に内部メモを追加しました`,
        },
      }),
    );
  }

  await prisma.$transaction(operations);
  return { ok: true };
}

export type TicketField = "status" | "priority" | "assignee";

/** value: status/priority は列挙値、assignee はユーザー ID または "none"（未割り当て） */
export async function changeTicket(
  ticketId: number,
  field: TicketField,
  value: string,
): Promise<MutationResult> {
  const actor = await requireStaff();

  return prisma.$transaction(async (tx): Promise<MutationResult> => {
    const ticket = await tx.ticket.findUnique({
      where: { id: ticketId },
      include: { assignee: { select: { name: true } } },
    });
    if (!ticket) return fail("チケットが見つかりません。");

    if (field === "status") {
      const next = STATUSES.find((s) => s === value);
      if (!next) return fail("ステータスが正しくありません。");
      if (next === ticket.status) return { ok: true };
      await tx.ticket.update({
        where: { id: ticketId },
        data: { status: next, resolvedAt: next === "RESOLVED" ? new Date() : null },
      });
      await tx.ticketEvent.create({
        data: {
          ticketId,
          type: "STATUS_CHANGE",
          authorId: actor.id,
          meta: { from: ticket.status, to: next },
        },
      });
      await tx.notification.create({
        data: {
          userId: ticket.requesterId,
          ticketId,
          message: `チケット #${ticketId} のステータスが「${STATUS_LABEL[next]}」になりました`,
        },
      });
      return { ok: true };
    }

    if (field === "priority") {
      const next = PRIORITIES.find((p) => p === value);
      if (!next) return fail("優先度が正しくありません。");
      if (next === ticket.priority) return { ok: true };
      await tx.ticket.update({ where: { id: ticketId }, data: { priority: next } });
      await tx.ticketEvent.create({
        data: {
          ticketId,
          type: "PRIORITY_CHANGE",
          authorId: actor.id,
          meta: { from: ticket.priority, to: next },
        },
      });
      return { ok: true };
    }

    // assignee: 担当にできるのは、停止していないスタッフ（管理者・担当者）だけ
    let nextId: number | null = null;
    let nextName: string | null = null;
    if (value !== "none") {
      const id = Number(value);
      const staff = Number.isInteger(id)
        ? await tx.user.findFirst({
            where: { id, ...ACTIVE_STAFF_WHERE },
            select: { id: true, name: true },
          })
        : null;
      if (!staff) return fail("担当者が正しくありません。");
      nextId = staff.id;
      nextName = staff.name;
    }
    if (nextId === ticket.assigneeId) return { ok: true };

    await tx.ticket.update({ where: { id: ticketId }, data: { assigneeId: nextId } });
    await tx.ticketEvent.create({
      data: {
        ticketId,
        type: "ASSIGNEE_CHANGE",
        authorId: actor.id,
        meta: { from: ticket.assignee?.name ?? null, to: nextName },
      },
    });
    if (nextId !== null && nextId !== actor.id) {
      await tx.notification.create({
        data: { userId: nextId, ticketId, message: `#${ticketId} があなたに割り当てられました` },
      });
    }
    return { ok: true };
  });
}
