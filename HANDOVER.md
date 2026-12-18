# ヘルプデスクアプリ 引き継ぎ書（PoC → 本番運用）

作成日: 2026-12-17（最終の棚卸し: 2026-12-19。PLAN.md の PR-1〜PR-7 を完了した時点）

この文書は、実際の状態とずれると害になる。更新の責任者・タイミング・棚卸しのルールは、`CLAUDE.md` の「開発ルール（HANDOVER.md の更新）」を参照（変更を入れた PR の作者が、同じ PR で更新する）。

PoC は完了し、パスワード認証・DB セッション・招待リンク・自己登録（既定は閉）まで入っている。画面と業務フローは動き、認証と認可はテストで固定してある。ただし**本番の配備手順（Dockerfile・ホスティング・`migrate deploy`）が無い**ため、そのままでは公開できない。第4章の「配備」と、環境変数・プロキシの注意を先に読む。この文書は、本番化の担当者が最初に読むためのもの。

## 1. PoC でできていること

スタッフ向けのチケット管理画面（`/admin`）と、利用者向けのポータル（`/portal`）が動く。画面の見た目はモック案A（`mocks/a-inbox.html`）に基づく。

| 画面 | パス | 内容 | 入れる人 |
| --- | --- | --- | --- |
| ログイン | `/login` | メールアドレスとパスワード（ADR-0006）。自己登録が開いているときだけ「新規登録」のリンクが出る | 誰でも |
| 新規登録 | `/signup` | 名前・メール・パスワードで利用者を作る。`ALLOW_SIGNUP=1` のときだけ（閉じていれば 404。ADR-0009） | 誰でも |
| パスワードの設定 | `/setup-password?token=` | 招待・リセットのリンクからパスワードを決める（ADR-0007。開いただけでは使い切られない） | 有効なリンクを持つ人 |
| パスワードの変更 | `/account/password` | 現在のパスワードを添えて変更。他の端末はログアウトされる | ログイン中の全員 |
| ユーザー管理 | `/admin/users` | 追加・編集・役割変更・停止/再開・招待/リセットリンクの発行（ADR-0005、ADR-0007） | 管理者（ADMIN）のみ |
| チケット管理 | `/admin`, `/admin/tickets/[id]` | 3ペイン。絞り込みは `?view=&status=&q=`。ステータス・優先度・担当者の変更、返信、内部メモ、通知 | スタッフ（ADMIN / AGENT） |
| FAQ 管理 | `/admin/faqs` | 追加・編集・公開切替・削除 | スタッフ |
| ポータル | `/portal` | FAQ 検索、問い合わせフォーム、自分のチケット一覧 | 誰でも（問い合わせとチケットはログイン必須） |
| チケット詳細（利用者） | `/portal/tickets/[id]` | 自分のチケットの進捗・会話・返信 | 依頼者本人 |

`/` は `/portal` へリダイレクトする。初期データはユーザー6人（担当者2・管理者1・利用者3）、チケット6件、FAQ 4件。

**検証の状況：** 自動テスト（Vitest、別 DB `helpdesk_test`）が約340件あり、CI でも `npm run test:coverage` を実行する（`src/lib` の行カバレッジは約97%）。async の Server Component は Vitest で描画できないため、画面の HTML に内部情報が出ないことの確認は curl + grep の手作業。動作確認はブラウザ操作と、`docker exec helpdesk-postgres psql -U helpdesk -d helpdesk` での DB 確認も併用する。`CHANGELOG.md` の [Unreleased] に利用者目線の変更点がある。

## 2. 構成

Next.js 16（App Router）/ React 19 / TypeScript / Tailwind v4 / shadcn/ui / Prisma 7.10.1 / PostgreSQL 17（Docker）。`next.config.ts` で `cacheComponents: true` と `partialPrefetching: true` を有効にしている。古い Next.js と API が異なるため、見慣れない API を使う前に `node_modules/next/dist/docs/` の同梱ドキュメントを読む。

