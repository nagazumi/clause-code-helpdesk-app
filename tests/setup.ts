import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { cookieJar } from "./support/cookie-store";
import { assertTestDatabaseUrl } from "./support/db-guard";

// モックするのは Next.js の一番下の層（cookies / headers / refresh）だけ。
// lib/session.ts や lib/auth.ts はモックせず本物を使うので、認証の中身を差し替えても
// このファイルとテストは書き換えずに済む。
vi.mock("next/headers", () => ({
  cookies: async () => cookieJar,
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({
  refresh: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

// 多重の安全策：globalSetup でも検査しているが、ここでも TRUNCATE の前に必ず確かめる
const databaseUrl = assertTestDatabaseUrl(process.env.DATABASE_URL);
const client = new Client({ connectionString: databaseUrl });

beforeAll(async () => {
  await client.connect();
});

beforeEach(async () => {
  cookieJar.clear();
  // テーブル一覧は DB から取る（スキーマにテーブルが増えても、ここは直さなくてよい）。
  // _prisma_migrations を消すと、次の migrate deploy が全マイグレーションをやり直そうとして失敗する
  const { rows } = await client.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
  );
  if (rows.length > 0) {
    const tables = rows.map((r) => `"${r.tablename}"`).join(", ");
    await client.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
  }
});

afterAll(async () => {
  try {
    await client.end();
  } finally {
    // lib/prisma.ts が globalThis に保持しているクライアントを閉じる（残すとプロセスが終わらない）。
    // beforeAll の接続に失敗したときも、元のエラーを隠さず、ここは必ず通す
    const cached = (globalThis as { prisma?: { $disconnect(): Promise<void> } }).prisma;
    await cached?.$disconnect();
  }
});
