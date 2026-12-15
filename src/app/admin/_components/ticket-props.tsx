import { notFound } from "next/navigation";
import { getTicketDetail, listStaff } from "@/lib/tickets";
import { parseTicketId } from "@/lib/ticket-id";
import { CATEGORY_LABEL, formatDateTime } from "@/lib/ticket-labels";
import type { TicketParams } from "./workspace";
import { TicketControls } from "./ticket-controls";

export async function TicketProps({ params }: { params: TicketParams }) {
  const [ticket, staff] = await Promise.all([
    getTicketDetail(parseTicketId((await params).id)),
    listStaff(),
  ]);
  if (!ticket) notFound();

  const rows: [string, string][] = [
    ["依頼者", ticket.requester.name],
    ["カテゴリ", CATEGORY_LABEL[ticket.category]],
    ["期限", ticket.dueAt ? formatDateTime(ticket.dueAt) : "なし"],
    ["起票", formatDateTime(ticket.createdAt)],
  ];

  return (
    <div className="grid gap-5">
      {/* key でチケットごとに状態を作り直す（別のチケットへ移ったとき、前の選択を引きずらない） */}
      <TicketControls
        key={ticket.id}
        ticketId={ticket.id}
        status={ticket.status}
        priority={ticket.priority}
        assigneeId={ticket.assigneeId}
        staff={staff}
      />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t pt-4 text-sm">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