データの流れは「Server Component で読む → Server Action で書く → `refresh()` で再描画」。

| 場所 | 役割 |
| --- | --- |
| `src/app/admin/`, `src/app/portal/`, `src/app/login/`, `src/app/signup/`, `src/app/setup-password/`, `src/app/account/` | 画面。コンポーネントは各 `_components/` |
| `src/app/actions/` | Server Action。引数を信用せず、形を検証してから `lib/` を呼ぶ |
| `src/lib/` | データ層と認証。Prisma を使うのはここだけ |
| `src/components/` | 共通部品（shadcn/ui は `components/ui`） |
| `prisma/` | スキーマ・マイグレーション・seed |
| `mocks/` | 最初に作った画面モック3案（採用は案A） |

`src/lib/` の分担：`users.ts`（ユーザー管理・リンクの発行・昇格。管理者のみ）、`tickets.ts`（スタッフ向けの取得）、`ticket-mutations.ts`（スタッフ向けの更新）、`portal.ts`（利用者向け。起票の上限もここ）、`faqs.ts`、`notifications.ts`、`ticket-filter.ts`（URL の絞り込みを検証）、`ticket-id.ts`（URL の id を検証し、不正なら 404）、認証まわり：`auth.ts`（`requireUser()` など）、`session.ts`、`login.ts`、`password.ts`、`password-setup.ts`、`signup.ts`・`signup-config.ts`、`auth-tokens.ts`・`token.ts`・`app-origin.ts`、`throttle.ts`・`rate-limit.ts`（制限）、`request-ip.ts`・`client-ip.ts`（信頼するプロキシの IP）、`admin-bootstrap.ts`（`admin:create`）。

**ログインの既知の制約（ADR-0006）：** 待ち時間方式なので、他人がメールアドレスを知っていれば、15分に1回の失敗でそのユーザーのログインを妨げ続けられる（正しいパスワードでも、待ち時間の間は入れない）。管理者が解除する手段は無い。運用で問題になったら、メール＋IP の組でキーを分ける、管理者による解除を足す、などを検討する。

**ログインの注意（ADR-0006）：** scrypt は N=2^17（1回あたり約128MB）。同時に走らせるのは2つまでに制限している（`lib/password.ts`）。小さなホストでは `PASSWORD_SCRYPT_N` を下げて測る。リバースプロキシの背後では `TRUSTED_PROXY=1` にすると、末尾（段数は `TRUSTED_PROXY_HOPS`。CDN＋ロードバランサなら 2）の `x-forwarded-for` の IP でも失敗を数える（設定しないと IP では制限しない）。

**同時操作の残余リスク（ADR-0005）：** ユーザー管理は advisory lock で直列化し、`changeTicket` の担当変更は共有ロックを取る。ポータルの起票・返信と `addMessage` の通知の宛先取得はロックの外で、停止の直後に通知が1件出る窓が残る（担当の割り当てには影響しない）。

**DB は8テーブル：** `users`、`tickets`、`ticket_events`、`faqs`、`notifications`、`sessions`（ログイン中のセッション。DB には SHA-256 だけ）、`auth_tokens`（招待・リセットのリンク。SHA-256 だけ）、`login_throttles`（ログイン失敗の回数と、登録・起票の窓つきカウンタ。キーはハッシュで、生のメール・IP は持たない）。会話・内部メモ・変更履歴は `ticket_events` の1テーブルに入れ、`type`（`CREATED` / `REPLY` / `NOTE` / `STATUS_CHANGE` / `PRIORITY_CHANGE` / `ASSIGNEE_CHANGE`）で見せ方を振り分ける。変更履歴の `meta` は `{ from, to }`（担当者の変更だけは名前）。

**バージョンの注意：** Prisma は 7.10.1 に固定している（npm の `latest` タグが 8.0 の RC を指しているため）。`prisma` / `@prisma/client` / `@prisma/adapter-pg` は3つとも同じ版に揃える。

