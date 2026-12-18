import { describe, expect, it } from "vitest";
import { assertTestDatabaseUrl } from "./db-guard";

const BASE = "postgres://helpdesk:helpdesk@localhost:5433";

describe("assertTestDatabaseUrl（テスト DB 以外への接続を止めるガード）", () => {
  it("DB 名が _test で終わる URL は、そのまま返す", () => {
    expect(assertTestDatabaseUrl(`${BASE}/helpdesk_test`)).toBe(`${BASE}/helpdesk_test`);
  });

  it("クエリ文字列が付いていても DB 名で判定する", () => {
    const url = `${BASE}/helpdesk_test?connection_limit=5`;
    expect(assertTestDatabaseUrl(url)).toBe(url);
  });

  it("開発用の DB（helpdesk）は拒否する", () => {
    expect(() => assertTestDatabaseUrl(`${BASE}/helpdesk`)).toThrow("_test");
  });

  it("クエリ文字列にだけ _test が含まれていても拒否する", () => {
    expect(() => assertTestDatabaseUrl(`${BASE}/helpdesk?name=x_test`)).toThrow("_test");
  });

  it("未設定は拒否する", () => {
    expect(() => assertTestDatabaseUrl(undefined)).toThrow("TEST_DATABASE_URL");
    expect(() => assertTestDatabaseUrl("")).toThrow("TEST_DATABASE_URL");
  });

  it("URL として読めない値は拒否する", () => {
    expect(() => assertTestDatabaseUrl("not a url")).toThrow("TEST_DATABASE_URL");
  });
});
