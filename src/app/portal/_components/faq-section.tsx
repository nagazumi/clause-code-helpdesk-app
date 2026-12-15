import Link from "next/link";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { listPublishedFaqs } from "@/lib/faqs";

export async function FaqSection({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 100) || undefined;
  const faqs = await listPublishedFaqs(q);

  return (
    <>
      {q && (
        <p className="mb-1 text-sm text-muted-foreground">
          「{q}」の検索結果 {faqs.length}件{" "}
          <Link href="/portal" className="text-primary hover:underline">
            クリア
          </Link>
        </p>
      )}
      {faqs.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">
          {q
            ? "該当する質問が見つかりませんでした。別のキーワードで探すか、右のフォームから問い合わせてください。"
            : "公開中の質問はまだありません。"}
        </p>
      ) : (
        <Accordion type="single" collapsible>
          {faqs.map((faq) => (
            <AccordionItem key={faq.id} value={String(faq.id)}>
              <AccordionTrigger>{faq.question}</AccordionTrigger>
              <AccordionContent className="whitespace-pre-wrap text-muted-foreground">
                {faq.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </>
  );
}
