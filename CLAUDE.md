# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

ヘルプデスクアプリ（POC）。スタッフ向けのチケット管理画面（`/admin`）と、利用者向けのポータル（`/portal`）の2つを持つ。Next.js 16（App Router）/ TypeScript / Tailwind v4 / shadcn/ui / Prisma 7 / PostgreSQL 17（Docker）。画面の見た目は `mocks/a-inbox.html`（案A）が元になっている。

## Next.js のバージョンに関する注意

このプロジェクトは **Next.js 16** で、`cacheComponents: true` と `partialPrefetching: true` を有効にしている（`next.config.ts`）。古い Next.js とは API が異なるため、見慣れない API を使う前に `node_modules/next/dist/docs/` の同梱ドキュメントを読むこと。`AGENTS.md` は `next dev` が自動で書き直すので、マーカーで囲まれたブロックは手で編集しない。

## コマンド

```bash
npm run db:up        # docker compose で PostgreSQL 17 を起動（ホスト側ポートは 5433）。healthy になるまで待つので、直後に db:migrate / db:seed を続けてよい
npm run db:migrate   # prisma migrate dev。スキーマ変更はここで適用・生成する
npm run db:seed      # 初期データを入れ直す（全テーブルを削除してから作る。ユーザー ID も振り直される）
npm run db:reset     # DB を作り直す（データが全て消える）
npm run db:studio    # Prisma Studio
npm run db:down      # DB を停止
npm run dev          # http://localhost:3000
npm run build        # 本番ビルド
npm run lint         # eslint
npm test             # vitest run（テスト用 DB helpdesk_test を自動で作り、マイグレーションを当てて実行する。Docker の DB が起動していること）
npm run test:watch   # テストを監視しながら実行
npm run test:coverage # カバレッジ付きで実行（src/lib が対象。coverage/ に html と lcov.info が出る。git 管理外）
npx tsc --noEmit     # 型チェック（初回は先に `npx next typegen` で LayoutProps などの型を生成する）
```

テストは Vitest 5（Node 24.15 以上が必要）。`tests/` に置き、DB を使うテストは開発用 DB と同じコンテナ内の別 DB `helpdesk_test` を使う。接続先は `.env.test` の `TEST_DATABASE_URL`（`DATABASE_URL` は使わない）で、DB 名が `_test` で終わらないと `tests/support/db-guard.ts` が実行を止める。各テストの前に全テーブルを空にする（`_prisma_migrations` を除く）。画面の確認はブラウザ操作と、`docker exec helpdesk-postgres psql -U helpdesk -d helpdesk` での DB 確認も併用する。

`.env.local`（gitignore 済み）に `DATABASE_URL` と `SESSION_SECRET`（32 文字以上）が要る。ひな形は `.env.example`。

## 画面

| パス | 内容 | 入れる人 |
|---|---|---|
| `/login` | ユーザーを選ぶだけの簡易ログイン（パスワードなし） | 誰でも |
| `/admin`、`/admin/tickets/[id]` | 3ペインのチケット管理。絞り込みは `?view=&status=&q=` | スタッフ（ADMIN / AGENT） |
| `/admin/faqs` | FAQ の追加・編集・公開切替・削除 | スタッフ |
| `/portal` | FAQ 検索、問い合わせフォーム、自分のチケット一覧 | 誰でも（問い合わせとチケットはログイン必須） |
| `/portal/tickets/[id]` | 自分のチケットの進捗・会話・返信 | 依頼者本人 |

`/` は `/portal` へリダイレクトする。

## アーキテクチャ

データの流れは「Server Component で読む → Server Action で書く → `refresh()` で再描画」。

