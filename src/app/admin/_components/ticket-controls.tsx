"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { changeTicketAction } from "@/app/actions/tickets";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Priority, TicketStatus } from "@/generated/prisma/client";
import {
  PRIORITIES,
  PRIORITY_BAR,
  PRIORITY_LABEL,
  STATUSES,
  STATUS_LABEL,
} from "@/lib/ticket-labels";
import { cn } from "@/lib/utils";

type Values = { status: TicketStatus; priority: Priority; assignee: string };

const UNASSIGNED = "none";

/** ステータス・優先度・担当者の変更。選んだ瞬間に画面へ反映し、サーバーの結果で確定する */
export function TicketControls({
  ticketId,
  status,
  priority,
  assigneeId,
  staff,
}: {
  ticketId: number;
  status: TicketStatus;
  priority: Priority;
  assigneeId: number | null;
  staff: { id: number; name: string }[];
}) {
  const uid = useId(); // 画面幅によって2か所に置かれるので、id が重ならないようにする
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [values, setOptimistic] = useOptimistic(
    { status, priority, assignee: assigneeId === null ? UNASSIGNED : String(assigneeId) } as Values,
    (current, patch: Partial<Values>) => ({ ...current, ...patch }),
  );

  function change(field: keyof Values, value: string) {
    startTransition(async () => {
      setOptimistic({ [field]: value });
      const result = await changeTicketAction(ticketId, field, value);
      setError(result.ok ? null : result.error); // 失敗時は楽観的な表示が元の値に戻る
    });
  }

  return (
    <div className="grid gap-3.5">
      <Field id={`${uid}-status`} label="ステータス">
        <Select value={values.status} onValueChange={(v) => change("status", v)}>
          <SelectTrigger id={`${uid}-status`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field id={`${uid}-priority`} label="優先度">
        <Select value={values.priority} onValueChange={(v) => change("priority", v)}>
          <SelectTrigger id={`${uid}-priority`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRIORITIES.map((p) => (
              <SelectItem key={p} value={p}>
                <span className={cn("size-2 rounded-full", PRIORITY_BAR[p])} aria-hidden />
                {PRIORITY_LABEL[p]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field id={`${uid}-assignee`} label="担当者">
        <Select value={values.assignee} onValueChange={(v) => change("assignee", v)}>
          <SelectTrigger id={`${uid}-assignee`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {staff.map((member) => (
              <SelectItem key={member.id} value={String(member.id)}>
                {member.name}
              </SelectItem>
            ))}
            <SelectItem value={UNASSIGNED}>未割り当て</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}
