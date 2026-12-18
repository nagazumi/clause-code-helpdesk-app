import { describe, expect, it } from "vitest";
import { pickClientIp } from "@/lib/client-ip";

describe("pickClientIp（x-forwarded-for から、信頼するプロキシが足した IP を選ぶ）", () => {
  it("信頼するプロキシが1段なら、末尾（プロキシが足した値）を使う。先頭の偽装は無視する", () => {
    expect(pickClientIp("6.6.6.6, 203.0.113.9", 1)).toBe("203.0.113.9");
  });

  it("2段（CDN＋ロードバランサ）なら、末尾から2番目がクライアント", () => {
    expect(pickClientIp("6.6.6.6, 203.0.113.9, 10.0.0.1", 2)).toBe("203.0.113.9");
  });

  it("段数より少ない・空・無いときは null（IP では制限しない）", () => {
    expect(pickClientIp("203.0.113.9", 2)).toBeNull();
    expect(pickClientIp("", 1)).toBeNull();
    expect(pickClientIp(null, 1)).toBeNull();
  });

  it("段数が不正（0・負・小数）なら null", () => {
    for (const hops of [0, -1, 1.5, Number.NaN]) expect(pickClientIp("1.1.1.1, 2.2.2.2", hops)).toBeNull();
  });

  it("長すぎる値は捨てる", () => {
    expect(pickClientIp("x".repeat(200), 1)).toBeNull();
  });
});
