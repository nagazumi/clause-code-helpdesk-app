import type { TicketStatus } from "@/generated/prisma/client";
import { STATUSES } from "@/lib/ticket-labels";

export type TicketView = "mine" | "unassigned" | "all";

export type TicketFilter = {
  view: TicketView;
  status?: TicketStatus;
  q?: string;
};

type SearchParams = Record<string, string | string[] | undefined>;

const VIEWS: TicketView[] = ["mine", "unassigned", "all"];

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** URL のクエリを検証して TicketFilter にする。不正な値は無視して既定値に戻す */
export function parseFilter(params: SearchParams): TicketFilter {
  const view = first(params.view);
  const status = first(params.status);
  const q = first(params.q)?.trim().slice(0, 100);
  return {
    view: VIEWS.find((v) => v === view) ?? "mine",
    status: STATUSES.find((s) => s === status),
    q: q || undefined,
  };
}

/** フィルタを URL のクエリ文字列にする（既定値は省く）。先頭の ? は付けない */
export function filterToQuery(filter: TicketFilter): string {
  const query = new URLSearchParams();
  if (filter.view !== "mine") query.set("view", filter.view);
  if (filter.status) query.set("status", filter.status);
  if (filter.q) query.set("q", filter.q);
  return query.toString();
}

export function withQuery(path: string, filter: TicketFilter): string {
  const query = filterToQuery(filter);
  return query ? `${path}?${query}` : path;
}