- **DB 層は Prisma 7：** `src/lib/prisma.ts` が `PrismaClient` を1つだけ持つ（`@prisma/adapter-pg` 経由。開発時は `globalThis` にキャッシュ）。`server-only` を import しているので Client Component から import してはいけない。クライアントは `src/generated/prisma/` に生成され（gitignore 済み。`npm install` の `postinstall` で生成）、import は `@/generated/prisma/client`（末尾の `/client` が必要）。
- **Prisma のバージョンは 7.10.1 に固定している：** npm の `latest` タグが 8.0 の RC を指しているため。`prisma` / `@prisma/client` / `@prisma/adapter-pg` は3つとも同じ版に揃えること。
- **DB の URL は `prisma.config.ts` にある：** `schema.prisma` には書かない。Prisma CLI は `.env.local` を自動では読まないので、設定ファイルで `dotenv` に `.env.local` を読ませている。
- **データ層は `src/lib/` に置く：** `tickets.ts`（スタッフ向けの取得）、`ticket-mutations.ts`（スタッフ向けの更新）、`portal.ts`（利用者向け）、`faqs.ts`、`notifications.ts`。画面は Prisma を直接呼ばず、ここを経由する。
- **`lib/` の補助ファイル：** `ticket-filter.ts` は URL の `?view=&status=&q=` を検証して `TicketFilter` にする（`parseFilter`）／URL に戻す（`filterToQuery`）。不正な値は既定値（`view=mine`）に戻る。`ticket-id.ts` の `parseTicketId` は URL の id を検証し、不正なら 404 にする（`/admin/tickets/[id]` と `/portal/tickets/[id]` で使う）。
- **会話・内部メモ・履歴は `ticket_events` 1テーブル：** `type`（`CREATED` / `REPLY` / `NOTE` / `STATUS_CHANGE` / `PRIORITY_CHANGE` / `ASSIGNEE_CHANGE`）で見せ方を振り分ける。変更履歴の `meta` は `{ from, to }`（担当者の変更だけは名前）。
- **ステータス等の変更は、チケット更新・履歴・通知を同じトランザクションで書く**（`ticket-mutations.ts`）。通知は自分宛だけを操作できる（`updateMany` の `where` に `userId` を入れている）。

### 認証と認可

- セッションは cookie `helpdesk_session` に `"<userId>.<HMAC 署名>"` を入れる簡易方式（`src/lib/session.ts`）。署名があるので userId を書き換えてもなりすませない。再 seed するとユーザー ID が変わるので、古い cookie は無効になって `/login` に戻される（正しい挙動）。
- `src/lib/auth.ts` の `requireStaff()` / `requireUser()` で認可する。**画面だけでなく、データを触る関数の先頭でも必ず呼ぶ**（Server Action は直接呼ばれうるため）。`lib/tickets.ts` と `lib/ticket-mutations.ts` は全関数がそうしている。
- Server Action（`src/app/actions/`）は引数を信用せず、形（id の範囲・enum の値・文字数）を検証してから `lib/` に渡す。
- Server Action と呼ぶ先の対応：`tickets.ts` → `lib/ticket-mutations.ts`（スタッフ）、`portal.ts` → `lib/portal.ts`（利用者）、`faqs.ts` → `lib/faqs.ts`、`notifications.ts` → `lib/notifications.ts`。`auth.ts`（ログイン・ログアウト）だけは `lib/session.ts` と `prisma` を使う。

### 内部情報を利用者に見せない（最重要）

内部メモ（`NOTE`）・優先度や担当者の変更履歴・期限は、利用者に絶対に見せない。`lib/portal.ts` は **クエリの時点で** `REPLY` と `STATUS_CHANGE` だけを選び、依頼者本人のチケットだけを返す。画面で隠すのではなく、そもそも取得しない。ポータルに表示項目を足すときは、`select` / `where` を見直し、サーバーが返す HTML に内部情報が含まれないことを確認する（過去に、内部メモの本文・「優先度」「緊急」・`NOTE` などの語が出力に 0 件であることを curl + grep で確かめた）。

### Cache Components の作法

- cookie や DB を読むコンポーネント（`getCurrentUser()` / `requireStaff()` / Prisma を使うもの）は、呼び出し側で `<Suspense>` で囲む。無いとビルドが失敗する。
- `searchParams` と `params` は `page.tsx` で await せず、Promise のまま子コンポーネントに渡して、Suspense の内側で await する。
- `Date.now()` をコンポーネント内で直接呼ぶと lint（`react-hooks/purity`）に怒られる。相対時間は `formatRelative()`（`lib/ticket-labels.ts`）を使う。
- 存在しない id（`/admin/tickets/999` など）は 404 の画面になるが、ストリーミングのため HTTP ステータスは 200 のまま。
- `refresh()`（`next/cache`）は Server Action の中でだけ呼べる。更新後の再描画に使う。

### UI

