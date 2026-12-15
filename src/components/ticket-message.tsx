import { formatDateTime } from "@/lib/ticket-labels";
import { cn } from "@/lib/utils";

/** 会話の1通。内部メモ（note）は黄色にして、利用者に見える返信と取り違えないようにする */
export function TicketMessage({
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
