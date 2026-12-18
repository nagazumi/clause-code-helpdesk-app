import { describe, expect, it } from "vitest";
import { hashPassword, needsRehash, validatePassword, verifyPassword } from "@/lib/password";

describe("パスワードのハッシュ（scrypt）", () => {
  it("scrypt$N$r$p$salt$hash 形式で保存し、同じパスワードだけ検証を通す", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(stored).toMatch(/^scrypt\$1024\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/);
    expect(await verifyPassword("correct horse battery", stored)).toBe(true);
    expect(await verifyPassword("wrong password!", stored)).toBe(false);
  });

  it("同じパスワードでも、salt が違うので毎回別のハッシュになる（salt は16byte以上）", async () => {
    const a = await hashPassword("same-password-1");
    const b = await hashPassword("same-password-1");
    expect(a).not.toBe(b);
    expect(Buffer.from(a.split("$")[4], "base64url").length).toBeGreaterThanOrEqual(16);
  });

  it("壊れた保存値・知らない形式は、例外にせず false を返す", async () => {
    for (const stored of ["", "plain", "scrypt$x$8$1$aa$bb", "bcrypt$1024$8$1$aa$bb", "scrypt$1024$8$1$aa", "scrypt$99999999999$8$1$aa$bb"]) {
      expect(await verifyPassword("whatever-password", stored)).toBe(false);
    }
  });

  it("全角・半角などの表記ゆれ（NFKC）は同じパスワードとして扱う", async () => {
    const stored = await hashPassword("ｐａｓｓｗｏｒｄ１２３４");
    expect(await verifyPassword("password1234", stored)).toBe(true);
  });

  it("保存したパラメータが今の設定より弱ければ、作り直しが必要と判定する", async () => {
    const stored = await hashPassword("some-password-ok");
    expect(needsRehash(stored)).toBe(false);
    expect(needsRehash(stored.replace("$1024$", "$512$"))).toBe(true);
    expect(needsRehash("garbage")).toBe(true);
  });

  it("本番の既定（N=2^17）でも動く", async () => {
    const original = process.env.PASSWORD_SCRYPT_N;
    delete process.env.PASSWORD_SCRYPT_N;
    try {
      const stored = await hashPassword("production-cost-password");
      expect(stored.startsWith("scrypt$131072$8$1$")).toBe(true);
      expect(await verifyPassword("production-cost-password", stored)).toBe(true);
    } finally {
      process.env.PASSWORD_SCRYPT_N = original;
    }
  });

  it("設定が2のべき乗でない・小さすぎるときは、既定の値を使う（弱い設定にできない）", async () => {
    const original = process.env.PASSWORD_SCRYPT_N;
    process.env.PASSWORD_SCRYPT_N = "1000";
    try {
      expect((await hashPassword("some-password-ok")).startsWith("scrypt$131072$")).toBe(true);
    } finally {
      process.env.PASSWORD_SCRYPT_N = original;
    }
  });
});

describe("パスワードの規則", () => {
  it("10〜128文字。バイト長も上限を超えたら scrypt の前に拒否する", () => {
    expect(validatePassword("a".repeat(9))).toMatch(/10/);
    expect(validatePassword("a".repeat(10))).toBeNull();
    expect(validatePassword("a".repeat(128))).toBeNull();
    expect(validatePassword("a".repeat(129))).toMatch(/128/);
    expect(validatePassword("あ".repeat(128))).toMatch(/長/);
  });
});
