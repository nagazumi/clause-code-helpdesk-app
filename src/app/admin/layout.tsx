import Link from "next/link";
import { Suspense } from "react";
import { NotificationBell } from "@/components/notification-bell";
import { UserMenu } from "@/components/user-menu";
import { requireStaff } from "@/lib/auth";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-12 flex-none items-center gap-4 border-b bg-card px-4">
        <Link href="/admin" className="font-semibold tracking-wide">
          Helpdesk
        </Link>
        <span className="flex-1" />
        <Link href="/admin/faqs" className="text-sm text-muted-foreground hover:text-foreground">
          FAQ 管理
        </Link>
        <Link href="/portal" className="text-sm text-muted-foreground hover:text-foreground">
          ポータルを見る
        </Link>
        <Suspense fallback={null}>
          <NotificationBell />
        </Suspense>
        <Suspense fallback={null}>
          <UserMenu />
        </Suspense>
      </header>
      {/* 画面の入口でスタッフ以外を弾く。データ取得側（lib/tickets.ts）でも別に弾いている */}
      <Suspense fallback={null}>
        <StaffGate />
      </Suspense>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

async function StaffGate() {
  await requireStaff();
  return null;
}
