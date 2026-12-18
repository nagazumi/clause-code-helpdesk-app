import type { Metadata } from "next";
import { LoginForm } from "./_components/login-form";

export const metadata: Metadata = { title: "ログイン" };

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <h1 className="text-xl font-semibold">ログイン</h1>
      <p className="mt-2 text-sm text-muted-foreground">メールアドレスとパスワードを入力してください。</p>
      <LoginForm />
      <p className="mt-6 text-sm text-muted-foreground">パスワードを忘れた場合は、管理者に連絡してください。</p>
    </main>
  );
}
