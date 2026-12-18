// server-only を付けない：seed やスクリプトからも使えるようにするため。

/** メールの保存形式（前後の空白を除き小文字）。保存・照合の前に必ず通す */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}
