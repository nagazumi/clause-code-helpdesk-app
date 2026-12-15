import type { Metadata } from "next";
import { Suspense } from "react";
import { UserMenu } from "@/components/user-menu";
import { requireStaff } from "@/lib/auth";

export const metadata: Metadata = { title: "スタッフ画面" };

// TODO: 次の工程で、案Aの3ペイン画面に置き換える
export default function AdminPage() {
  return (
    <main className="p-6">
      <Suspense fallback={null}>
        <Gate />
      </Suspense>
    </main>
  );
}

async function Gate() {
  await requireStaff();
  return (
    <div className="flex items-center justify-between">
      <h1 className="text-lg font-semibold">スタッフ画面（準備中）</h1>
      <UserMenu />
    </div>
  );
}
