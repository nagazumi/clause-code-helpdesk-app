// server-only を付けない（単体でテストできる純粋な関数）。
const MAX_IP_LENGTH = 64;

/**
 * x-forwarded-for から、信頼するプロキシが足した IP を選ぶ。
 * 値の先頭側は利用者が偽装できるので、末尾から数える。hops は信頼するプロキシの段数
 * （1 = 末尾の値、2 = 末尾から2番目。CDN＋ロードバランサなら 2）。判断できないときは null（IP では制限しない）。
 */
export function pickClientIp(forwarded: string | null | undefined, hops: number): string | null {
  if (!forwarded || !Number.isInteger(hops) || hops < 1) return null;
  const ip = forwarded.split(",").map((part) => part.trim()).at(-hops);
  return ip && ip.length <= MAX_IP_LENGTH ? ip : null;
}
