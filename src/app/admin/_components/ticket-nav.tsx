import Link from "next/link";
import { countTickets } from "@/lib/tickets";
import { parseFilter, withQuery, type TicketView } from "@/lib/ticket-filter";
import { STATUSES, STATUS_LABEL } from "@/lib/ticket-labels";
import { cn } from "@/lib/utils";
import type { SearchParams } from "./workspace";

const VIEW_ITEMS: { view: TicketView; label: string }[] = [
  { view: "mine", label: "自分の担当" },
  { view: "unassigned", label: "未割り当て" },
  { view: "all", label: "すべて" },
];

const itemClass = (current: boolean) =>
  cn(
    "flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm hover:bg-muted",
    current && "bg-accent font-semibold text-accent-foreground hover:bg-accent",
  );

export async function TicketNav({ searchParams }: { searchParams: SearchParams }) {
  const filter = parseFilter(await searchParams);
  const counts = await countTickets();

  return (
    <>
      <ul>
        {VIEW_ITEMS.map(({ view, label }) => {
          const current = filter.view === view && !filter.status;
          return (
            <li key={view}>
              <Link
                href={withQuery("/admin", { view })}
                aria-current={current ? "true" : undefined}
                className={itemClass(current)}
              >
                {label}
                <span className="text-xs text-muted-foreground">{counts[view]}</span>
              </Link>
            </li>
          );
        })}
      </ul>

      <h2 className="mt-4 mb-1 px-2.5 text-xs font-medium text-muted-foreground">ステータス</h2>
      <ul>
        {STATUSES.map((status) => {
          const current = filter.status === status;
          return (
            <li key={status}>
              <Link
                href={withQuery("/admin", { view: "all", status })}
                aria-current={current ? "true" : undefined}
                className={itemClass(current)}
              >
                {STATUS_LABEL[status]}
                <span className="text-xs text-muted-foreground">{counts.status[status] ?? 0}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
