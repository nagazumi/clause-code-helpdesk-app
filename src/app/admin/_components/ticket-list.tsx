import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listTickets } from "@/lib/tickets";
import { parseFilter, withQuery } from "@/lib/ticket-filter";
import {
  PRIORITY_BAR,
  PRIORITY_LABEL,
  STATUS_LABEL,
  formatRelative,
} from "@/lib/ticket-labels";
import { cn } from "@/lib/utils";
import type { SearchParams, TicketParams } from "./workspace";

const VIEW_TITLE = { mine: "自分の担当", unassigned: "未割り当て", all: "すべて" } as const;

export async function TicketList({
  searchParams,
  params,
}: {
  searchParams: SearchParams;
  params?: TicketParams;
}) {
  const filter = parseFilter(await searchParams);
  const selectedId = params ? Number((await params).id) : null;
  const tickets = await listTickets(filter);

  const title = filter.status ? STATUS_LABEL[filter.status] : VIEW_TITLE[filter.view];

  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-card px-4 py-3">
        <div className="flex items-baseline justify-between">
          <h1 className="font-semibold">{title}</h1>
          <span className="text-xs text-muted-foreground">{tickets.length}件</span>
        </div>
        {/* 通常の GET フォーム。JS が無くても動き、検索結果の URL をそのまま共有できる */}
        <form action="/admin" method="get" role="search" className="mt-2 flex gap-2">
          {filter.view !== "mine" && <input type="hidden" name="view" value={filter.view} />}
          {filter.status && <input type="hidden" name="status" value={filter.status} />}
          <Input
            name="q"
            type="search"
            defaultValue={filter.q}
            maxLength={100}
            placeholder="件名・依頼者・番号で検索"
            aria-label="チケットを検索"
          />
          <Button type="submit" variant="outline">
            検索
          </Button>
        </form>
        {filter.q && (
          <Link
            href={withQuery("/admin", { ...filter, q: undefined })}
            className="mt-1.5 inline-block text-xs text-primary hover:underline"
          >
            検索をクリア
          </Link>
        )}
      </header>

      {tickets.length === 0 ? (
        <p className="p-6 text-sm text-muted-foreground">
          {filter.q
            ? `「${filter.q}」に合うチケットはありません。検索語を変えてみてください。`
            : "このビューにチケットはありません。"}
        </p>
      ) : (
        <ul>
          {tickets.map((ticket) => {
            const selected = ticket.id === selectedId;
            return (
              <li key={ticket.id} className="border-b">
                <Link
                  href={withQuery(`/admin/tickets/${ticket.id}`, filter)}
                  aria-current={selected ? "true" : undefined}
                  className={cn(
                    "grid grid-cols-[4px_1fr] hover:bg-muted/60",
                    selected && "bg-accent hover:bg-accent",
                  )}
                >
                  <span
                    className={cn("block", PRIORITY_BAR[ticket.priority])}
                    role="img"
                    aria-label={`優先度 ${PRIORITY_LABEL[ticket.priority]}`}
                  />
                  <span className="min-w-0 px-3.5 py-2.5">
                    <span className="block truncate font-medium">{ticket.subject}</span>
                    <span className="flex gap-2 text-xs text-muted-foreground">
                      <span>#{ticket.id}</span>
                      <span className="truncate">{ticket.requester.name}</span>
                      <span>{STATUS_LABEL[ticket.status]}</span>
                      <span className="ml-auto flex-none">{formatRelative(ticket.updatedAt)}</span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
