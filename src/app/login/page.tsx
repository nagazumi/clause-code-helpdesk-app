import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { isSignupAllowed } from "@/lib/signup-config";
import { LoginForm } from "./_components/login-form";

export const metadata: Metadata = { title: "ログイン" };

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <h1 className="text-xl font-semibold">ログイン</h1>
      <p className="mt-2 text-sm text-muted-foreground">メールアドレスとパスワードを入力してください。</p>
      <LoginForm />
      <p className="mt-6 text-sm text-muted-foreground">パスワードを忘れた場合は、管理者に連絡してください。</p>
      <Suspense fallback={null}>
        <SignupLink />
      </Suspense>
    </main>
  );
}

/** 自己登録が開いているときだけ出す。ALLOW_SIGNUP はリクエスト時に読む（ビルド時の値に固定しない） */
async function SignupLink() {
  await connection();
  if (!isSignupAllowed()) return null;
  return (
    <p className="mt-2 text-sm text-muted-foreground">
      アカウントをお持ちでない方は{" "}
      <Link href="/signup" className="underline">
        新規登録
      </Link>
    </p>
  );
}
