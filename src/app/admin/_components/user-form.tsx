"use client";

import { useActionState } from "react";
import { saveUserAction, type UserFormState } from "@/app/actions/users";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLE_LABEL } from "@/lib/ticket-labels";

export type UserRow = { id: number; name: string; email: string };

const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * ユーザーの追加（user なし。役割を選べる）と編集（user あり。名前とメールだけ）の共通フォーム。
 * 役割の変更は、付け替えの確認が要るので行の操作（UserActions）で行う。
 */
export function UserForm({ user }: { user?: UserRow }) {
  const [state, formAction, pending] = useActionState<UserFormState, FormData>(saveUserAction, {});
  const values = state.values;
  const idPrefix = `user-${user?.id ?? "new"}`;

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      {user && <input type="hidden" name="id" value={user.id} />}
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-name`}>名前</Label>
        <Input id={`${idPrefix}-name`} name="name" required maxLength={100} className="w-48" defaultValue={values?.name ?? user?.name ?? ""} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-email`}>メールアドレス</Label>
        <Input id={`${idPrefix}-email`} name="email" type="email" required maxLength={254} className="w-64" defaultValue={values?.email ?? user?.email ?? ""} />
      </div>
      {!user && (
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-role`}>役割</Label>
          <select id={`${idPrefix}-role`} name="role" className={selectClass} defaultValue={values?.role ?? "AGENT"}>
            {(["AGENT", "ADMIN", "REQUESTER"] as const).map((role) => (
              <option key={role} value={role}>
                {ROLE_LABEL[role]}
              </option>
            ))}
          </select>
        </div>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "保存中…" : user ? "変更を保存" : "ユーザーを追加"}
      </Button>
      <p role={state.error ? "alert" : "status"} className={state.error ? "w-full text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {state.error ?? (state.ok ? (user ? "保存しました。" : "追加しました。") : "")}
      </p>
    </form>
  );
}
