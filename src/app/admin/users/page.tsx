import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { Role } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/ticket-labels";
import { listAssignableStaff, listUsers, type UserFilter } from "@/lib/users";
import { UserActions } from "../_components/user-actions";
import { UserForm } from "../_components/user-form";

export const metadata: Metadata = { title: "ユーザー管理" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function UsersPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="h-full overflow-auto">
      <div className="mx-auto max-w-4xl px-4 py-8">
        <Link href="/admin" className="text-sm text-muted-foreground hover:text-foreground">
          ← チケットに戻る
        </Link>
        <h1 className="mt-2 text-xl font-semibold">ユーザー管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          管理者だけが使えます。停止したユーザーはログインできなくなります。
        </p>
        <Suspense fallback={<p className="mt-6 text-sm text-muted-foreground">読み込み中…</p>}>
          <UsersContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function UsersContent({ searchParams }: { searchParams: SearchParams }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const role = (["ADMIN", "AGENT", "REQUESTER"] as const).find((r) => r === one(params.role));
  const status = (["active", "disabled"] as const).find((s) => s === one(params.status));
  const filter: UserFilter = { q: one(params.q)?.slice(0, 100), role, status };

  const [users, staff] = await Promise.all([listUsers(filter), listAssignableStaff()]);

  return (
    <>
      <section aria-labelledby="new-user" className="mt-6 rounded-lg border bg-card p-5">
        <h2 id="new-user" className="mb-3 font-semibold">
          ユーザーを追加
        </h2>
        <UserForm />
      </section>

      <section aria-labelledby="user-list" className="mt-8">
        <h2 id="user-list" className="mb-3 font-semibold">
          ユーザー一覧
        </h2>
        <form className="mb-3 flex flex-wrap items-center gap-2 text-sm" role="search">
          <input name="q" defaultValue={filter.q} placeholder="名前・メールで検索" maxLength={100} className="h-9 w-56 rounded-md border border-input bg-transparent px-2" />
          <select name="role" defaultValue={role ?? ""} aria-label="役割で絞り込む" className="h-9 rounded-md border border-input bg-transparent px-2">
            <option value="">すべての役割</option>
            {(["ADMIN", "AGENT", "REQUESTER"] as const).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          <select name="status" defaultValue={status ?? ""} aria-label="状態で絞り込む" className="h-9 rounded-md border border-input bg-transparent px-2">
            <option value="">すべての状態</option>
            <option value="active">有効</option>
            <option value="disabled">停止中</option>
          </select>
          <button type="submit" className="h-9 rounded-md border px-3">
            絞り込む
          </button>
        </form>
        {users.length === 0 ? (
          <p className="text-sm text-muted-foreground">該当するユーザーはいません。</p>
        ) : (
          <ul className="grid gap-2">
            {users.map((u) => (
              <li key={u.id} className="rounded-lg border bg-card">
                <details>
                  <summary className="flex cursor-pointer items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1 truncate font-medium">{u.name}</span>
                    <span className="hidden truncate text-xs text-muted-foreground sm:inline">{u.email}</span>
                    <span className="text-xs text-muted-foreground">{ROLE_LABEL[u.role as Role]}</span>
                    {u.disabledAt && <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">停止中</span>}
                  </summary>
                  <div className="grid gap-4 border-t px-4 py-4">
                    <UserForm user={{ id: u.id, name: u.name, email: u.email }} />
                    <UserActions
                      user={{ id: u.id, name: u.name, role: u.role, disabled: u.disabledAt !== null }}
                      staff={staff}
                      isSelf={u.id === admin.id}
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        {users.length >= 100 && <p className="mt-2 text-xs text-muted-foreground">先頭100件を表示しています。検索で絞り込んでください。</p>}
      </section>
    </>
  );
}
