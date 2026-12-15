"use client";

import { useActionState } from "react";
import { createTicketAction, type NewTicketState } from "@/app/actions/portal";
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
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/ticket-labels";

export function NewTicketForm() {
  const [state, formAction, pending] = useActionState<NewTicketState, FormData>(
    createTicketAction,
    {},
  );
  const values = state.values;

  return (
    // 成功すると Server Action が作成したチケットのページへ移動する。
    // 失敗時はフォームが自動リセットされるので、サーバーが返した入力内容を defaultValue に使う
    <form action={formAction} className="grid gap-3.5">
      <div className="grid gap-1.5">
        <Label htmlFor="new-subject">件名</Label>
        <Input
          id="new-subject"
          name="subject"
          required
          maxLength={100}
          placeholder="例: ログインできない"
          defaultValue={values?.subject ?? ""}
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="new-category">カテゴリ</Label>
        <Select name="category" defaultValue={values?.category || "OTHER"}>
          <SelectTrigger id="new-category" className="w-full">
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
        <Label htmlFor="new-description">内容</Label>
        <Textarea
          id="new-description"
          name="description"
          required
          rows={5}
          maxLength={5000}
          placeholder="いつ、何をしたら、どうなったかを具体的に書いてください"
          defaultValue={values?.description ?? ""}
        />
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "作成中…" : "チケットを作成"}
      </Button>
    </form>
  );
}
