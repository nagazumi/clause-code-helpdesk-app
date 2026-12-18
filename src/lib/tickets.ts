import "server-only";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { requireStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ACTIVE_STAFF_WHERE } from "@/lib/staff";
import { escapeLike } from "@/lib/search";
import type { TicketFilter } from "@/lib/ticket-filter";

// スタッフ画面向けのチケット取得。どの関数も先頭で requireStaff() を呼び、
// 画面側のチェックに頼らずデータ層でもスタッフ以外を弾く。

function buildWhere(filter: TicketFilter, userId: number): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = {};

  if (filter.view === "mine") where.assigneeId = userId;
  if (filter.view === "unassigned") where.assigneeId = null;

  if (filter.status) {
    where.status = filter.status;
  } else if (filter.view !== "all") {
    where.status = { not: "RESOLVED" }; // 自分の担当・未割り当ては、解決済みを除く
  }

  if (filter.q) {
    const id = /^#?\d+$/.test(filter.q) ? Number(filter.q.replace("#", "")) : null;
    const like = escapeLike(filter.q);
    where.OR = [
      { subject: { contains: like, mode: "insensitive" } },
      { requester: { name: { contains: like, mode: "insensitive" } } },
      ...(id !== null ? [{ id }] : []),
    ];
  }
  return where;
}

export async function listTickets(filter: TicketFilter) {
  const user = await requireStaff();
  return prisma.ticket.findMany({
    where: buildWhere(filter, user.id),
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: {
      id: true,
      subject: true,
      status: true,
      priority: true,
      updatedAt: true,
      requester: { select: { name: true } },
      assignee: { select: { name: true } },
    },
  });
}

/** ナビに出す件数。mine / unassigned は解決済みを除く */
export async function countTickets() {
  const user = await requireStaff();
  const [mine, unassigned, all, byStatus] = await Promise.all([
    prisma.ticket.count({ where: { assigneeId: user.id, status: { not: "RESOLVED" } } }),
    prisma.ticket.count({ where: { assigneeId: null, status: { not: "RESOLVED" } } }),
    prisma.ticket.count(),
    prisma.ticket.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  return {
    mine,
    unassigned,
    all,
    status: Object.fromEntries(byStatus.map((row) => [row.status, row._count._all])),
  };
}

/** 同じリクエスト内で詳細と属性パネルが呼んでも、クエリは1回にまとまる */
export const getTicketDetail = cache(async (id: number) => {
  await requireStaff();
  return prisma.ticket.findUnique({
    where: { id },
    include: {
      requester: { select: { id: true, name: true, email: true } },
      assignee: { select: { id: true, name: true } },
      events: {
        orderBy: { createdAt: "asc" },
        include: { author: { select: { id: true, name: true, role: true } } },
      },
    },
  });
});

/** 担当者の候補（停止していない管理者・担当者）。利用者は含めない */
export async function listStaff() {
  await requireStaff();
  return prisma.user.findMany({
    where: ACTIVE_STAFF_WHERE,
    orderBy: { id: "asc" },
    select: { id: true, name: true },
  });
}
