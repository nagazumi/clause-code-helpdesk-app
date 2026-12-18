import Link from "next/link";
import { logoutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";

/** ログイン中のユーザー名とログアウトボタン。cookie を読むので <Suspense> の内側で使う */
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Button asChild variant="outline" size="sm">
        <a href="/login">ログイン</a>
      </Button>
    );
  }
  return (
    <form action={logoutAction} className="flex items-center gap-3">
      <span className="hidden text-sm whitespace-nowrap sm:inline">{user.name}</span>
      <Link href="/account/password" className="text-sm whitespace-nowrap text-muted-foreground hover:text-foreground">
        パスワード
      </Link>
      <Button type="submit" variant="outline" size="sm">
        ログアウト
      </Button>
    </form>
  );
}
