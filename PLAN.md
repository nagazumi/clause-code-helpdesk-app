# 本番化ロードマップ：テスト基盤 → ユーザー管理 → 認証の置き換え（レビュー反映版）

## Context

HANDOVER.md の通り、PoC は動くが「パスワードなしの簡易ログイン」「テストなし」のため公開できない。今回は **認証の置き換えまで**（配備は次の段階）を進め、あわせて HANDOVER 第5章にある **ユーザー管理画面** を作る。Plan エージェントのレビュー（重大7件）を反映済み。

壁打ちで決まったこと：
- 認証は **メール＋パスワード（自前実装）**、サーバー側セッション
- ユーザー管理は **ADMIN のみ**。一覧・検索・追加／編集／役割変更・停止/再開／担当チケットの付け替え／利用者の自己登録／パスワードリセット
- **メール送信は入れない**。招待・リセットは管理者がワンタイムリンクを発行し、別経路で渡す
- テストは Vitest 5（Node 24.15 以上が必要。ローカル v24.22、CI Node 24）

コードで確認した前提：
- ADMIN と AGENT は現状同じ権限（`isStaff()` のみ）。`requireAdmin()` は無い
- `getCurrentUser()`（`src/lib/auth.ts:20`）は毎リクエスト DB を引く → 停止ユーザーをここで弾けば即時に締め出せる
- スタッフ候補を引く箇所：`lib/tickets.ts:88`、`lib/ticket-mutations.ts:135`、`lib/portal.ts:75`、`lib/portal.ts:148`
- 通知の本文にはスタッフ向けの情報（他人の件名・名前・「内部メモを追加」）が入り（`portal.ts:96,155`、`ticket-mutations.ts:59`）、`listNotifications`（`lib/notifications.ts:7`）は userId だけで絞る
- 解決済みチケットへの利用者の返信は、元の担当者に再開と通知を送る（`portal.ts:124,146`）
- 発言者ラベルは発言者の**今の**役割で決まる（`portal/_components/my-ticket-detail.tsx:46`、`admin/_components/ticket-detail.tsx:98`）
- CI はジョブの env にダミーの `DATABASE_URL` を持つ（`ci.yml:24`）。dotenv は既存の環境変数を上書きしない

## 進め方（PR 8本。各 PR：作業ブランチ → TDD → CI 緑 → マージ → `/changelog`）

`main` ではフックで編集が止まるので、各 PR の最初に `git switch -c <branch>`。ブランチ名は CLAUDE.md「開発ルール（ブランチ名）」に従う（機能追加だけ `feature/`、環境整備は `chore/`、テストだけは `test/`）。

### PR-1 テスト基盤（`chore/test-setup`）
- devDeps：`vitest`、`@vitest/coverage-v8`、`@types/node@24`、`pg`（DB 作成と TRUNCATE 用に明示）。tsconfig の paths は Vite 標準の `resolve.tsconfigPaths: true` で解決する（`vite-tsconfig-paths` は不要）。`engines.node: ">=24.15"`、README・CLAUDE.md・HANDOVER の Node 要件を更新
- `vitest.config.mts`：`environment: "node"`、`fileParallelism: false`、`server-only` → `path.resolve("node_modules/server-only/empty.js")` に alias、`globals` は使わない
- テスト DB：**専用の変数 `TEST_DATABASE_URL`**（`.env.test`、開発用の既知の値のみでコミット可）を読み、`test.env.DATABASE_URL` としてワーカーに明示的に渡す
  - globalSetup：`new URL(url).pathname` が `_test` で終わらなければ中断 → DB が無ければ作成 → `prisma migrate deploy` を `env: { ...process.env, DATABASE_URL: testUrl }` で実行（`prisma.config.ts` が `.env.local` を読んでも開発 DB に向かないように）
  - `setupFiles`：各テスト前に `pg_tables` から取ったテーブルを `TRUNCATE ... RESTART IDENTITY CASCADE`（`_prisma_migrations` は除く）、`afterAll` で `prisma.$disconnect()`
- モックは**一番下の層だけ**：`next/headers`（メモリ上の cookie・固定の headers）と `next/cache` の `refresh`。`lib/session.ts` はモックしない → `loginAs(user)` は本物の `setSession()` を呼ぶので、PR-5 でセッションの中身を替えても既存テストはそのまま動く
- 補助：`expectRedirect(promise, path)`、`expectNotFound(promise)`、データ作成ヘルパー
- `npm test` / `npm run test:watch`
- CI：同じジョブ（チェック名 `lint / typecheck / build` は**変えない**）に `services: postgres:17`（`POSTGRES_DB: helpdesk_test`、ヘルスチェック、ports）と、step の env に `TEST_DATABASE_URL` を付けた `npm test`

