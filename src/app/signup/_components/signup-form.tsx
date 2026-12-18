"use client";

import { useActionState } from "react";
import { signupAction, type SignupState } from "@/app/actions/signup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SignupForm() {
  const [state, formAction, pending] = useActionState<SignupState, FormData>(signupAction, {});
  return (
    <form action={formAction} className="mt-8 grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="signup-name">お名前</Label>
        <Input id="signup-name" name="name" required maxLength={100} autoComplete="name" defaultValue={state.values?.name ?? ""} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="signup-email">メールアドレス</Label>
        <Input id="signup-email" name="email" type="email" required maxLength={254} autoComplete="username" defaultValue={state.values?.email ?? ""} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="signup-password">パスワード</Label>
        <Input id="signup-password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="signup-confirm">もう一度入力</Label>
        <Input id="signup-confirm" name="confirm" type="password" required minLength={10} maxLength={128} autoComplete="new-password" />
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "登録中…" : "登録する"}
      </Button>
      <p role={state.error ? "alert" : "status"} className="text-sm text-destructive">
        {state.error ?? ""}
      </p>
    </form>
  );
}
