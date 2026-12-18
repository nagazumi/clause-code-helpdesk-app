import { describe, expect, it } from "vitest";
import { assertSeedAllowed } from "../../prisma/seed-guard";

const LOCAL = "postgres://helpdesk:helpdesk@localhost:5433/helpdesk";

// seed は全テーブルを削除してから作り直す。本番や他人のサーバーに向けて実行されると、データが全て消える。
describe("assertSeedAllowed（seed を実行してよい接続先か）", () => {
  it("手元の DB（localhost / 127.0.0.1 / ::1）で、本番でなければ通す", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(() => assertSeedAllowed(`postgres://u:p@${host}:5433/helpdesk`, "development")).not.toThrow();
    }
    expect(() => assertSeedAllowed(LOCAL, undefined)).not.toThrow();
  });

  it("NODE_ENV=production なら、手元の DB でも拒否する", () => {
    expect(() => assertSeedAllowed(LOCAL, "production")).toThrow("production");
  });

  it("手元以外のサーバーは拒否する", () => {
    expect(() => assertSeedAllowed("postgres://u:p@db.example.com:5432/helpdesk", "development")).toThrow("db.example.com");
  });

  it("localhost に見せかけたホスト名は拒否する", () => {
    expect(() => assertSeedAllowed("postgres://u:p@localhost.evil.example/helpdesk", "development")).toThrow();
    expect(() => assertSeedAllowed("postgres://localhost@evil.example/helpdesk", "development")).toThrow();
  });

  it("URL が未設定・不正なら拒否する（接続情報を例外に含めない）", () => {
    expect(() => assertSeedAllowed(undefined, "development")).toThrow("DATABASE_URL");
    try {
      assertSeedAllowed("not a url with secret-pass", "development");
    } catch (error) {
      expect(String(error)).not.toContain("secret-pass");
    }
    expect(() => assertSeedAllowed("not a url", "development")).toThrow();
  });
});
