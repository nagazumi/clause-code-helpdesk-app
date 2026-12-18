import { describe, expect, it } from "vitest";
import { filterToQuery, parseFilter, withQuery } from "@/lib/ticket-filter";
import { parseTicketId } from "@/lib/ticket-id";
import { expectNotFound } from "../support/session";

// URL から来る値は信用しない。不正な値は既定値に戻す（フィルタ）か、404 にする（id）。

describe("parseFilter", () => {
  it("何も無ければ「自分の担当」", () => {
    expect(parseFilter({})).toEqual({ view: "mine", status: undefined, q: undefined });
  });

  it("正しい値はそのまま使う", () => {
    expect(parseFilter({ view: "unassigned", status: "ON_HOLD", q: "ログイン" })).toEqual({
      view: "unassigned",
      status: "ON_HOLD",
      q: "ログイン",
    });
  });

  it("不正な view / status は無視して既定値に戻す", () => {
    expect(parseFilter({ view: "admin", status: "DELETED" })).toMatchObject({ view: "mine", status: undefined });
  });

  it("同じ名前が複数あれば最初の値を使う", () => {
    expect(parseFilter({ view: ["all", "mine"] })).toMatchObject({ view: "all" });
  });

  it("検索語は前後の空白を除き、100文字で切る。空白だけなら無し", () => {
    expect(parseFilter({ q: "  abc  " }).q).toBe("abc");
    expect(parseFilter({ q: "a".repeat(150) }).q).toHaveLength(100);
    expect(parseFilter({ q: "   " }).q).toBeUndefined();
  });
});

describe("filterToQuery / withQuery", () => {
  it("既定値は省く", () => {
    expect(filterToQuery({ view: "mine" })).toBe("");
    expect(withQuery("/admin", { view: "mine" })).toBe("/admin");
  });

  it("既定以外は URL に載せ、特殊文字はエスケープする", () => {
    expect(filterToQuery({ view: "all", status: "NEW", q: "a&b=c" })).toBe("view=all&status=NEW&q=a%26b%3Dc");
  });
});

describe("parseTicketId", () => {
  it("正の整数はそのまま数値にする", () => {
    expect(parseTicketId("1")).toBe(1);
    expect(parseTicketId("2147483647")).toBe(2147483647);
  });

  it.each(["", "abc", "0", "-1", "1.5", "1e3", " 1", "1 ", "0x10", "2147483648", "99999999999999999999"])(
    "%j は 404 にする",
    async (raw) => {
      await expectNotFound(Promise.resolve().then(() => parseTicketId(raw)));
    },
  );
});
