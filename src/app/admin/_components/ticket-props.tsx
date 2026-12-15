import { notFound } from "next/navigation";
import { getTicketDetail } from "@/lib/tickets";
import { parseTicketId } from "@/lib/ticket-id";
import {
  CATEGORY_LABEL,
  PRIORITY_BAR,
  PRIORITY_LABEL,
  STATUS_LABEL,
  formatDateTime,
} from "@/lib/ticket-labels";
import { cn } from "@/lib/utils";
import type { TicketParams } from "./workspace";

export async function TicketProps({ params }: { params: TicketParams }) {
  const ticket = await getTicketDetail(parseTicketId((await params).id));
  if (!ticket) notFound();

  const rows: [string, React.ReactNode][] = [
    ["ステータス", STATUS_LABEL[ticket.status]],
    [
      "優先度",
      <span key="p" className="inline-flex items-center gap-1.5">
        <span className={cn("size-2 rounded-full", PRIORITY_BAR[ticket.priority])} />
        {PRIORITY_LABEL[ticket.priority]}
      </span>,
    ],
    ["担当者", ticket.assignee?.name ?? "未割り当て"],
    ["依頼者", ticket.requester.name],
    ["カテゴリ", CATEGORY_LABEL[ticket.category]],
    ["期限", ticket.dueAt ? formatDateTime(ticket.dueAt) : "なし"],
    ["起票", formatDateTime(ticket.createdAt)],
  ];

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
