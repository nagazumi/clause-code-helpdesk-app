# ヘルプデスク

チケットの起票・管理と FAQ をまとめたヘルプデスクアプリ（POC）。スタッフがチケットを一元管理する画面と、利用者が自分で調べて問い合わせるポータルがある。

## 機能

**スタッフ画面（`/admin`）**
- チケットの一覧・検索・絞り込み（自分の担当 / 未割り当て / すべて / ステータス別）
- ステータス・優先度・担当者の変更と、変更履歴の記録
- 利用者への返信と、スタッフだけが見られる内部メモ
- 通知（新しいチケット、割り当て、返信など）
- FAQ の管理（追加・編集・公開切替・削除）

**ポータル（`/portal`）**
- FAQ の検索（ログイン不要）
- 問い合わせフォームからのチケット起票
- 自分のチケットの対応状況・会話の確認と、返信

## 技術構成

Next.js 16（App Router）/ TypeScript / Tailwind CSS v4 / shadcn/ui / Prisma 7 / PostgreSQL 17（Docker）

## セットアップ

必要なもの: Node.js 24.15 以上、Docker

```bash
npm install
cp .env.example .env.local     # 開発ではそのままで動く（本番で要る設定は .env.example のコメントを参照）
npm run db:up                  # PostgreSQL を起動（ホスト側ポート 5433）
npm run db:migrate             # テーブルを作成
npm run db:seed                # 初期データを投入
npm run dev                    # http://localhost:3000
```

`http://localhost:3000/login` で、メールアドレスとパスワードを入力してログインする。seed の開発用ユーザー（`tanaka@example.com`、`kobayashi@example.com`（管理者）、`yamamoto@example.com`（利用者）など）は、全員同じパスワード `helpdesk-dev-password`（開発用。本番では使わない）。

| ユーザー | 役割 | 入れる画面 |
|---|---|---|
| 田中、中村 | 担当者 | `/admin` |
| 小林 | 管理者 | `/admin` |
| 山本 美咲、株式会社ミナト、佐藤 健 | 利用者 | `/portal` |

利用者の自己登録（`/signup`）は、環境変数 `ALLOW_SIGNUP=1` を設定したときだけ開く（既定は閉）。

新しいユーザーのパスワードは、管理者が `/admin/users` で「招待リンクを発行」して本人に渡す（リンクは1回だけ使える）。最初の管理者は `npm run admin:create -- --email boss@example.com --name 管理者` で作る（招待リンクが表示される）。リンクの先頭は環境変数 `APP_ORIGIN`（開発は未設定で `http://localhost:3000`）。

`npm run db:seed` は全データを消して作り直す。実行するとユーザー ID も変わるので、ブラウザに残った古いログイン状態は無効になる（`/login` から入り直す）。

## コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` / `npm start` | 本番ビルド / 起動 |
| `npm run lint` | ESLint |
| `npm test` | テスト（Vitest）。テスト用 DB `helpdesk_test` を自動で作って実行する。`npm run db:up` で DB を起動しておく |
| `npm run test:watch` | テストを監視しながら実行 |
| `npm run test:coverage` | カバレッジ付きで実行。`coverage/index.html` をブラウザで開いて確認する |
| `npx tsc --noEmit` | 型チェック（初回は `npx next typegen` が必要） |
| `npm run db:up` / `db:down` | DB の起動 / 停止 |
| `npm run db:migrate` | マイグレーションの作成と適用 |
| `npm run db:seed` | 初期データの投入（全データを作り直す） |
| `npm run db:reset` | DB を作り直す |
| `npm run db:studio` | Prisma Studio でデータを見る |
| `npm run admin:create -- --email … --name …` | 最初の管理者を作り、招待リンクを表示する |

## ディレクトリ

```
src/app/admin/     スタッフ画面（一覧・詳細・FAQ 管理）
src/app/portal/    ポータル（FAQ・問い合わせ・自分のチケット）
src/app/login/     ログイン（メール＋パスワード）
src/app/signup/    利用者の自己登録（`ALLOW_SIGNUP=1` のときだけ）
src/app/setup-password/  招待・リセットのリンクからパスワードを設定
src/app/account/   パスワードの変更
src/app/actions/   Server Action（入力を検証して lib を呼ぶ）
src/lib/           データ層と認証（Prisma を使うのはここだけ）
src/components/    共通部品（shadcn/ui は components/ui）
prisma/            スキーマ・マイグレーション・seed
mocks/             最初に作った画面モック3案（採用は案A）
```

開発の進め方や設計上の決まりごとは [CLAUDE.md](./CLAUDE.md) にまとめている。
