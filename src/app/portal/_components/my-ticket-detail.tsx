import Link from "next/link";
import { notFound } from "next/navigation";
import { TicketMessage } from "@/components/ticket-message";
import type { TicketStatus } from "@/generated/prisma/client";
import { getMyTicket } from "@/lib/portal";
import { parseTicketId } from "@/lib/ticket-id";
import { STATUS_LABEL, formatDateTime } from "@/lib/ticket-labels";
import { PortalReplyForm } from "./portal-reply-form";
import { TicketProgress } from "./ticket-progress";

export async function MyTicketDetail({ params }: { params: Promise<{ id: string }> }) {
  const id = parseTicketId((await params).id);
  // 自分のチケットだけが返る。他人のチケットは存在しないのと同じく 404 になる
  const ticket = await getMyTicket(id);
  if (!ticket) notFound();

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <Link href="/portal" className="text-sm text-muted-foreground hover:text-foreground">
        ← ヘルプセンターに戻る
      </Link>
      <p className="mt-3 text-sm text-muted-foreground">#{ticket.id}</p>
      <h1 className="text-xl leading-snug font-semibold">{ticket.subject}</h1>

      <div className="mt-4 rounded-lg border bg-card p-4">
        <TicketProgress status={ticket.status} />
        <p className="mt-3 text-sm text-muted-foreground">
          担当: {ticket.assignee?.name ?? "割り当て前"}　最終更新: {formatDateTime(ticket.updatedAt)}
        </p>
      </div>

      <ol className="mt-5 grid gap-3">
        <li>
          <TicketMessage
            name={ticket.requester.name}
            label="あなた"
            at={ticket.createdAt}
            body={ticket.description}
          />
        </li>
        {ticket.events.map((event) => (
          <li key={event.id}>
            {event.type === "REPLY" ? (
              <TicketMessage
                name={event.author?.name ?? "サポート"}
                label={event.author?.id === ticket.requesterId ? "あなた" : "サポート担当"}
                at={event.createdAt}
                body={event.body ?? ""}
              />
            ) : (
              <p className="px-1 text-xs text-muted-foreground">
                <time>{formatDateTime(event.createdAt)}</time>{" "}
                ステータスが「{statusLabel(event.meta)}」になりました
              </p>
            )}
          </li>
        ))}
      </ol>

      <PortalReplyForm key={ticket.id} ticketId={ticket.id} resolved={ticket.status === "RESOLVED"} />
    </div>
  );
}

function statusLabel(meta: unknown): string {
  const to = (meta as { to?: string } | null)?.to;
  return STATUS_LABEL[to as TicketStatus] ?? "更新";
}
