import "server-only";
import { cache } from "react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit } from "@/lib/rate-limit";
import { ACTIVE_STAFF_WHERE, activeStaffId } from "@/lib/staff";
import { CATEGORIES } from "@/lib/ticket-labels";
import { throttleKey } from "@/lib/throttle";

// 利用者（ポータル）向けのチケット操作。
//
// 【内部情報を絶対に見せない】
//  - 取得は「自分が依頼者のチケット」だけ（requesterId = ログイン中のユーザー）。
//  - 会話は REPLY と STATUS_CHANGE だけをクエリで選ぶ。内部メモ（NOTE）・優先度や担当者の
//    変更履歴・期限は SELECT の時点で取得しない。画面で隠すのではなく、そもそも持ってこない。

export const MAX_SUBJECT = 100;
export const MAX_BODY = 5000;
// 起票はスタッフ全員に通知が飛ぶので、利用者ごとに数を制限する（ADR-0009）。
// 全体の上限は設けない：アカウントを量産されたときに、正規の利用者の起票まで止められてしまうため。
// 量産の側は、登録の上限（lib/signup.ts）で抑える
export const TICKET_USER_LIMIT = 10;
const TICKET_WINDOW_MS = 60 * 60 * 1000;
const TICKET_BUSY_ERROR = "短い時間に起票できる件数の上限に達しました。しばらくしてからやり直してください。";

export type PortalResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export async function listMyTickets() {
  const user = await requireUser();
  return prisma.ticket.findMany({
    where: { requesterId: user.id },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, subject: true, status: true, updatedAt: true },
  });
}

export const getMyTicket = cache(async (id: number) => {
  const user = await requireUser();
  const ticket = await prisma.ticket.findFirst({
    where: { id, requesterId: user.id },
    select: {
      id: true,
      subject: true,
      description: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      requester: { select: { name: true } },
      assignee: { select: { name: true } },
      events: {
        where: { type: { in: ["REPLY", "STATUS_CHANGE"] } },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          type: true,
          body: true,
          meta: true,
          createdAt: true,
          author: { select: { id: true, name: true } }, // id は発言者の判定にだけ使い、戻り値には含めない
        },
      },
    },
  });
  if (!ticket) return null;
  // 発言者の id（内部のユーザー ID）は利用者に返さず、「依頼者本人の発言か」だけを返す
  // 依頼者の判定は、役割ではなく id の比較（役割が変わっても、過去の発言のラベルが変わらない）
  return {
    ...ticket,
    events: ticket.events.map(({ author, ...event }) => ({
      ...event,
      author: author ? { name: author.name } : null,
      fromRequester: author?.id === user.id,
    })),
  };
});

export async function createTicket(input: {
  subject: string;
  description: string;
  category: string;
}): Promise<PortalResult<{ id: number }>> {
  const user = await requireUser();

  const subject = input.subject.trim();
  const description = input.description.trim();
  const category = CATEGORIES.find((c) => c === input.category);
  if (!subject) return fail("件名を入力してください。");
  if (subject.length > MAX_SUBJECT) return fail(`件名は${MAX_SUBJECT}文字以内にしてください。`);
  if (!description) return fail("内容を入力してください。");
  if (description.length > MAX_BODY) return fail(`内容は${MAX_BODY}文字以内にしてください。`);
  if (!category) return fail("カテゴリを選んでください。");

  const staff = await prisma.user.findMany({
    where: { ...ACTIVE_STAFF_WHERE, id: { not: user.id } },
    select: { id: true },
  });

  // 入力が正しいときだけ、できるだけ書き込みの直前に枠を使う
  const byUser = await consumeRateLimit(throttleKey("ticket-user", String(user.id)), { limit: TICKET_USER_LIMIT, windowMs: TICKET_WINDOW_MS });
  if (!byUser.allowed) return fail(TICKET_BUSY_ERROR);

  const ticket = await prisma.$transaction(async (tx) => {
    const created = await tx.ticket.create({
      data: {
        subject,
        description,
        category,
        requesterId: user.id,
        events: { create: { type: "CREATED", authorId: user.id } },
      },
      select: { id: true },
    });
    // 担当者が決まる前なので、スタッフ全員に知らせる
    await tx.notification.createMany({
      data: staff.map((s) => ({
        userId: s.id,
        ticketId: created.id,
        message: `新しいチケット #${created.id}「${subject.slice(0, 30)}」が起票されました`,
      })),
    });
    return created;
  });
  return { ok: true, id: ticket.id };
}

export async function addCustomerReply(ticketId: number, rawBody: string): Promise<PortalResult> {
  const user = await requireUser();

  const body = rawBody.trim();
  if (!body) return fail("本文を入力してください。");
  if (body.length > MAX_BODY) return fail(`本文は${MAX_BODY}文字以内にしてください。`);

  return prisma.$transaction(async (tx): Promise<PortalResult> => {
    // 自分のチケットだけ。他人のチケット id を指定されても「見つからない」と同じ扱いにする
    const ticket = await tx.ticket.findFirst({
      where: { id: ticketId, requesterId: user.id },
      select: { status: true, assigneeId: true },
    });
    if (!ticket) return fail("チケットが見つかりません。");

    // 担当者が停止・降格していたら、いないものとして扱う（その人に通知しても誰も見ない）
    // （停止・降格の際に担当を付け替える PR-4 の後は、この判定は不要になる）
    const assigneeId = await activeStaffId(tx, ticket.assigneeId);

    await tx.ticketEvent.create({ data: { ticketId, type: "REPLY", body, authorId: user.id } });

    // 解決済みのチケットに返信が来たら、対応を再開する
    let nextStatus = ticket.status;
    if (ticket.status === "RESOLVED") {
      nextStatus = assigneeId === null ? "NEW" : "IN_PROGRESS";
      await tx.ticketEvent.create({
        data: {
          ticketId,
          type: "STATUS_CHANGE",
          authorId: user.id,
          meta: { from: ticket.status, to: nextStatus },
        },
      });
    }
    await tx.ticket.update({
      where: { id: ticketId },
      data: {
        updatedAt: new Date(),
        status: nextStatus,
        resolvedAt: nextStatus === "RESOLVED" ? undefined : null,
      },
    });

    // 担当者がいればその人に、いなければスタッフ全員に知らせる
    const recipients =
      assigneeId !== null
        ? [{ id: assigneeId }]
        : await tx.user.findMany({
            where: ACTIVE_STAFF_WHERE,
            select: { id: true },
          });
    await tx.notification.createMany({
      data: recipients.map((r) => ({
        userId: r.id,
        ticketId,
        message: `${user.name}さんがチケット #${ticketId} に返信しました`,
      })),
    });
    return { ok: true };
  });
}
