"use client";

import { useActionState } from "react";
import { setupPasswordAction, type PasswordFormState } from "@/app/actions/password";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SetupPasswordForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState<PasswordFormState, FormData>(setupPasswordAction, {});
  return (
    <form action={formAction} className="mt-8 grid gap-4">
      <input type="hidden" name="token" value={token} />
      <div className="grid gap-1.5">
        <Label htmlFor="setup-password">新しいパスワード</Label>
        <Input id="setup-password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="setup-confirm">もう一度入力</Label>
        <Input id="setup-confirm" name="confirm" type="password" required minLength={10} maxLength={128} autoComplete="new-password" />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "設定中…" : "パスワードを設定してログイン"}
      </Button>
      <p role={state.error ? "alert" : "status"} className="text-sm text-destructive">
        {state.error ?? ""}
      </p>
    </form>
  );
}
