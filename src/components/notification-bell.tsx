import { getCurrentUser, isStaff } from "@/lib/auth";
import { listNotifications } from "@/lib/notifications";
import { formatRelative } from "@/lib/ticket-labels";
import { BellMenu } from "./bell-menu";

/** ログイン中のユーザー宛の通知ベル。cookie を読むので <Suspense> の内側で使う */
export async function NotificationBell() {
  const user = await getCurrentUser();
  if (!user) return null;

  const { items, unread } = await listNotifications(user.id);
  // スタッフと利用者でチケットの見え方が違うので、リンク先を役割で切り替える
  const base = isStaff(user.role) ? "/admin/tickets" : "/portal/tickets";

  return (
    <BellMenu
      unread={unread}
      items={items.map((n) => ({
        id: n.id,
        message: n.message,
        when: formatRelative(n.createdAt),
        href: n.ticketId ? `${base}/${n.ticketId}` : null,
        read: n.readAt !== null,
      }))}
    />
  );
}
