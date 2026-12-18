import { execFileSync } from "node:child_process";
import path from "node:path";
import { Client } from "pg";
import { assertTestDatabaseUrl } from "./support/db-guard";

// 全テストの前に1回だけ走る。テスト用 DB を用意して、最新のマイグレーションを当てる。
export async function setup() {
  const url = assertTestDatabaseUrl(process.env.TEST_DATABASE_URL);
  const databaseName = new URL(url).pathname.replace(/^\//, "");

  // 接続先の DB がまだ無いので、管理用の postgres DB に入って作る
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const found = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [databaseName]);
    if (found.rowCount === 0) {
      // 識別子は $1 で渡せないので引用符で囲む（名前は上のガードで _test 終わりと確認済み）
      await admin.query(`CREATE DATABASE "${databaseName.replaceAll('"', '""')}"`);
    }
  } finally {
    await admin.end();
  }

  // prisma.config.ts は .env.local を読むが、dotenv は既にある環境変数を上書きしない。
  // DATABASE_URL を明示して渡すので、開発用の DB には向かわない。
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    // どのディレクトリから vitest を起動しても、リポジトリ直下の prisma/ と prisma.config.ts を使う
    cwd: path.resolve(import.meta.dirname, ".."),
    stdio: "inherit",
  });
}