### PR-2 既存の不変条件をテスト化（`test/invariants`）
実装は変えない。各テストは**一時的にコードを壊して Red になることを確認**してから残す。
- `lib/portal.ts`：戻り値に `NOTE`・`PRIORITY_CHANGE`・`ASSIGNEE_CHANGE`・`priority`・`dueAt` が無い／他人のチケットは取得できない
- 認可：REQUESTER が `lib/tickets.ts`・`lib/ticket-mutations.ts`・`listAllFaqs`/`saveFaq` を呼ぶと `/portal`、未ログインは `/login`
- `ticket-mutations.ts`：変更・履歴・通知が揃って書かれる／`NOTE` は依頼者に通知しない
- `parseFilter` / `parseTicketId`（`expectNotFound`）
- HTML に内部情報が出ないことの確認は、async の Server Component を Vitest で描画できないので**手動（curl + grep）のまま**とし、CLAUDE.md に明記する

### PR-3 ユーザーの停止と管理者権限の土台（`feature/user-status`）✔ ADR-0004
- スキーマ：`User.disabledAt DateTime?`
- `lib/auth.ts`：`getCurrentUser()` は停止中なら null、`requireAdmin()` を追加
- `lib/staff.ts`（新規・小さく）に「有効なスタッフ」の条件をまとめ、上記4か所で使う（`portal.ts:76` の「自分を除く」は残す）
- `addCustomerReply` の再開処理：担当者が有効なスタッフでなければ、未割り当て（`NEW`）として扱い、有効なスタッフ全員に通知（停止・降格した人に通知しない）
- 発言者ラベルを「発言者 ID とチケットの依頼者 ID の比較」に変更（役割を変えても過去の発言のラベルが変わらないように）
- 簡易ログインの一覧と `loginAction` から停止ユーザーを外す（PR-5a までの間）。seed に停止中のユーザーを1人足す

### PR-4 ユーザー管理画面 `/admin/users`（`feature/user-admin`） ✔ ADR-0005（ページ送りなし・昇格は PR-5a まで拒否に変更）
- `lib/users.ts`（全関数の先頭で `requireAdmin()`）
  - `listUsers({ q, role, status, page })`（件数上限＋ページ送り）、`createUser`、`updateUser(id, { name, email })`
  - email の正規化関数を1つにまとめる（trim＋小文字化）。重複は事前確認に加えて P2002 も「すでに登録されています」に変換
  - `changeUserRole(id, role, reassignTo?)`、`setUserDisabled(id, disabled, reassignTo?)`
- 守る規則
  - 自分自身の降格・停止は不可。**最後の有効な ADMIN** は降格・停止不可
  - 同時操作対策：ユーザー管理の更新はトランザクション先頭で `pg_advisory_xact_lock(K)` を取り1本ずつ処理。`changeTicket` の担当変更は同じキーの共有ロック（`pg_advisory_xact_lock_shared(K)`）を取ってから担当者を確認する → 停止と割り当てがすり抜けない
  - スタッフを停止・降格するとき、未解決の担当チケットは付け替え先（有効なスタッフ or 未割り当て）を必須にし、同じトランザクションで `assigneeId` 更新＋`ASSIGNEE_CHANGE` 履歴＋通知（`changeTicket` の書き方に合わせる）
  - **スタッフ → REQUESTER の降格時は、その人の通知を全件削除**（スタッフ向けの本文が残らないように）
  - **REQUESTER → スタッフの昇格時は、パスワードを無効化し全セッションを削除**（PR-5b 以降は招待リンクの発行を必須にする。自己登録アカウントの乗っ取り対策）
- `src/app/actions/users.ts`：id・enum・文字数を検証してから `lib/users.ts` へ（`actions/faqs.ts` と同じ形）
- 画面：`src/app/admin/users/page.tsx` ＋ `_components/`（一覧・追加/編集フォーム・行の操作・付け替えダイアログ）。`npx shadcn@latest add dialog alert-dialog`。`searchParams` は Promise のまま Suspense 内で await。ページは `admin/faqs/page.tsx` と同じく `h-full overflow-auto`
- `admin/layout.tsx` のヘッダーに「ユーザー」リンク（ADMIN のときだけ）。保護は画面ではなく `requireAdmin()` が担う

### PR-5a パスワードと DB セッション（`feature/password-auth`）✔ ADR-0006（`SESSION_SECRET` の削除は別 PR `chore/remove-session-secret` ✔ ADR-0008）
- スキーマ：`User.passwordHash String?`、`Session`（`tokenHash` unique、`userId`、`expiresAt`、`onDelete: Cascade`）、`LoginThrottle`（正規化メールのハッシュ／IP をキーに回数とウィンドウ）
- `lib/password.ts`（`server-only` は付けない＝seed とスクリプトからも使える）：`scrypt`、N=2^17・r=8・p=1・`maxmem` 明示、`scrypt$N$r$p$salt$hash` 形式で保存、ログイン成功時にパラメータが古ければ作り直す。長さ 10〜128
- `lib/session.ts` の**内部だけ**差し替え（公開関数のシグネチャは維持）
  - cookie はランダムトークン（32 byte）、DB には SHA-256 のみ。期限は DB の `expiresAt` で判定（7日）
  - ログイン時に既存の cookie のセッション行を削除し、新しいトークンを発行（セッション固定対策）。期限切れの行もここで掃除
  - Session と User を結合して1回の問い合わせで解決
  - **描画中に cookie を書き換えない**（無効な cookie の削除や期限延長はしない）
  - 古い形式の cookie と極端に長い値は未ログイン扱い（テストで固定）