- 配色は案Aのトークンを `src/app/globals.css` の `:root` に置いている。優先度の4色（`priority-urgent` など）と内部メモの黄色（`note` / `note-border`）は Tailwind のクラスとして使える。Tailwind は完成したクラス名しか拾わないので、色のクラスは文字列を組み立てずに `lib/ticket-labels.ts` のように全て書く。
- shadcn/ui の部品は `npx shadcn@latest add <name>` で足す。この版の shadcn は `cn` を npm の `cn` パッケージ（公式）から import する。`src/lib/utils.ts` も同じものを再エクスポートしている。
- フォームは送信後に自動でリセットされる。エラー時に入力が消えないよう、サーバーが返した入力値を `defaultValue` に使っている（`faq-form.tsx`、`new-ticket-form.tsx`）。
- 狭い画面（スマホ）では、`/admin` は一覧と詳細を切り替えて表示し、変更欄（ステータス等）は詳細の上に出る。ヘッダーのリンクは短い表記にして折り返さないようにしている。

## スキーマ変更

- `prisma/schema.prisma` を編集して `npm run db:migrate`（`--name` で名前を付ける）。適用済みのマイグレーションは編集しない。
- 列挙値（ステータスなど）を足したら、`src/lib/ticket-labels.ts` のラベルと配列も揃える。
- 入力の文字数制限は、アプリ側（`lib/faqs.ts` の `MAX_QUESTION` など）で検証している。DB の列には長さ制限がない。

## 開発ルール（TDD は必須）

機能の追加・バグ修正は、**テスト駆動開発（TDD）で行う。必須であり、省略しない。**

1. **Red：** 先に失敗するテストを書き、実行して、意図した理由で失敗することを確認する。
2. **Green：** そのテストを通す最小限の実装を書く。
3. **Refactor：** テストが通ったまま、重複や構造を整える。

- 実装を先に書いてからテストを後付けしない。バグ修正は、まずバグを再現する失敗テストを書く。
- コミットする前に、テストが全て通っていることを確認する。失敗したままのテストを残さない・スキップしない。
- 「内部情報を利用者に見せない」「認可（`requireStaff()` / `requireUser()`）」「Server Action の入力検証」は、この POC で最も壊したくない部分なので、変更のたびに対応するテストを先に書く（内部メモ・優先度・期限がポータルの取得結果に含まれないこと、権限のない呼び出しが拒否されること、など）。
- **テストの書き方：** ログイン状態は `tests/support/session.ts` の `loginAs(user)` で作る（本物の `lib/session.ts` を使い、モックするのは `next/headers` と `next/cache` だけ）。リダイレクトと 404 は `expectRedirect()` / `expectNotFound()` で確かめる。ユーザーは `tests/support/factories.ts` の `createUser()` で作る。async の Server Component は Vitest で描画できないので、画面の HTML に内部情報が出ないことの確認は引き続き curl + grep で行い、自動テストでは `lib/` の戻り値を確かめる。

## 開発ルール（CI）

`.github/workflows/ci.yml` が、PR と `main` への push で `npm ci` → `npm run lint` → `npx next typegen` + `npx tsc --noEmit` → `npm run build` を実行する。ビルドは DB に接続しないので、CI にはダミーの `DATABASE_URL` / `SESSION_SECRET` だけを渡している。続けて `npm run test:coverage` を実行し、`coverage/` を Artifact（14日保持）として保存する（CI の postgres service の `helpdesk_test` に、`TEST_DATABASE_URL` で接続する）。ジョブ名 `lint / typecheck / build` は `main` のブランチ保護の必須チェック名なので変えない。

## 開発ルール（ブランチ名）

作業ブランチは `<種類>/<内容>` の形で、`main` から切る。内容は英小文字とハイフンで短く書く。

| 種類 | 使う場面 | 例 |
|---|---|---|
| `feature/` | **機能追加のみ** | `feature/user-admin` |
| `fix/` | バグ修正 | `fix/notification-leak` |
| `test/` | テストだけの追加・修正 | `test/invariants` |
| `docs/` | ドキュメントだけの変更 | `docs/update-claude-md` |
| `chore/` | 環境・設定・依存・CI などの整備 | `chore/test-setup` |

## 開発ルール（フック）

`.claude/settings.json` のフックが次を止める。`main` / `master` / `develop` 上でのファイル編集とコミット（作業ブランチで行う）、`rm -rf`、force push、`DROP TABLE`。コミットは `/commit`、CHANGELOG への追記は `/changelog` を使う。

`main` 上でも `npm run dev` での起動・動作確認・DB の seed は問題なく行える（止められるのはファイルの編集とコミットだけ）。修正が必要になったら、先に `git switch -c <作業ブランチ名>` で作業ブランチを作ってから編集する。
