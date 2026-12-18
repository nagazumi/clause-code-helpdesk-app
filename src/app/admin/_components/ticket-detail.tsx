import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTicketDetail } from "@/lib/tickets";
import { parseTicketId } from "@/lib/ticket-id";
import { parseFilter, withQuery } from "@/lib/ticket-filter";
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  formatDateTime,
} from "@/lib/ticket-labels";
import type { Priority, TicketStatus } from "@/generated/prisma/client";
import { TicketMessage as Message } from "@/components/ticket-message";
import { ReplyForm } from "./reply-form";
import { TicketProps } from "./ticket-props";
import type { SearchParams, TicketParams } from "./workspace";

type Ticket = NonNullable<Awaited<ReturnType<typeof getTicketDetail>>>;
type TicketEvent = Ticket["events"][number];

export async function TicketDetail({
  params,
  searchParams,
}: {
  params: TicketParams;
  searchParams: SearchParams;
}) {
  const id = parseTicketId((await params).id);
  const filter = parseFilter(await searchParams);
  const ticket = await getTicketDetail(id);
  if (!ticket) notFound();

  return (
    <>
      <Link
        href={withQuery("/admin", filter)}
        className="mb-3 block w-fit text-sm text-muted-foreground hover:text-foreground md:hidden"
      >
        ← 一覧に戻る
      </Link>
      <span className="text-sm text-muted-foreground">#{ticket.id}</span>
      <h1 className="text-xl leading-snug font-semibold">{ticket.subject}</h1>

      {/* 右パネルが出ない幅（lg 未満）では、変更欄を題名の下に出す */}
      <div className="mt-4 rounded-lg border bg-card p-4 lg:hidden">
        <Suspense fallback={null}>
          <TicketProps params={params} />
        </Suspense>
      </div>

      <ol className="mt-5 grid max-w-2xl gap-3">
        <li>
          <Message
            name={ticket.requester.name}
            label="依頼者"
            at={ticket.createdAt}
            body={ticket.description}
          />
        </li>
        {ticket.events
          .filter((event) => event.type !== "CREATED")
          .map((event) => (
            <li key={event.id}>
              <EventItem event={event} requesterId={ticket.requester.id} />
            </li>
          ))}
      </ol>

      {/* key でチケットごとに作り直し、入力途中の文章が別のチケットへ持ち越されないようにする */}
      <ReplyForm key={ticket.id} ticketId={ticket.id} requesterName={ticket.requester.name} />
    </>
  );
}

type ChangeMeta = { from?: string | null; to?: string | null } | null;

/** *_CHANGE イベントを「ステータスを「新規」から「対応中」に変更」のような文にする */
function describeChange(event: TicketEvent): string {
  const meta = event.meta as ChangeMeta;
  switch (event.type) {
    case "STATUS_CHANGE":
      return `ステータスを「${STATUS_LABEL[meta?.from as TicketStatus] ?? meta?.from}」から「${STATUS_LABEL[meta?.to as TicketStatus] ?? meta?.to}」に変更`;
    case "PRIORITY_CHANGE":
      return `優先度を「${PRIORITY_LABEL[meta?.from as Priority] ?? meta?.from}」から「${PRIORITY_LABEL[meta?.to as Priority] ?? meta?.to}」に変更`;
    case "ASSIGNEE_CHANGE":
      return `担当者を「${meta?.from ?? "未割り当て"}」から「${meta?.to ?? "未割り当て"}」に変更`;
    default:
      return "";
  }
}

function EventItem({ event, requesterId }: { event: TicketEvent; requesterId: number }) {
  if (event.type === "REPLY" || event.type === "NOTE") {
    const isNote = event.type === "NOTE";
    return (
      <Message
        name={event.author?.name ?? "システム"}
        label={event.author?.id === requesterId ? "依頼者" : "担当者"}
        tag={isNote ? "内部メモ" : "返信"}
        at={event.createdAt}
        body={event.body ?? ""}
        note={isNote}
      />
    );
  }
  const text = describeChange(event);
  return (
    <p className="px-1 text-xs text-muted-foreground">
      <time>{formatDateTime(event.createdAt)}</time>{" "}
      {event.author ? `${text}（${event.author.name}）` : `システムが${text}`}
    </p>
  );
}
