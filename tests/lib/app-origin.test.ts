import { describe, expect, it } from "vitest";
import { appOrigin } from "@/lib/app-origin";

describe("appOrigin", () => {
  it("開発では未設定なら localhost:3000", () => {
    expect(appOrigin({ NODE_ENV: "development" })).toBe("http://localhost:3000");
    expect(appOrigin({ NODE_ENV: "test" })).toBe("http://localhost:3000");
  });

  it("設定されていれば、末尾のスラッシュを除いたオリジンを返す", () => {
    expect(appOrigin({ NODE_ENV: "production", APP_ORIGIN: "https://help.example.com/" })).toBe("https://help.example.com");
    expect(appOrigin({ NODE_ENV: "development", APP_ORIGIN: "http://localhost:4000" })).toBe("http://localhost:4000");
  });

  it("本番で未設定・http・形式不正・パスつきなら例外（誤ったリンクを配らない）", () => {
    const prod = (APP_ORIGIN?: string) => () => appOrigin({ NODE_ENV: "production", APP_ORIGIN });
    expect(prod(undefined)).toThrow();
    expect(prod("")).toThrow();
    expect(prod("http://help.example.com")).toThrow();
    expect(prod("not a url")).toThrow();
    expect(prod("https://help.example.com/path")).toThrow();
    expect(prod("javascript:alert(1)")).toThrow();
  });

  it("開発でも、設定が壊れていれば例外", () => {
    expect(() => appOrigin({ NODE_ENV: "development", APP_ORIGIN: "ftp://x" })).toThrow();
  });
});
