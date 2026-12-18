"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm() {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(loginAction, {});
  return (
    <form action={formAction} className="mt-8 grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="login-email">メールアドレス</Label>
        <Input id="login-email" name="email" type="email" required autoComplete="username" maxLength={254} defaultValue={state.email ?? ""} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="login-password">パスワード</Label>
        <Input id="login-password" name="password" type="password" required autoComplete="current-password" maxLength={256} />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "ログイン中…" : "ログイン"}
      </Button>
      <p role={state.error ? "alert" : "status"} className="text-sm text-destructive">
        {state.error ?? ""}
      </p>
    </form>
  );
}
