// テスト用の cookie 置き場。next/headers の cookies() の代わりに、メモリ上に持つ。
// lib/session.ts が使う get / set / delete だけを実装している。

type CookieEntry = { name: string; value: string };
export type CookieOptions = { httpOnly?: boolean; sameSite?: string; secure?: boolean; path?: string; maxAge?: number };

const entries = new Map<string, CookieEntry>();
const options = new Map<string, CookieOptions>();

export const cookieJar = {
  get(name: string): CookieEntry | undefined {
    return entries.get(name);
  },
  set(name: string, value: string, opts?: CookieOptions): void {
    entries.set(name, { name, value });
    options.set(name, opts ?? {});
  },
  delete(name: string): void {
    entries.delete(name);
    options.delete(name);
  },
  /** セッションの cookie（名前は環境によって変わる）を1つ返す。テストが直接 cookie を差し替えるときに使う */
  optionsOf(name: string): CookieOptions | undefined {
    return options.get(name);
  },
  clear(): void {
    entries.clear();
    options.clear();
  },
};