## 3. 本番でも守る設計上の決まり

認証方式を変えても、次の5点は変えない。このアプリで最も壊したくない部分。

1. **内部情報を利用者に見せない（最重要）。** 内部メモ（`NOTE`）・優先度や担当者の変更履歴・期限は、利用者に絶対に見せない。`lib/portal.ts` はクエリの時点で `REPLY` と `STATUS_CHANGE` だけを選び、依頼者本人のチケットだけを返す。画面で隠すのではなく、そもそも取得しない。ポータルに表示項目を足すときは `select` / `where` を見直し、サーバーが返す HTML に内部情報が含まれないことを確認する。
2. **認可はデータを触る関数の先頭でも行う。** `requireStaff()` / `requireUser()`（`src/lib/auth.ts`）を、画面だけでなく `lib/` の関数の先頭で必ず呼ぶ。Server Action は直接呼ばれうるため。`lib/tickets.ts` と `lib/ticket-mutations.ts` は全関数がそうしている。
3. **Server Action は引数を信用しない。** id の範囲・enum の値・文字数を検証してから `lib/` に渡す。文字数の上限はアプリ側で検証している（DB の列に長さ制限は無い）。
4. **ステータス等の変更は、チケット更新・履歴・通知を同じトランザクションで書く**（`ticket-mutations.ts`）。通知は自分宛だけを操作できる（`updateMany` の `where` に `userId` を入れている）。
5. **Prisma を呼ぶのは `lib/` だけ。** 画面は直接呼ばない。`lib/prisma.ts` は `server-only` を import しており、Client Component からは import できない。

**Cache Components の作法（守らないとビルドが失敗する）：** cookie や DB を読むコンポーネントは呼び出し側で `<Suspense>` に包む。`searchParams` / `params` は `page.tsx` で await せず、Promise のまま子に渡して Suspense の内側で await する。`Date.now()` をコンポーネント内で直接呼ばず、相対時間は `formatRelative()`（`lib/ticket-labels.ts`）を使う。`refresh()` は Server Action の中でだけ呼べる。存在しない id は 404 画面になるが、ストリーミングのため HTTP ステータスは 200 のまま。

## 4. 公開前に必ず直すこと

認証・セッション・ユーザー登録は対応済み（下表）。**残る最大の問題は配備**：Dockerfile もホスティング先も無く、環境変数とプロキシの設定（下表の「配備」「配備時の注意」）を決める必要がある。

