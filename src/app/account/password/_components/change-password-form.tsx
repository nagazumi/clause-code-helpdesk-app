"use client";

import { useActionState } from "react";
import { changePasswordAction, type PasswordFormState } from "@/app/actions/password";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState<PasswordFormState, FormData>(changePasswordAction, {});
  return (
    <form action={formAction} className="mt-8 grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="pw-current">現在のパスワード</Label>
        <Input id="pw-current" name="current" type="password" required maxLength={256} autoComplete="current-password" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="pw-new">新しいパスワード</Label>
        <Input id="pw-new" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="pw-confirm">もう一度入力</Label>
        <Input id="pw-confirm" name="confirm" type="password" required minLength={10} maxLength={128} autoComplete="new-password" />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "変更中…" : "パスワードを変更"}
      </Button>
      {state.ok ? (
        <p role="status" className="text-sm text-green-700">
          パスワードを変更しました。
        </p>
      ) : (
        <p role={state.error ? "alert" : "status"} className="text-sm text-destructive">
          {state.error ?? ""}
        </p>
      )}
    </form>
  );
}
