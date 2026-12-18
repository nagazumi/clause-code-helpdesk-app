import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { findSetupToken, INVALID_LINK_ERROR } from "@/lib/password-setup";
import { SetupPasswordForm } from "./_components/setup-password-form";

export const metadata: Metadata = { title: "パスワードの設定", robots: { index: false } };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function SetupPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <h1 className="text-xl font-semibold">パスワードの設定</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-muted-foreground">読み込み中…</p>}>
        <SetupContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** リンクを確かめるだけで、何も書き換えない（リンクプレビューで使い切られないように） */
async function SetupContent({ searchParams }: { searchParams: SearchParams }) {
  // 期限の判定で現在時刻を読むので、リクエスト時に実行する（事前描画に固定しない）
  await connection();
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const found = await findSetupToken(token);
  if (!found) {
    return (
      <>
        <p role="alert" className="mt-4 text-sm text-destructive">
          {INVALID_LINK_ERROR}
        </p>
        <Link href="/login" className="mt-6 inline-block text-sm underline">
          ログインに戻る
        </Link>
      </>
    );
  }
  return (
    <>
      <p className="mt-2 text-sm text-muted-foreground">
        {found.name}さん、{found.purpose === "INVITE" ? "ログインに使うパスワードを決めてください。" : "新しいパスワードを決めてください。"}
        10文字以上、128文字以内です。
      </p>
      <SetupPasswordForm token={token} />
    </>
  );
}
