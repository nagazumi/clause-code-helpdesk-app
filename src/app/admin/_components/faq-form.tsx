"use client";

import { useActionState, useTransition } from "react";
import { deleteFaqAction, saveFaqAction, type FaqFormState } from "@/app/actions/faqs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Category } from "@/generated/prisma/client";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/ticket-labels";

export type FaqRow = {
  id: number;
  question: string;
  answer: string;
  category: Category;
  published: boolean;
  sortOrder: number;
};

/**
 * FAQ の追加（faq なし）と編集（faq あり）の共通フォーム。
 * フォームは送信後に自動でリセットされるため、エラー時に入力が消えないよう、
 * サーバーが返した values を defaultValue に使う。
 */
export function FaqForm({ faq }: { faq?: FaqRow }) {
  const [state, formAction, pending] = useActionState<FaqFormState, FormData>(saveFaqAction, {});
  const values = state.values;
  const idPrefix = `faq-${faq?.id ?? "new"}`;

  return (
    <form action={formAction} className="grid gap-3.5">
      {faq && <input type="hidden" name="id" value={faq.id} />}

      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-q`}>質問</Label>
        <Input
          id={`${idPrefix}-q`}
          name="question"
          required
          maxLength={200}
          defaultValue={values?.question ?? faq?.question ?? ""}
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-a`}>回答</Label>
        <Textarea
          id={`${idPrefix}-a`}
          name="answer"
          required
          rows={4}
          maxLength={2000}
          defaultValue={values?.answer ?? faq?.answer ?? ""}
        />
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-c`}>カテゴリ</Label>
          <Select name="category" defaultValue={values?.category ?? faq?.category ?? "OTHER"}>
            <SelectTrigger id={`${idPrefix}-c`} className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((category) => (
                <SelectItem key={category} value={category}>
                  {CATEGORY_LABEL[category]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-s`}>表示順（小さい順）</Label>
          <Input
            id={`${idPrefix}-s`}
            name="sortOrder"
            type="number"
            min={0}
            max={9999}
            className="w-28"
            defaultValue={values?.sortOrder ?? String(faq?.sortOrder ?? 0)}
          />
        </div>

        <label className="flex items-center gap-2 pb-1.5 text-sm">
          <input
            type="checkbox"
            name="published"
            className="size-4 accent-primary"
            defaultChecked={values ? values.published : (faq?.published ?? true)}
          />
          ポータルに公開する
        </label>
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "保存中…" : faq ? "変更を保存" : "FAQ を追加"}
        </Button>
        {faq && <DeleteButton id={faq.id} />}
        <p
          role={state.error ? "alert" : "status"}
          className={state.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {state.error ?? (state.ok ? (faq ? "保存しました。" : "追加しました。") : "")}
        </p>
      </div>
    </form>
  );
}

function DeleteButton({ id }: { id: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      className="text-destructive hover:text-destructive"
      onClick={() => {
        if (window.confirm("この FAQ を削除します。元に戻せません。")) {
          startTransition(() => deleteFaqAction(id));
        }
      }}
    >
      削除
    </Button>
  );
}
