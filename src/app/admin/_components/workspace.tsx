import { Suspense } from "react";
import { cn } from "@/lib/utils";
import { TicketDetail } from "./ticket-detail";
import { TicketList } from "./ticket-list";
import { TicketNav } from "./ticket-nav";
import { TicketProps } from "./ticket-props";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export type TicketParams = Promise<{ id: string }>;

/**
 * 案Aの3ペイン（＋左ナビ）。選択中のチケットは URL（/admin/tickets/[id]）で表し、
 * 絞り込み条件は ?view=&status=&q= に持つ。どちらもリロードや共有で保たれる。
 *
 * 狭い画面では、チケット未選択なら一覧だけ、選択中なら詳細だけを出す。
 */
export function Workspace({
  searchParams,
  params,
}: {
  searchParams: SearchParams;
  params?: TicketParams;
}) {
  const hasSelection = params !== undefined;
  return (
    <div className="grid h-full grid-cols-1 md:grid-cols-[340px_1fr] lg:grid-cols-[200px_340px_1fr_260px]">
      <nav aria-label="ビュー" className="hidden overflow-auto border-r bg-card p-2 lg:block">
        <Suspense fallback={null}>
          <TicketNav searchParams={searchParams} />
        </Suspense>
      </nav>

      <section
        aria-label="チケット一覧"
        className={cn("min-w-0 overflow-auto border-r bg-card", hasSelection && "hidden md:block")}
      >
        <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">読み込み中…</p>}>
          <TicketList searchParams={searchParams} params={params} />
        </Suspense>
      </section>

      {params ? (
        <>
          <article aria-label="チケット詳細" className="min-w-0 overflow-auto px-5 py-5 md:px-7">
            <Suspense fallback={<p className="text-sm text-muted-foreground">読み込み中…</p>}>
              <TicketDetail params={params} searchParams={searchParams} />
            </Suspense>
          </article>
          <aside
            aria-label="チケット情報"
            className="hidden overflow-auto border-l bg-card p-4 lg:block"
          >
            <Suspense fallback={null}>
              <TicketProps params={params} />
            </Suspense>
          </aside>
        </>
      ) : (
        <>
          <div className="hidden items-center justify-center p-8 text-sm text-muted-foreground md:flex">
            左の一覧からチケットを選んでください
          </div>
          <aside className="hidden border-l bg-card lg:block" />
        </>
      )}
    </div>
  );
}
