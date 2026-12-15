import Link from "next/link";
import { Suspense } from "react";
import { NotificationBell } from "@/components/notification-bell";
import { UserMenu } from "@/components/user-menu";
import { getCurrentUser, isStaff } from "@/lib/auth";

export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-12 flex-none items-center gap-3 border-b bg-card px-3 sm:gap-4 sm:px-4">
        <Link href="/portal" className="font-semibold tracking-wide whitespace-nowrap">
          Helpdesk
        </Link>
        <span className="flex-1" />
        <Suspense fallback={null}>
          <StaffLink />
        </Suspense>
        <Suspense fallback={null}>
          <NotificationBell />
        </Suspense>
        <Suspense fallback={null}>
          <UserMenu />
        </Suspense>
      </header>
      <div className="flex-1">{children}</div>
    </div>
  );
}

/** スタッフがポータルを見ているときだけ、スタッフ画面へ戻るリンクを出す */
async function StaffLink() {
  const user = await getCurrentUser();
  if (!user || !isStaff(user.role)) return null;
  return (
    <Link
      href="/admin"
      className="text-sm whitespace-nowrap text-muted-foreground hover:text-foreground"
    >
      スタッフ<span className="hidden sm:inline">画面へ</span>
    </Link>
  );
}
