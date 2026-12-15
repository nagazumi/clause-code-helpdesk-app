import type { Metadata } from "next";
import { Suspense } from "react";
import { UserMenu } from "@/components/user-menu";

export const metadata: Metadata = { title: "ポータル" };

// TODO: 3つめの工程で、案Aのポータル画面（FAQ・起票・自分のチケット）に置き換える
export default function PortalPage() {
  return (
    <main className="flex items-center justify-between p-6">
      <h1 className="text-lg font-semibold">ポータル（準備中）</h1>
      <Suspense fallback={null}>
        <UserMenu />
      </Suspense>
    </main>
  );
}
