import type { Metadata } from "next";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ContactCard } from "./_components/contact-card";
import { FaqSection } from "./_components/faq-section";
import { MyTickets } from "./_components/my-tickets";

export const metadata: Metadata = { title: "ヘルプセンター" };

const loading = <p className="text-sm text-muted-foreground">読み込み中…</p>;

// searchParams は await せず Promise のまま渡す（Cache Components では Suspense の内側で読む）
export default function PortalPage({ searchParams }: PageProps<"/portal">) {
  return (
    <main>
      <section className="bg-foreground px-4 pt-14 pb-16 text-center text-background">
        <h1 className="text-3xl font-semibold">お困りのことを教えてください</h1>
        {/* 通常の GET フォーム。JS が無くても検索できる */}
        <form
          action="/portal"
          method="get"
          role="search"
          className="mx-auto mt-6 flex max-w-xl gap-1 rounded-lg bg-card p-1"
        >
          <Input
            name="q"
            type="search"
            maxLength={100}
            placeholder="例: パスワードを忘れた"
            aria-label="よくある質問を検索"
            className="border-0 bg-transparent text-foreground shadow-none focus-visible:ring-0"
          />
          <Button type="submit">検索</Button>
        </form>
      </section>

      <div className="mx-auto -mt-7 grid max-w-5xl gap-5 px-4 pb-12 lg:grid-cols-[1.2fr_1fr]">
        <section aria-labelledby="faq-title" className="rounded-lg border bg-card p-5">
          <h2 id="faq-title" className="mb-2 font-semibold">
            よくある質問
          </h2>
          <Suspense fallback={loading}>
            <FaqSection searchParams={searchParams} />
          </Suspense>
        </section>

        <section aria-labelledby="contact-title" className="rounded-lg border bg-card p-5">
          <h2 id="contact-title" className="mb-3 font-semibold">
            解決しない場合は問い合わせる
          </h2>
          <Suspense fallback={loading}>
            <ContactCard />
          </Suspense>
        </section>

        <section aria-labelledby="mine-title" className="rounded-lg border bg-card p-5 lg:col-span-2">
          <h2 id="mine-title" className="mb-2 font-semibold">
            あなたのチケット
          </h2>
          <Suspense fallback={loading}>
            <MyTickets />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
