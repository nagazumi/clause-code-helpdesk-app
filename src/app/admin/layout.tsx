import Link from "next/link";
import { Suspense } from "react";
import { NotificationBell } from "@/components/notification-bell";
import { UserMenu } from "@/components/user-menu";
import { getCurrentUser, requireStaff } from "@/lib/auth";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex h-dvh flex-col">
      {/* 狭い画面では折り返さないよう、リンクは短い表記にして名前は隠す */}
      <header className="flex h-12 flex-none items-center gap-3 border-b bg-card px-3 sm:gap-4 sm:px-4">
        <Link href="/admin" className="font-semibold tracking-wide whitespace-nowrap">
          Helpdesk
        </Link>
        <span className="flex-1" />
        <Link
          href="/admin/faqs"
          className="text-sm whitespace-nowrap text-muted-foreground hover:text-foreground"
        >
          FAQ<span className="hidden sm:inline"> 管理</span>
        </Link>
        <Suspense fallback={null}>
          <UsersLink />
        </Suspense>
        <Link
          href="/portal"
          className="text-sm whitespace-nowrap text-muted-foreground hover:text-foreground"
        >
          ポータル<span className="hidden sm:inline">を見る</span>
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

/** ユーザー管理へのリンクは管理者にだけ出す（保護は requireAdmin() が担う） */
async function UsersLink() {
  const user = await getCurrentUser();
  if (user?.role !== "ADMIN") return null;
  return (
    <Link
      href="/admin/users"
      className="text-sm whitespace-nowrap text-muted-foreground hover:text-foreground"
    >
      ユーザー<span className="hidden sm:inline">管理</span>
    </Link>
  );
}
