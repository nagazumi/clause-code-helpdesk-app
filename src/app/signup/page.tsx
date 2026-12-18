import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentUser, isStaff } from "@/lib/auth";
import { isSignupAllowed } from "@/lib/signup-config";
import { SignupForm } from "./_components/signup-form";

export const metadata: Metadata = { title: "新規登録" };

export default function SignupPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <h1 className="text-xl font-semibold">新規登録</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-muted-foreground">読み込み中…</p>}>
        <SignupContent />
      </Suspense>
    </main>
  );
}

async function SignupContent() {
  // ALLOW_SIGNUP はリクエスト時に読む（ビルド時の値に固定しない）。閉じているときは、ページが無いものとして扱う
  await connection();
  if (!isSignupAllowed()) notFound();
  // ログイン中の人は、登録の画面に用がない（登録すると今のセッションが置き換わる）
  const user = await getCurrentUser();
  if (user) redirect(isStaff(user.role) ? "/admin" : "/portal");
  return (
    <>
      <p className="mt-2 text-sm text-muted-foreground">問い合わせをするためのアカウントを作ります。パスワードは10文字以上、128文字以内です。</p>
      <SignupForm />
      <p className="mt-6 text-sm text-muted-foreground">
        登録済みの方は{" "}
        <Link href="/login" className="underline">
          ログイン
        </Link>
      </p>
    </>
  );
}