- ログイン：メール＋パスワードのフォーム、ユーザー一覧をやめる。存在しない／パスワード未設定／停止中／制限中のどれでも、ダミーハッシュを計算してから同じ文言「メールアドレスかパスワードが違います」。試行制限はアカウントロックではなく段階的な待ち時間（ユーザーの有無に関係なく数える）。IP は信頼するプロキシの設定（環境変数）があるときだけ `x-forwarded-for` を使う
- 即時無効化：ログアウトでその行を削除、停止でそのユーザーの全セッションを削除
- `sameSite: "lax"` を維持することをテストで固定。`next.config.ts` の `headers()` で `X-Frame-Options: DENY`（または `frame-ancestors 'none'`）
- seed：開発ユーザーに共通の開発用パスワード（README に記載）、Session を先に削除
- `SESSION_SECRET` を削除（コード・`.env.example`・CI・README・CLAUDE.md）

### PR-5b 招待・リセットとパスワード変更（`feature/password-setup`）✔ ADR-0007
- スキーマ：`AuthToken`（`tokenHash`、`userId`、`purpose: INVITE | RESET`、`expiresAt`、`usedAt`、Cascade）
- `/setup-password?token=`：**GET では何も書き換えない**（チャットのリンクプレビュー対策）。送信時に `updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: now } } })` の件数で使用済みにする → パスワード設定 → 全セッション削除 → 本人の新しいセッション作成。`Referrer-Policy: no-referrer`。トークン検証は Suspense の内側
- ユーザー管理に「招待リンクを発行」「リセットリンクを発行」。URL は `APP_ORIGIN` 環境変数から組み立て、発行直後に1回だけ表示。新しく発行・停止・役割変更で古いトークンを無効化。期限は招待 7 日・リセット 24 時間
- 本人のパスワード変更（現在のパスワード必須）：全セッション削除後、自分のセッションを作り直す。`user-menu.tsx` から
- `npm run admin:create -- --email ... --name ...`：最初の管理者を作り、招待リンクを表示
- ログイン画面に「パスワードを忘れた場合は管理者へ」の案内

### PR-6 利用者の自己登録 `/signup`（`feature/signup`）✔ ADR-0009
- 名前・メール・パスワード → REQUESTER を作成してログイン
- `ALLOW_SIGNUP`（既定 off）。Cache Components で静的描画されビルド時の値に固定されないよう、画面は Suspense 内で `await connection()` してから読み、Server Action でも再確認。ログイン画面の「新規登録」リンクも同じ扱い
- 登録と起票に IP ごとの上限（`LoginThrottle` と同じ仕組み。起票はスタッフ全員に通知が飛ぶため）
- 残るリスク（メール確認がないので、他人のメールアドレスで先に登録できる／登録済みかどうかが分かる）を HANDOVER の未決事項に明記。昇格時の乗っ取りは PR-4 の規則で防ぐ

### PR-7 公開前の後片付け（`docs/prod-readiness`）✔（seed のガードは #12 で済み。HANDOVER.md を実際のコードと突き合わせて棚卸し）
- seed のガード：`NODE_ENV=production` または接続先が localhost 以外なら拒否
- HANDOVER.md（第4章の認証・セッション・ユーザー登録を「対応済み」に、未決事項・配備時の注意：`allowedOrigins`、信頼するプロキシ、`APP_ORIGIN`）、CLAUDE.md の更新

配備（Dockerfile・ホスティング・`migrate deploy` のパイプライン）は今回の範囲外。

## 守る決まり（全 PR 共通）
- TDD：Red → Green → Refactor。認可・内部情報・入力検証は必ずテストを先に
- Prisma は `lib/` だけ、`lib/` の関数の先頭で認可、Server Action は引数を検証
- Cache Components の作法（Suspense、`params` は Promise のまま渡す、`formatRelative()`、描画中に cookie を書かない）

## 検証
- 各 PR：`npm test`、`npm run lint`、`npx next typegen && npx tsc --noEmit`、`npm run build`、CI 緑
- 先に書く代表的なテスト：
  - 降格後の `listNotifications` に他人のチケットの通知が 0 件
  - 停止中の担当者のチケットに利用者が返信 → `NEW` になり、有効なスタッフに通知、停止者には通知されない
  - ADMIN 2人が `Promise.all` で互いを降格 → ADMIN が1人以上残る
  - 昇格したユーザーは元のパスワードでログインできない
  - 招待トークンの再利用・期限切れ・GET だけでは消費されない
- 手動（chrome-devtools）：ログイン／ログアウト、停止した瞬間に別ブラウザのセッションが `/login` に戻る、`psql` で cookie の値が生で保存されていない、ポータルの HTML に内部メモ本文・「優先度」「緊急」・`NOTE` が 0 件（curl + grep）
