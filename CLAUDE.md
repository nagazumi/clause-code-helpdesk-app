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
npm run admin:create -- --email … --name …   # 最初の管理者を作り、招待リンクを表示
npm run dev          # http://localhost:3000
npm run build        # 本番ビルド
npm run lint         # eslint
npm test             # vitest run（テスト用 DB helpdesk_test を自動で作り、マイグレーションを当てて実行する。Docker の DB が起動していること）
npm run test:watch   # テストを監視しながら実行
npm run test:coverage # カバレッジ付きで実行（src/lib が対象。coverage/ に html と lcov.info が出る。git 管理外）
npx tsc --noEmit     # 型チェック（初回は先に `npx next typegen` で LayoutProps などの型を生成する）
```

テストは Vitest 5（Node 24.15 以上が必要）。`tests/` に置き、DB を使うテストは開発用 DB と同じコンテナ内の別 DB `helpdesk_test` を使う。接続先は `.env.test` の `TEST_DATABASE_URL`（`DATABASE_URL` は使わない）で、DB 名が `_test` で終わらないと `tests/support/db-guard.ts` が実行を止める。各テストの前に全テーブルを空にする（`_prisma_migrations` を除く）。画面の確認はブラウザ操作と、`docker exec helpdesk-postgres psql -U helpdesk -d helpdesk` での DB 確認も併用する。

`.env.local`（gitignore 済み）に `DATABASE_URL` が要る。ひな形は `.env.example`。任意の `LOGIN_THROTTLE_PEPPER` は、制限のキー（メール・IP のハッシュ）に混ぜる秘密で、未設定でも動く（ADR-0008。本番では設定する）。seed の開発用ユーザーは全員同じパスワード（README 参照）。

## 画面

| パス | 内容 | 入れる人 |
|---|---|---|
| `/login` | メールアドレスとパスワードでログイン（ADR-0006） | 誰でも |
| `/admin`、`/admin/tickets/[id]` | 3ペインのチケット管理。絞り込みは `?view=&status=&q=` | スタッフ（ADMIN / AGENT） |
| `/signup` | 利用者の自己登録（`ALLOW_SIGNUP=1` のときだけ。閉じていれば 404。ADR-0009） | 誰でも |
| `/setup-password?token=` | 招待・リセットのリンクでパスワードを設定する（GET では消費しない。ADR-0007） | 誰でも（有効なリンクが要る） |
| `/account/password` | 本人のパスワード変更（現在のパスワードが要る） | ログイン中の全員 |
| `/admin/faqs` | FAQ の追加・編集・公開切替・削除 | スタッフ |
| `/admin/users` | ユーザーの追加・編集・役割変更・停止/再開。`?q=&role=&status=` | 管理者（ADMIN）のみ |
| `/portal` | FAQ 検索、問い合わせフォーム、自分のチケット一覧 | 誰でも（問い合わせとチケットはログイン必須） |
| `/portal/tickets/[id]` | 自分のチケットの進捗・会話・返信 | 依頼者本人 |

`/` は `/portal` へリダイレクトする。

## アーキテクチャ

データの流れは「Server Component で読む → Server Action で書く → `refresh()` で再描画」。

- **DB 層は Prisma 7：** `src/lib/prisma.ts` が `PrismaClient` を1つだけ持つ（`@prisma/adapter-pg` 経由。開発時は `globalThis` にキャッシュ）。`server-only` を import しているので Client Component から import してはいけない。クライアントは `src/generated/prisma/` に生成され（gitignore 済み。`npm install` の `postinstall` で生成）、import は `@/generated/prisma/client`（末尾の `/client` が必要）。
- **Prisma のバージョンは 7.10.1 に固定している：** npm の `latest` タグが 8.0 の RC を指しているため。`prisma` / `@prisma/client` / `@prisma/adapter-pg` は3つとも同じ版に揃えること。
- **DB の URL は `prisma.config.ts` にある：** `schema.prisma` には書かない。Prisma CLI は `.env.local` を自動では読まないので、設定ファイルで `dotenv` に `.env.local` を読ませている。
- **データ層は `src/lib/` に置く：** `users.ts`（ユーザー管理・リンクの発行・昇格。管理者のみ。ADR-0005、ADR-0007）、`password-setup.ts`（リンクでのパスワード設定・本人の変更）、`signup.ts`（自己登録。`signup-config.ts` の `isSignupAllowed()` で開閉）、`rate-limit.ts`（窓つきの回数制限。`login_throttles` を流用。登録・起票の上限）、`throttle.ts`（制限のキー）、`request-ip.ts`（信頼するプロキシの IP）、`auth-tokens.ts` / `token.ts` / `app-origin.ts`（トークンの発行・SHA-256・リンクの先頭。スクリプトからも使うので `server-only` なし）、`tickets.ts`（スタッフ向けの取得）、`ticket-mutations.ts`（スタッフ向けの更新）、`portal.ts`（利用者向け）、`faqs.ts`、`notifications.ts`。画面は Prisma を直接呼ばず、ここを経由する。
- **`lib/` の補助ファイル：** `ticket-filter.ts` は URL の `?view=&status=&q=` を検証して `TicketFilter` にする（`parseFilter`）／URL に戻す（`filterToQuery`）。不正な値は既定値（`view=mine`）に戻る。`ticket-id.ts` の `parseTicketId` は URL の id を検証し、不正なら 404 にする（`/admin/tickets/[id]` と `/portal/tickets/[id]` で使う）。
- **会話・内部メモ・履歴は `ticket_events` 1テーブル：** `type`（`CREATED` / `REPLY` / `NOTE` / `STATUS_CHANGE` / `PRIORITY_CHANGE` / `ASSIGNEE_CHANGE`）で見せ方を振り分ける。変更履歴の `meta` は `{ from, to }`（担当者の変更だけは名前）。
- **ステータス等の変更は、チケット更新・履歴・通知を同じトランザクションで書く**（`ticket-mutations.ts`）。通知は自分宛だけを操作できる（`updateMany` の `where` に `userId` を入れている）。

### 認証と認可

- セッションはサーバー側（`sessions` テーブル）に持つ（`src/lib/session.ts`、ADR-0006）。cookie（本番は `__Host-helpdesk_session`）にはランダムなトークンだけを入れ、DB には SHA-256 だけを保存する。期限は DB の `expires_at`（7日）で判定し、ログアウト・停止で行を消すと即座に無効になる。ログイン時は前の cookie のセッションを消して新しいトークンを発行する。描画中に cookie を書き換えない。再 seed してもユーザーのセッションは消える（`/login` から入り直す）。
- ログインは `lib/login.ts` の `authenticate()`（メール正規化は `lib/email.ts`、ハッシュは `lib/password.ts` の scrypt）。失敗の理由は区別せず、必ず scrypt の照合を1回行う（応答時間でアカウントの有無を分からせない）。失敗は `login_throttles` に HMAC のキーで数え、段階的な待ち時間にする。IP は `TRUSTED_PROXY=1` のときだけ使う。scrypt のコストは `PASSWORD_SCRYPT_N`（テストは 1024）。
- パスワードの設定は、管理者が発行する1回限りのリンク（`auth_tokens`。DB には SHA-256 だけ。招待7日・リセット24時間）で行う（ADR-0007）。`findSetupToken()` は読むだけで、**GET では消費しない**（リンクプレビュー対策）。消費は `completePasswordSetup()` の条件付き `updateMany` の件数で決め、成功したら全セッションを消して本人のセッションを作り直す。リンクの先頭は `APP_ORIGIN`（Host ヘッダは使わない。本番は未設定なら発行しない）。利用者→スタッフの昇格は、パスワード無効化・全セッション削除・招待の発行を同じトランザクションで行う。
- `src/lib/auth.ts` の `requireStaff()` / `requireUser()`（管理者だけの操作は `requireAdmin()`）で認可する。停止したユーザー（`users.disabled_at`）は `getCurrentUser()` が null を返すので、cookie が有効でも締め出される。担当者の候補・担当にできる人・通知の宛先は、`lib/staff.ts` の `ACTIVE_STAFF_WHERE`（停止していないスタッフ）で絞る。**画面だけでなく、データを触る関数の先頭でも必ず呼ぶ**（Server Action は直接呼ばれうるため）。`lib/tickets.ts` と `lib/ticket-mutations.ts` は全関数がそうしている。
- Server Action（`src/app/actions/`）は引数を信用せず、形（id の範囲・enum の値・文字数）を検証してから `lib/` に渡す。
- Server Action と呼ぶ先の対応：`tickets.ts` → `lib/ticket-mutations.ts`（スタッフ）、`portal.ts` → `lib/portal.ts`（利用者）、`faqs.ts` → `lib/faqs.ts`、`users.ts` → `lib/users.ts`（管理者）、`notifications.ts` → `lib/notifications.ts`。`signup.ts` → `lib/signup.ts`、`password.ts` → `lib/password-setup.ts`（`setupPasswordAction`・`changePasswordAction`）、`auth.ts`（ログイン・ログアウト）→ `lib/login.ts`（`authenticate()`。メール正規化 `lib/email.ts`、scrypt `lib/password.ts`、IP の選択 `lib/client-ip.ts`）と `lib/session.ts`。

### 内部情報を利用者に見せない（最重要）

内部メモ（`NOTE`）・優先度や担当者の変更履歴・期限は、利用者に絶対に見せない。`lib/portal.ts` は **クエリの時点で** `REPLY` と `STATUS_CHANGE` だけを選び、依頼者本人のチケットだけを返す。画面で隠すのではなく、そもそも取得しない。ポータルに表示項目を足すときは、`select` / `where` を見直し、サーバーが返す HTML に内部情報が含まれないことを確認する（過去に、内部メモの本文・「優先度」「緊急」・`NOTE` などの語が出力に 0 件であることを curl + grep で確かめた）。

### Cache Components の作法

- cookie や DB を読むコンポーネント（`getCurrentUser()` / `requireStaff()` / Prisma を使うもの）は、呼び出し側で `<Suspense>` で囲む。無いとビルドが失敗する。
- `searchParams` と `params` は `page.tsx` で await せず、Promise のまま子コンポーネントに渡して、Suspense の内側で await する。
- `await searchParams` だけでは、後ろの `new Date()` が事前描画の警告になることがある（`/setup-password`）。現在時刻を読む処理の前に `await connection()`（`next/server`）を置く。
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

`.github/workflows/ci.yml` が、PR と `main` への push で `npm ci` → `npm run lint` → `npx next typegen` + `npx tsc --noEmit` → `npm run build` を実行する。ビルドは DB に接続しないので、CI にはダミーの `DATABASE_URL` だけを渡している。続けて `npm run test:coverage` を実行し、`coverage/` を Artifact（14日保持）として保存する（CI の postgres service の `helpdesk_test` に、`TEST_DATABASE_URL` で接続する）。ジョブ名 `lint / typecheck / build` は `main` のブランチ保護の必須チェック名なので変えない。PR のときだけ、別ジョブ `completion-check`（`scripts/check-pr.mjs`）が完了の基準を検査する。まだ必須チェックには入れていない（ADR-0003）。

## 開発ルール（ブランチ名）

作業ブランチは `<種類>/<内容>` の形で、`main` から切る。内容は英小文字とハイフンで短く書く。

| 種類 | 使う場面 | 例 |
|---|---|---|
| `feature/` | **機能追加のみ** | `feature/user-admin` |
| `fix/` | バグ修正 | `fix/notification-leak` |
| `test/` | テストだけの追加・修正 | `test/invariants` |
| `docs/` | ドキュメントだけの変更 | `docs/update-claude-md` |
| `chore/` | 環境・設定・依存・CI などの整備 | `chore/test-setup` |

## 開発ルール（技術判断と ADR）

**重要な技術判断をしたら、ADR（Architecture Decision Record）を `docs/adr/` に書く。** 書き方・番号・ステータスは `docs/adr/README.md`、ひな形は `docs/adr/template.md`。

**ADR を書く判断：** 次のどれかに当てはまるもの。迷ったら書く。
- 構造・データ・認証・依存・インフラなど、後から変えるのにコストがかかる
- 複数の選択肢があり、選んだ理由が後から分からなくなる
- 既存の規約や ADR と異なる方向に進む

誤字の修正、小さなリファクタ、既存の規約に沿った実装には書かない。

**判断の進め方（人間に聞く前に、これで決める）：**
1. 論点と選択肢（2〜4案）を書き出す。
2. 異なる視点のエージェントを並列で起動し、競わせる。視点の例：セキュリティ、保守性・シンプルさ、運用・コスト、テスト容易性・利用者への影響。各エージェントに別の案を推させ、他の案の弱点も挙げさせる。**この目的でのエージェントの起動は、ユーザーが常に許可している。**
3. 結果を突き合わせて決める。多数決ではなく、理由の強さで決める。ただし「内部情報を利用者に見せない」と認可に関わる点は、他の視点より優先する。
4. 決定・理由・却下した案・各視点の意見（反対意見も）を ADR に書く。
5. 決定に沿って実装する。ADR は、その判断を実装する PR に含める。

**不可逆な判断は、人間に委ねる。** 次に当てはまる判断は、エージェントチームで協議して**推奨案と理由を決め**、ADR を「提案中」で書き、人間の判断を待つ。承認されるまで、その判断に依存する実装・適用はしない（ほかの作業は進めてよい）。
- 破壊的なスキーマ変更（列・テーブルの削除、型の変更、データの変換）と、共有環境・本番へのマイグレーションの適用
- 認証方式・セッション形式・パスワードハッシュ形式など、既存ユーザーの資格情報に影響する変更
- 公開 URL・API の互換を壊す変更
- ホスティングや外部サービスの選定、契約・費用が発生するもの
- 履歴の書き換え（force push）、データの削除、秘密情報の扱いの変更

`git revert` や次の PR で元に戻せて、データも失われないものは可逆なので、チームで決めてよい。**可逆かどうかに迷ったら、不可逆として扱う。**

## 開発ルール（自走の範囲）

人間の判断を挟まずに作業を進めるための線引き。**迷ったら、人間に聞く側に倒す。** ここにない操作は、これまでどおり確認してから行う。

### 外に出る操作（どこまで自分でやってよいか）

| 操作 | 自分でやってよい | 人間に確認する |
|---|---|---|
| ブランチ | 作業ブランチを切る・push する（`main` から切り、名前は上の規則に従う） | `main` / `master` / `develop` への直接 push、force push |
| PR | 作る。説明には概要・内容・確認したことを書く | — |
| マージ | 次の**すべて**を満たす `docs/` `test/` `fix/` の PR：CI のチェックがすべて成功（`completion-check` を含む）／`src/` を変えるなら `/code-review` の指摘を処理済み（直した、または理由を PR に書いた）／認証・認可・セッション・内部情報（`lib/portal.ts`、`lib/auth.ts`、`lib/session.ts`）・`prisma/` を変えていない／PR 本文で免除（「項目: 不要 - 理由」）を使っていない | `feature/` と `chore/` の PR（CI や依存の設定を変えるため）、上の条件を1つでも満たさない PR、不可逆な判断を含む PR |
| ブランチの削除 | マージ済みの PR の作業ブランチを、ローカルとリモートの両方で消す | それ以外のブランチ |
| DB | 開発用・テスト用 DB へのマイグレーション・seed | 共有環境・本番への適用（不可逆。上の「不可逆な判断」に従う） |
| 依存 | 既存の固定バージョン内での追加（ADR を書く） | 固定バージョン（Prisma など）の変更、major の更新 |

マージは、`gh pr merge`（マージコミット）で行う。`gh pr merge` の前に、フック（`.claude/hooks/check-pr-completion.sh`）がこの条件を確かめ、満たさなければ確認（ask）になる。人間が頼んだマージは、確認を通せばできる。`/ship` と `/steward` のスキルは「PR をマージしない」と定めているので、マージはそれらを使わず、上の条件を確かめたうえで行う。

### 完了の基準（PR を出す前に、全部満たす）

- `npm test`、`npm run lint`、`npx tsc --noEmit`、`npm run build` が成功している
- TDD で書いた：先に失敗するテストを書き、意図した理由で失敗することを確認した。既存のコードに後付けでテストを書く場合は、対応するコードを一時的に壊して、テストが失敗することを確認した（壊したコードは戻した）
- `src/` を変えたら、`/code-review` を実行し、指摘を処理した
- 利用者から見える変更は CHANGELOG.md に、状況が変わったことは HANDOVER.md・README・CLAUDE.md に反映した
- 重要な判断を含むなら、ADR を書いた
- 失敗するテストを残していない。スキップ・弱めることで通していない
- PR 本文に「## 完了チェック」（`.github/pull_request_template.md`）を書き、全部 `[x]` にした。ADR・テスト・CHANGELOG・HANDOVER を満たせないときだけ、「項目: 不要 - 理由」の1行で免除する（理由が空だと無効。免除を使った PR は、人間がマージする）

上のうち、ADR・テスト（`src/lib` と Server Action）・CHANGELOG・HANDOVER の差分と、完了チェックの箱は、`gh pr create` の前のフックと、CI の `completion-check` ジョブが、`scripts/check-pr.mjs` で機械的に検査する。TDD の順序と `/code-review` の実質は、機械では確認できないので、自己申告になる。

### 止まる条件（止まって、人間に報告する）

次のどれかになったら、その作業は止める。独立した別の作業は、続けてよい。
- **同じ原因の失敗が3回続いた**（テスト・CI・ビルド）
- テストをスキップする、弱める、削除しないと進められない
- 作業が **PLAN.md にもユーザーの指示にもない**（別の機能が必要になった、など。見つけたバグは HANDOVER.md に記録し、別の `fix/` で直すのは、止めなくてよい）
- 不可逆な判断が必要になった（ADR を「提案中」で書いて報告する。それに依存しない作業は進めてよい）
- 秘密情報の混入、破壊的なコマンド、本番への操作が必要になった
- 自分が作っていない未コミットの変更や、見覚えのないブランチがある
- 指示やルール同士が食い違っている

報告には、**何が起きたか／試したこと／選択肢／推奨**を書く。

## 開発ルール（HANDOVER.md の更新）

HANDOVER.md は、本番化の担当者が最初に読む引き継ぎ書。**実際の状態とずれると、害になる。**

- **更新責任者：** その変更を入れた PR の作者（Claude でも人間でも）。**変更と同じ PR で**更新する。別の PR に回さない。
- **更新するタイミング：** 次のどれかを含む PR は、マージ前に HANDOVER.md を直す。スキーマ・マイグレーション／環境や配備に関わるファイル（`.env.example`、`docker-compose.yml`、`.github/workflows/`）／認証・セッション／依存（`dependencies`）／`next.config.ts`／「公開前に直すこと」の項目の解消／見つけた未解決の問題・既知のバグ。
- **機械の検査：** 上のファイルを変えて HANDOVER.md の差分が無いと、`completion-check` が失敗する。影響が無いときは、PR 本文に「HANDOVER: 不要 - 理由」と書く。
- **棚卸し：** 人間（本番化の担当者）が、本番公開の前と、PLAN.md の区切りごとに、HANDOVER.md を実際のコードと突き合わせる。機械が見られるのは、差分の有無だけ。
- **書かないこと：** コードや git の履歴から分かること、個人用の設定、一時的な作業メモ。

## 開発ルール（フック）

`.claude/settings.json` のフックが次を止める。`main` / `master` / `develop` 上でのファイル編集とコミット（作業ブランチで行う）、`rm -rf`、force push、`DROP TABLE`。あわせて、`gh pr create` で完了の基準を満たさない PR を拒否し、`gh pr merge` で自分でマージしてよい条件を満たさなければ確認にする（`check-pr-completion.sh`）。コミットは `/commit`、CHANGELOG への追記は `/changelog` を使う。

`main` 上でも `npm run dev` での起動・動作確認・DB の seed は問題なく行える（止められるのはファイルの編集とコミットだけ）。修正が必要になったら、先に `git switch -c <作業ブランチ名>` で作業ブランチを作ってから編集する。
