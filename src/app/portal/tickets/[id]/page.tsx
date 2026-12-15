import type { Metadata } from "next";
import { Suspense } from "react";
import { MyTicketDetail } from "../../_components/my-ticket-detail";

export const metadata: Metadata = { title: "チケット" };

export default function MyTicketPage({ params }: PageProps<"/portal/tickets/[id]">) {
  return (
    <main>
      <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">読み込み中…</p>}>
        <MyTicketDetail params={params} />
      </Suspense>
    </main>
  );
}
