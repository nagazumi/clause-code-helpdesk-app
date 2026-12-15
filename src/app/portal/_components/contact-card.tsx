import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/auth";
import { NewTicketForm } from "./new-ticket-form";

export async function ContactCard() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="grid gap-3 text-sm">
        <p className="text-muted-foreground">
          問い合わせるにはログインが必要です。ログインすると、対応状況もここで確認できます。
        </p>
        <Button asChild className="w-fit">
          <Link href="/login">ログインする</Link>
        </Button>
      </div>
    );
  }
  return <NewTicketForm />;
}
