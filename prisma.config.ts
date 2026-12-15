import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

// Next.js と同じく .env.local から DATABASE_URL を読む（Prisma CLI は .env.local を自動では読まない）
config({ path: ".env.local" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
