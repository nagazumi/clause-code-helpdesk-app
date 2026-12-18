// パスワードのハッシュ（scrypt）。依存を足さず node:crypto だけで書く。
// server-only を付けない：seed やスクリプトからも使えるようにするため。
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
// 保存形式から読んだ N の許容範囲。壊れた・改ざんされた値で巨大なメモリを使わせない
const MIN_STORED_N = 2 ** 9;
const MAX_STORED_N = 2 ** 18;
const DEFAULT_N = 2 ** 17;
/** 同時に走らせる scrypt の数。N=2^17 は1回で約128MB使うので、ログインの連打でメモリを使い切らせない */
const MAX_CONCURRENT = 2;

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;
const MAX_PASSWORD_BYTES = 256;

/** 今のコスト。PASSWORD_SCRYPT_N で変えられる（テスト用）が、2のべき乗で 2^10 以上でなければ既定に戻す */
function currentN(): number {
  const n = Number(process.env.PASSWORD_SCRYPT_N);
  const valid = Number.isInteger(n) && n >= 2 ** 10 && n <= MAX_STORED_N && (n & (n - 1)) === 0;
  return valid ? n : DEFAULT_N;
}

let active = 0;
const waiting: Array<() => void> = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  while (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  active += 1;
  try {
    return await fn();
  } finally {
    active -= 1;
    waiting.shift()?.();
  }
}

function derive(password: string, salt: Buffer, n: number, r: number, p: number, length: number): Promise<Buffer> {
  return withSlot(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        // 表記ゆれ（全角・半角など）は NFKC にそろえる
        scrypt(password.normalize("NFKC"), salt, length, { N: n, r, p, maxmem: 256 * n * r }, (error, key) =>
          error ? reject(error) : resolve(key),
        );
      }),
  );
}

/** "scrypt$N$r$p$salt$hash"（salt と hash は base64url）の形で返す */
export async function hashPassword(password: string): Promise<string> {
  const n = currentN();
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, n, R, P, KEY_LENGTH);
  return `scrypt$${n}$${R}$${P}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

type Parsed = { n: number; r: number; p: number; salt: Buffer; hash: Buffer };

function parse(stored: string): Parsed | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [n, r, p] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  if (![n, r, p].every(Number.isInteger) || r < 1 || r > 16 || p < 1 || p > 4) return null;
  if (n < MIN_STORED_N || n > MAX_STORED_N || (n & (n - 1)) !== 0) return null;
  const salt = Buffer.from(parts[4], "base64url");
  const hash = Buffer.from(parts[5], "base64url");
  if (salt.length < 8 || hash.length < 32) return null;
  return { n, r, p, salt, hash };
}

/** 保存値と照合する。壊れた保存値は例外にせず false。比較は定数時間 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed) return false;
  const key = await derive(password, parsed.salt, parsed.n, parsed.r, parsed.p, parsed.hash.length);
  return key.length === parsed.hash.length && timingSafeEqual(key, parsed.hash);
}

/** 保存したパラメータが今の設定と違えば true（ログイン成功時に作り直す）。読めない値も true */
export function needsRehash(stored: string): boolean {
  const parsed = parse(stored);
  return !parsed || parsed.n !== currentN() || parsed.r !== R || parsed.p !== P;
}

/** パスワードの規則を満たさなければ、画面に出すエラー文を返す。満たせば null */
export function validatePassword(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `パスワードは${MIN_PASSWORD_LENGTH}文字以上にしてください。`;
  if (password.length > MAX_PASSWORD_LENGTH) return `パスワードは${MAX_PASSWORD_LENGTH}文字以内にしてください。`;
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) return "パスワードが長すぎます。";
  return null;
}
