"use client";

import { useState, useTransition } from "react";
import { portalReplyAction } from "@/app/actions/portal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function PortalReplyForm({ ticketId, resolved }: { ticketId: number; resolved: boolean }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    const data = new FormData();
    data.set("ticketId", String(ticketId));
    data.set("body", body);
    startTransition(async () => {
      const result = await portalReplyAction(data);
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
      className="mt-5 rounded-lg border bg-card"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        aria-label="返信"
        placeholder="担当者への返信を入力"
        disabled={pending}
        className="min-h-24 resize-y rounded-none border-0 bg-transparent px-3.5 py-3 shadow-none focus-visible:ring-0"
      />
      <div className="flex items-center gap-3 border-t px-3 py-2.5">
        <p
          role={error ? "alert" : undefined}
          className={error ? "flex-1 text-xs text-destructive" : "flex-1 text-xs text-muted-foreground"}
        >
          {error ?? (resolved ? "返信すると、対応を再開します。" : "返信は担当者に通知されます。")}
        </p>
        <Button type="submit" disabled={pending || body.trim() === ""}>
          {pending ? "送信中…" : "返信を送信"}
        </Button>
      </div>
    </form>
  );
}
