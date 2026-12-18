import path from "node:path";
import { config } from "dotenv";
import { defineConfig } from "vitest/config";

// テスト用の DB は専用の変数 TEST_DATABASE_URL で渡す。DATABASE_URL は使わない
// （CI のダミー値や .env.local の開発用 DB と取り違えないため）。
// dotenv は既にある環境変数を上書きしないので、CI が渡した値が優先される。
config({ path: path.resolve(import.meta.dirname, ".env.test"), quiet: true });

export default defineConfig({
  resolve: {
    // tsconfig.json の paths（@/* → src/*）をそのまま使う
    tsconfigPaths: true,
    alias: [
      {
        // server-only は import しただけで例外を投げる。テストでは空のモジュールに差し替える
        find: /^server-only$/,
        replacement: path.resolve(import.meta.dirname, "node_modules/server-only/empty.js"),
      },
    ],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup.ts"],
    // 全テストが同じ DB を共有するので、ファイル単位でも直列に走らせる
    fileParallelism: false,
    coverage: {
      provider: "v8",
      // 守りたいのはデータ層と認可（src/lib）。画面のコンポーネントは Vitest で描画できないので対象にしない。
      // include を指定すると、テストから一度も読まれないファイルも 0% として一覧に出る
      include: ["src/lib/**/*.ts"],
      reporter: ["text", "html", "lcov"],
    },
    env: {
      // アプリのコードは DATABASE_URL を読む。テストではテスト用 DB を指すようにする
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      // scrypt のコストはテストでは最小にする（本番値の検証は tests/lib/password.test.ts の1本だけ）
      PASSWORD_SCRYPT_N: "1024",
      SESSION_SECRET: "test-only-session-secret-test-only-session-secret",
    },
  },
});
