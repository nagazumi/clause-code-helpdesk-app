import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { isStaff, requireUser } from "@/lib/auth";
import { ChangePasswordForm } from "./_components/change-password-form";

export const metadata: Metadata = { title: "パスワードの変更" };

export default function ChangePasswordPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <h1 className="text-xl font-semibold">パスワードの変更</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        変更すると、他の端末ではログアウトされます。10文字以上、128文字以内です。
      </p>
      <Suspense fallback={<p className="mt-4 text-sm text-muted-foreground">読み込み中…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  return (
    <>
      <ChangePasswordForm />
      <Link href={isStaff(user.role) ? "/admin" : "/portal"} className="mt-6 inline-block text-sm underline">
        戻る
      </Link>
    </>
  );
}