| 項目 | 現状（コードで確認済み） | 本番で必要なこと |
| --- | --- | --- |
| 認証 | メール＋パスワード（scrypt。`lib/password.ts`・`lib/login.ts`）。失敗の理由は区別せず、段階的な待ち時間を設ける。ユーザー一覧は出さない。パスワードは、管理者が `/admin/users` で発行する招待・リセットのリンク（`lib/password-setup.ts`、ADR-0007）で設定する。本人の変更は `/account/password`。最初の管理者は `npm run admin:create`（`lib/admin-bootstrap.ts`）で作る | **本番の環境変数 `APP_ORIGIN`（https://ホスト名。未設定だとリンクを発行できない）**。リンクの `?token=` がアクセスログに残るので、プロキシ・ホスティングのログからクエリ文字列を除く（リンクは1回限りで、期限も短い）。メール送信が無いので、管理者がリンクを本人に直接渡す運用 |
| セッション | サーバー側（`sessions` テーブル）。cookie はランダムなトークン、DB は SHA-256 のみ。7日。ログアウト・停止で即時に無効。本番の cookie 名は `__Host-helpdesk_session`。デプロイ時に既存の cookie は全て無効になり、全員が再ログインになる（事前に告知する） | 期限切れの行はログイン時に掃除している。数が増えるなら定期削除を検討する |
| ユーザー登録 | 管理者が `/admin/users` で追加し、招待リンクを渡す。利用者は `/signup` で自己登録できる（環境変数 `ALLOW_SIGNUP=1` のときだけ。既定は閉。ADR-0009）。登録は IP ごと（`TRUSTED_PROXY=1` のときだけ）5件/時間＋全体100件/時間、起票は利用者ごと10件/時間に制限している（全体の上限は無い。正規の利用者の起票を止めさせないため）。**`TRUSTED_PROXY` が無いと、登録は全体の上限（100件/時間）だけで守られ、誰でもその枠を使い切って登録を止められる。自己登録を開くときは `TRUSTED_PROXY=1` も設定する**。**メール確認が無いので、他人のメールアドレスで先に登録できる（本人はそのアドレスで登録できなくなる）。登録済みかどうかは、応答の差からある程度分かる** | 自己登録を開くか（開くなら、メール確認の導入＝メール送信が前提）。開くときの上限の値の見直し。スタッフの発行・停止の手順 |
| 制限キーの秘密 | `SESSION_SECRET` は削除した（ADR-0008）。ログイン失敗の回数を数えるキー（メール・IP のハッシュ）は、任意の `LOGIN_THROTTLE_PEPPER` があれば HMAC、無ければ素の SHA-256（`lib/throttle.ts`） | **本番では `LOGIN_THROTTLE_PEPPER` を設定する**（`openssl rand -hex 32`）。未設定でも動くが、DB が漏れるとメール・IP が逆引きされうる。値を変えると失敗回数の記録が引き継がれない（影響は小さい） |
| DB 接続情報 | `docker-compose.yml` に `helpdesk` / `helpdesk` が直書き。開発用 | 本番はマネージドの PostgreSQL 等にし、強いパスワード、TLS、アクセス元制限、自動バックアップと復元手順の確認 |
| seed | `npm run db:seed` は全テーブルを削除してから作る。`NODE_ENV=production` と、手元（localhost / 127.0.0.1 / ::1）以外の接続先は `prisma/seed-guard.ts` が拒否する | 本番の初期データ（管理者・FAQ）を入れる別手順（seed は使わない） |
| マイグレーション | `prisma migrate dev` で作成。`init`、`add_user_disabled_at`、`add_password_and_sessions`、`add_login_throttle_index`、`auth_tokens`（いずれも加算のみで、データは失われない） | 本番への適用はデプロイと同じパイプラインで、確認済みのマイグレーションだけを適用するコマンド（`prisma migrate deploy`）を使う。適用済みのマイグレーションは編集しない |
| テスト | テスト基盤（Vitest、別 DB `helpdesk_test`）と、第3章の決まりのテスト（`tests/lib/`、`tests/scripts/`）がある。CI でも `npm run test:coverage` を実行する。`src/lib` の行カバレッジは約97%。画面（Server Component）のテストは無く、HTML に内部情報が出ないことの確認は curl + grep の手作業 | 画面を変えるときは、HTML に内部情報が出ないことを手で確かめる（第3章の1） |
| 配備 | `Dockerfile` もデプロイ設定も無い。`next build` / `next start` のスクリプトのみ | ホスティング先の決定と、デプロイ設定。ビルド時と実行時に `DATABASE_URL`（本番は `APP_ORIGIN`・`LOGIN_THROTTLE_PEPPER` も）を渡す方法 |
| 配備時の注意 | 次を配備の設定に入れる。(1) `APP_ORIGIN`（`https://ホスト名`。未設定だと招待リンクを発行できない）。(2) `LOGIN_THROTTLE_PEPPER`（`openssl rand -hex 32`）。(3) リバースプロキシ・CDN の背後では `TRUSTED_PROXY=1`（段数は `TRUSTED_PROXY_HOPS`）。自己登録を開くなら必須。(4) プロキシが `x-forwarded-host` を正しく渡さない・公開ホスト名が異なるときは、`next.config.ts` の `experimental.serverActions.allowedOrigins` に公開ホストを足す（Server Action の CSRF 検査が `Origin` と `x-forwarded-host`/`host` を比べるため。足さないとログインなどのフォーム送信が拒否される）。(5) 招待・リセットのリンクの `?token=` がアクセスログに残るので、プロキシ・ホスティングのログからクエリ文字列を除く。(6) 初回のデプロイで既存の cookie が全て無効になる（`SESSION_SECRET` 時代の cookie も同様）ので、利用者に再ログインを告知する。(7) 最初の管理者は `npm run admin:create`（`DATABASE_URL` と `APP_ORIGIN` を設定した環境で実行）。(8) 設定ミスが分かりやすいよう、本番で `APP_ORIGIN` が無いとリンクの発行が失敗し、`LOGIN_THROTTLE_PEPPER` が無いと警告が1回出る | 上の設定を、配備の手順書とシークレット管理に入れる |

