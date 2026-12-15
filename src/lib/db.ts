import "server-only";
import { Pool } from "pg";

// 開発時は HMR のたびに接続が増えないよう、Pool を globalThis に保持する
const globalForPool = globalThis as unknown as { pgPool?: Pool };

export const pool =
  globalForPool.pgPool ??
  new Pool({ connectionString: process.env.DATABASE_URL });

if (process.env.NODE_ENV !== "production") {
  globalForPool.pgPool = pool;
}
