// テスト用の cookie 置き場。next/headers の cookies() の代わりに、メモリ上に持つ。
// lib/session.ts が使う get / set / delete だけを実装している。

type CookieEntry = { name: string; value: string };

const entries = new Map<string, CookieEntry>();

export const cookieJar = {
  get(name: string): CookieEntry | undefined {
    return entries.get(name);
  },
  set(name: string, value: string): void {
    entries.set(name, { name, value });
  },
  delete(name: string): void {
    entries.delete(name);
  },
  clear(): void {
    entries.clear();
  },
};
