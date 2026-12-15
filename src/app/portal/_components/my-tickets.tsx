import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { listMyTickets } from "@/lib/portal";
import { STATUS_LABEL, formatRelative } from "@/lib/ticket-labels";
import { cn } from "@/lib/utils";

export async function MyTickets() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p className="text-muted-foreground">ログインすると、問い合わせの対応状況をここで確認できます。</p>
        <Button asChild variant="outline" size="sm">
          <Link href="/login">ログインする</Link>
        </Button>
      </div>
    );
  }

  const tickets = await listMyTickets();
  if (tickets.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        まだチケットはありません。解決しないことがあれば、上のフォームから問い合わせてください。
      </p>
    );
  }

  return (
    <ul>
      {tickets.map((ticket) => (
        <li key={ticket.id} className="border-t first:border-t-0">
          <Link
            href={`/portal/tickets/${ticket.id}`}
            className="flex items-center gap-3 py-2.5 text-sm hover:text-primary"
          >
            <span className="min-w-0 flex-1 truncate">
              <span className="text-muted-foreground">#{ticket.id}</span> {ticket.subject}
            </span>
            <span className="flex-none text-xs text-muted-foreground">
              {formatRelative(ticket.updatedAt)}
            </span>
            <span
              className={cn(
                "flex-none rounded-full px-2 text-xs",
                ticket.status === "RESOLVED"
                  ? "bg-muted text-muted-foreground"
                  : "bg-accent text-accent-foreground",
              )}
            >
              {STATUS_LABEL[ticket.status]}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
