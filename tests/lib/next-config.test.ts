import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("next.config のレスポンスヘッダー", () => {
  it("全ページで他のサイトの iframe に埋め込めない（クリックジャッキング対策）", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    const header = (key: string) => all.headers.find((h) => h.key === key)?.value;
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
  });

  it("/setup-password は、トークンを Referer に載せず、キャッシュもしない", async () => {
    const rules = await nextConfig.headers!();
    const rule = rules.find((r) => r.source === "/setup-password")!;
    const header = (key: string) => rule.headers.find((h) => h.key === key)?.value;
    expect(header("Referrer-Policy")).toBe("no-referrer");
    expect(header("Cache-Control")).toContain("no-store");
  });
});