## 5. 公開後でもよい改善

コードを確認して、現状が確かだったものだけを挙げる。要件しだいで公開前に繰り上げてよい。

| 項目 | 現状 | 改善案 |
| --- | --- | --- |
| 外部通知 | 通知はアプリ内のベルだけ。メール送信のライブラリもコードも無い | 利用者への返信通知や、担当者への割り当て通知をメール等でも送る。利用者がアプリを開かなくても返信に気づける |
| ユーザー管理 | `/admin/users`（管理者のみ）で追加・編集・役割変更・停止・再開ができる（ADR-0004、ADR-0005）。ユーザーの削除は無い（`Ticket.requester` が必須の参照のため停止で代える） | 利用者→スタッフの昇格は解禁済み（ADR-0007）。昇格すると、パスワード無効化・全セッション削除・招待リンクの発行が同じトランザクションで行われる |
| 監視・ログ | アプリ側にログ出力やエラー追跡のコードは無い（`console` の呼び出しは seed の1か所だけ） | エラー・遅いクエリの監視とアラート。個人情報をログに出さない |
| 変更履歴 | ステータス・優先度・担当者の変更は `ticket_events` に残る。「誰がいつチケットを開いたか」の記録は無い | 個人情報の扱いによっては、閲覧ログも残す。データの保存期間の方針を決める |
| 依存バージョン | `prisma` 7.10.1、`next` 16.5.1、`react` 19.3.1 を完全に固定している | Prisma 8 が安定版になったときの移行計画。上げるときは3パッケージを同時に上げる |
| 開発用フック | `.claude/` のフックが、`main` 上の編集・コミット、`rm -rf`、force push、`DROP TABLE` を止める | フックは開発者の手元だけの仕組み。GitHub 側の `main` のブランチ保護は設定済み（第7章） |

## 6. 進め方の提案

開発は TDD 必須（Red → Green → Refactor、`CLAUDE.md` の「開発ルール（TDD は必須）」）。テスト基盤は導入済み（1と3）。おすすめの順序（詳細は `PLAN.md`）：

1. **テスト基盤を入れる（導入済み）。** Vitest と `npm test`。DB を使うテストは別 DB `helpdesk_test` で動き、DB 名が `_test` で終わらないと実行を止める。
2. **不変条件をテストにする。** 第3章の決まりのうち、これまで curl と grep で人が確かめていたものを、自動テストにする。例：`lib/portal.ts` の戻り値に `NOTE` や優先度・期限が含まれないこと、他人のチケットが見えないこと、利用者が `lib/tickets.ts` を呼ぶと弾かれること、`parseFilter` / `parseTicketId` の不正値の扱い。
3. **CI にテストを足す（導入済み）。** 同じジョブ（`lint / typecheck / build`）の最後で `npm run test:coverage` を実行する。`main` のブランチ保護の必須チェック名は変えていない。別のジョブにする場合は、そのチェック名もブランチ保護に加える。
4. **認証を置き換える（導入済み）。** パスワード認証・DB セッション・招待リンク（ADR-0006、ADR-0007）。`requireUser()` / `requireStaff()` の振る舞いを保ったまま内部を入れ替えた。
5. **配備先と DB を決め、デプロイを自動化する。** マイグレーションは `prisma migrate deploy`、seed は本番で実行されないようにする。
6. **限定公開し、第5章の改善を進める。**

