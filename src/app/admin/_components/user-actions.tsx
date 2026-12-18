"use client";

import { useState, useTransition } from "react";
import { changeUserRoleAction, setUserDisabledAction } from "@/app/actions/users";
import { Button } from "@/components/ui/button";
import type { Role } from "@/generated/prisma/client";
import { ROLE_LABEL } from "@/lib/ticket-labels";

export type StaffOption = { id: number; name: string };

const selectClass =
  "h-8 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** 役割の変更と、停止・再開。スタッフが担当チケットを持つときは、付け替え先を選ぶ */
export function UserActions({
  user,
  staff,
  isSelf,
}: {
  user: { id: number; name: string; role: Role; disabled: boolean };
  staff: StaffOption[];
  isSelf: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [reassign, setReassign] = useState("");
  const [role, setRole] = useState<Role>(user.role);

  if (isSelf) return <span className="text-xs text-muted-foreground">自分自身は変更できません</span>;

  const run = (action: () => Promise<{ error?: string }>) =>
    startTransition(async () => {
      setError("");
      const result = await action();
      if (result.error) setError(result.error);
      else setReassign("");
    });
  const targets = staff.filter((s) => s.id !== user.id);
  const isStaffUser = user.role !== "REQUESTER";

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="役割" className={selectClass} value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {(["ADMIN", "AGENT", "REQUESTER"] as const).map((r) => (
            <option key={r} value={r} disabled={user.role === "REQUESTER" && r !== "REQUESTER"}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending || role === user.role}
          onClick={() => {
            if (window.confirm(`${user.name}さんの役割を「${ROLE_LABEL[role]}」に変更します。`)) {
              run(() => changeUserRoleAction(user.id, role, reassign));
            }
          }}
        >
          役割を変更
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          className={user.disabled ? "" : "text-destructive hover:text-destructive"}
          onClick={() => {
            const message = user.disabled ? `${user.name}さんを再開します。` : `${user.name}さんを停止します。ログインできなくなります。`;
            if (window.confirm(message)) run(() => setUserDisabledAction(user.id, !user.disabled, reassign));
          }}
        >
          {user.disabled ? "再開" : "停止"}
        </Button>
      </div>
      {isStaffUser && !user.disabled && (
        <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          未解決の担当チケットの付け替え先（停止・降格のとき）
          <select aria-label="付け替え先" className={selectClass} value={reassign} onChange={(e) => setReassign(e.target.value)}>
            <option value="">選ばない（担当があると拒否）</option>
            <option value="none">未割り当てにする</option>
            {targets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
