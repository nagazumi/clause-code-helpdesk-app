import type { Metadata } from "next";
import { Workspace } from "../../_components/workspace";

export const metadata: Metadata = { title: "チケット" };

export default function TicketPage({
  params,
  searchParams,
}: PageProps<"/admin/tickets/[id]">) {
  return <Workspace searchParams={searchParams} params={params} />;
}
