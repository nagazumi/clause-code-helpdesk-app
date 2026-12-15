import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listAllFaqs } from "@/lib/faqs";
import { CATEGORY_LABEL } from "@/lib/ticket-labels";
import { FaqForm } from "../_components/faq-form";

export const metadata: Metadata = { title: "FAQ 管理" };

export default function FaqAdminPage() {
  return (
    <main className="h-full overflow-auto">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Link href="/admin" className="text-sm text-muted-foreground hover:text-foreground">
          ← チケットに戻る
        </Link>
        <h1 className="mt-2 text-xl font-semibold">FAQ 管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          公開した FAQ は、ポータルの「よくある質問」に表示されます。
        </p>

        <section aria-labelledby="new-faq" className="mt-6 rounded-lg border bg-card p-5">
          <h2 id="new-faq" className="mb-3 font-semibold">
            FAQ を追加
          </h2>
          <FaqForm />
        </section>

        <section aria-labelledby="faq-list" className="mt-8">
          <h2 id="faq-list" className="mb-3 font-semibold">
            登録済みの FAQ
          </h2>
          <Suspense fallback={<p className="text-sm text-muted-foreground">読み込み中…</p>}>
            <FaqList />
          </Suspense>
        </section>
      </div>
    </main>
  );
}

async function FaqList() {
  const faqs = await listAllFaqs();
  if (faqs.length === 0) {
    return <p className="text-sm text-muted-foreground">FAQ はまだありません。上のフォームから追加してください。</p>;
  }
  return (
    <ul className="grid gap-2">
      {faqs.map((faq) => (
        <li key={faq.id} className="rounded-lg border bg-card">
          <details>
            <summary className="flex cursor-pointer items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1 truncate font-medium">{faq.question}</span>
              <span className="text-xs text-muted-foreground">{CATEGORY_LABEL[faq.category]}</span>
              <span
                className={
                  faq.published
                    ? "rounded-full bg-accent px-2 text-xs text-accent-foreground"
                    : "rounded-full bg-muted px-2 text-xs text-muted-foreground"
                }
              >
                {faq.published ? "公開中" : "非公開"}
              </span>
            </summary>
            <div className="border-t px-4 py-4">
              <FaqForm faq={faq} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
