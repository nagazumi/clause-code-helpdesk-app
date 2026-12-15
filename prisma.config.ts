import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Next.js と同じく .env.local から DATABASE_URL を読む（Prisma CLI は .env.local を自動では読まない）
config({ path: ".env.local" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // env() は未設定だと設定ファイルの読み込み時点で例外になる。新規クローンの `npm install`
    // （postinstall の prisma generate）は .env.local が無くても通したいので、ここでは緩く読む。
    // generate は DB に接続しない。migrate / seed は URL が無ければ接続エラーで止まる。
    url: process.env.DATABASE_URL ?? "",
  },
});
