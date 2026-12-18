import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { loginAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "ログイン" };

const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "管理者",
  AGENT: "担当者",
  REQUESTER: "利用者",
};

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <h1 className="text-xl font-semibold">ログインするユーザーを選んでください</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        開発用の簡易ログインです。パスワードは不要です。
      </p>
      <Suspense fallback={<p className="mt-8 text-sm text-muted-foreground">読み込み中…</p>}>
        <UserPicker />
      </Suspense>
    </main>
  );
}

async function UserPicker() {
  await connection();
  const users = await prisma.user.findMany({ where: { disabledAt: null }, orderBy: { id: "asc" } });
  const groups = [
    { title: "スタッフ画面に入る", users: users.filter((u) => u.role !== "REQUESTER") },
    { title: "ポータルに入る（利用者）", users: users.filter((u) => u.role === "REQUESTER") },
  ];

  return (
    <div className="mt-8 grid gap-8">
      {groups.map((group) => (
        <section key={group.title}>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">{group.title}</h2>
          <ul className="grid gap-2">
            {group.users.map((user) => (
              <li key={user.id}>
                <form action={loginAction}>
                  <input type="hidden" name="userId" value={user.id} />
                  <Button
                    type="submit"
                    variant="outline"
                    className="h-auto w-full justify-between bg-card px-4 py-3"
                  >
                    <span>{user.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {ROLE_LABEL[user.role]}
                    </span>
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