**ブランチ運用：** `main` / `master` / `develop` 上では、フックによってファイル編集とコミットが止められる（起動・動作確認・seed は可）。修正するときは先に `git switch -c <作業ブランチ名>` で作業ブランチを作る。コミットは `/commit`、CHANGELOG への追記は `/changelog` を使う。

## 7. 環境・未決事項・参照先

### 開発環境の再現

必要なもの：Node.js 24.15 以上、Docker（テストランナーの Vitest 5 が要求する版）。

```bash
npm install
cp .env.example .env.local   # 開発ではそのままで動く
npm run db:up                # PostgreSQL 17 を起動（ホスト側ポート 5433、healthy まで待つ）
npm run db:migrate           # テーブルを作成
npm run db:seed              # 初期データ（全データを消して作り直す）
npm run dev                  # http://localhost:3000
```

`.env.local`（git 管理外）に必要なのは `DATABASE_URL` だけ。再 seed するとユーザー ID が振り直されるので、古い cookie は無効になり `/login` に戻される（正しい挙動）。開発用ユーザーは担当者（田中・中村）、管理者（小林）、利用者（山本 美咲・株式会社ミナト・佐藤 健）。

追加のコマンド：`npm run build` / `npm start`、`npm run lint`、`npx tsc --noEmit`（初回は `npx next typegen`）、`npm run db:reset`（データが全て消える）、`npm run db:studio`。

### リポジトリの状況

- 作業は PR 単位で `main` にマージしてきた（一覧は `gh pr list --state merged`）。PLAN.md の PR-1〜PR-7 は完了。
- **`main` のブランチ保護（設定済み）：** PR 経由でのみ変更でき、CI の `lint / typecheck / build` が成功し、最新の `main` を取り込んでいることが必須。承認は 0 人でよい。force push とブランチ削除は禁止。管理者には強制しない（`enforce_admins: false`）。チェック名（`ci.yml` の `name`）を変えるときは、保護の設定も一緒に直す。

### 未決事項

- [ ] 認証方式：パスワード認証（自前、ADR-0006）を実装済み。SSO / OIDC に替えるか、既存のアカウント基盤と連携するか
- [ ] 利用者の登録方法：自己登録（実装済み・既定は閉）を開くか、招待だけにするか、他システムと連携するか。自己登録を開くなら、メール確認（メール送信）をいつ入れるか
- [ ] 公開範囲：不特定多数の利用者か、限られた顧客か。想定ユーザー数と可用性の要件
- [ ] ホスティング先と DB（マネージド PostgreSQL の選定、リージョン、バックアップの保持期間）
- [ ] 個人情報（名前・メール・問い合わせ内容）の保存期間と削除の方針
- [ ] 外部通知（メール等）をいつ入れるか
- [ ] 既知の問題（開発サーバーだけ）：ログイン・登録の直後に `/portal` を開くと、`next dev` が「`new Date()` を事前描画で読んだ」という警告を出すことがある（`lib/session.ts` の期限の判定。画面は正しく動き、`npm run build` も通る）。直すなら、`getSessionUserId()` の前に `await connection()` を置く

### 参照先

- `CLAUDE.md`：設計上の決まりと開発ルール（最新で最も詳しい）
- `README.md`：セットアップとコマンド
- `CHANGELOG.md`：利用者目線の変更点
- `prisma/schema.prisma`：DB の定義
- `mocks/`：画面モック3案（採用は `a-inbox.html`）
- `node_modules/next/dist/docs/`：Next.js 16 の同梱ドキュメント
