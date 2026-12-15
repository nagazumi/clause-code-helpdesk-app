import Link from "next/link";
import { notFound } from "next/navigation";
import { getTicketDetail } from "@/lib/tickets";
import { parseTicketId } from "@/lib/ticket-id";
import { parseFilter, withQuery } from "@/lib/ticket-filter";
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  formatDateTime,
} from "@/lib/ticket-labels";
import { cn } from "@/lib/utils";
import type { Priority, TicketStatus } from "@/generated/prisma/client";
import { ReplyForm } from "./reply-form";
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
        className="mb-3 inline-block text-sm text-muted-foreground hover:text-foreground md:hidden"
      >
        ← 一覧に戻る
      </Link>
      <span className="text-sm text-muted-foreground">#{ticket.id}</span>
      <h1 className="text-xl leading-snug font-semibold">{ticket.subject}</h1>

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
              <EventItem event={event} />
            </li>
          ))}
      </ol>

      {/* key でチケットごとに作り直し、入力途中の文章が別のチケットへ持ち越されないようにする */}
      <ReplyForm key={ticket.id} ticketId={ticket.id} requesterName={ticket.requester.name} />
    </>
  );
}

function Message({
  name,
  label,
  tag,
  at,
  body,
  note = false,
}: {
  name: string;
  label: string;
  tag?: string;
  at: Date;
  body: string;
  note?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border px-3.5 py-3",
        note ? "border-note-border bg-note" : "bg-card",
      )}
    >
      <p className="mb-0.5 flex items-center gap-2 text-xs text-muted-foreground">
        <b className="font-semibold text-foreground">{name}</b>
        <span>{label}</span>
        {tag && (
          <span className="rounded-sm bg-black/10 px-1.5 text-[11px] text-foreground">{tag}</span>
        )}
        <time>{formatDateTime(at)}</time>
      </p>
      <p className="whitespace-pre-wrap">{body}</p>
    </div>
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

function EventItem({ event }: { event: TicketEvent }) {
  if (event.type === "REPLY" || event.type === "NOTE") {
    const isNote = event.type === "NOTE";
    return (
      <Message
        name={event.author?.name ?? "システム"}
        label={event.author?.role === "REQUESTER" ? "依頼者" : "担当者"}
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
