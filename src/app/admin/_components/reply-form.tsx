"use client";

import { useState, useTransition } from "react";
import { postMessageAction } from "@/app/actions/tickets";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Kind = "reply" | "note";

/**
 * 返信（利用者に届く）と内部メモ（スタッフだけ）を同じ入力欄のタブで切り替える。
 * 取り違えを防ぐため、メモのときは背景を黄色にし、宛先の説明文も切り替える。
 */
export function ReplyForm({ ticketId, requesterName }: { ticketId: number; requesterName: string }) {
  const [kind, setKind] = useState<Kind>("reply");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const isNote = kind === "note";

  function submit() {
    const data = new FormData();
    data.set("ticketId", String(ticketId));
    data.set("kind", kind);
    data.set("body", body);
    startTransition(async () => {
      const result = await postMessageAction(data);
      if (result.ok) {
        setBody("");
        setError(null);
      } else {
        setError(result.error); // 失敗しても入力内容は残す
      }
    });
  }

  return (
    <form
      className={cn(
        "mt-5 max-w-2xl rounded-lg border",
        isNote ? "border-note-border bg-note" : "bg-card",
      )}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Tabs value={kind} onValueChange={(value) => setKind(value as Kind)}>
        <TabsList variant="line" className="h-auto w-full justify-start border-b px-2">
          <TabsTrigger value="reply">返信（利用者に送信）</TabsTrigger>
          <TabsTrigger value="note">内部メモ（スタッフのみ）</TabsTrigger>
        </TabsList>
      </Tabs>

      <Textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        aria-label={isNote ? "内部メモ" : "返信"}
        placeholder={isNote ? "チーム内だけに表示されます" : `${requesterName}さんへの返信を入力`}
        className="min-h-24 resize-y rounded-none border-0 bg-transparent px-3.5 py-3 shadow-none focus-visible:ring-0"
        disabled={pending}
      />

      <div className="flex items-center gap-3 px-3 pb-2.5">
        <p
          className={cn("flex-1 text-xs", error ? "text-destructive" : "text-muted-foreground")}
          role={error ? "alert" : undefined}
        >
          {error ?? (isNote ? "利用者には表示されず、通知も届きません。" : `${requesterName}さんに通知されます。`)}
        </p>
        <Button type="submit" disabled={pending || body.trim() === ""}>
          {pending ? "送信中…" : isNote ? "メモを保存" : "返信を送信"}
        </Button>
      </div>
    </form>
  );
}
