// 最初の管理者を作り、パスワード設定用の招待リンクを表示する。
// 使い方: npm run admin:create -- --email boss@example.com --name 管理者
// 有効な管理者のメールがすでにあるときは、その人のリセットリンクを表示する（パスワードを失ったときの復旧）
import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { assertOriginConfigured, createFirstAdmin, parseAdminArgs } from "../src/lib/admin-bootstrap";

config({ path: ".env.local" });

async function main() {
  const input = parseAdminArgs(process.argv.slice(2));
  assertOriginConfigured(process.env);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    const result = await createFirstAdmin(prisma, input);
    if (!result.ok) {
      console.error(result.error);
      process.exitCode = 1;
      return;
    }
    console.log("次のリンクを本人に渡してください（招待は7日間、リセットは24時間。1回だけ使えます）:");
    console.log(result.link);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
