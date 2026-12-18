import "server-only";
import { headers } from "next/headers";
import { pickClientIp } from "@/lib/client-ip";

/**
 * 信頼するプロキシ（TRUSTED_PROXY=1）の背後にいるときだけ、クライアントの IP を使う。
 * x-forwarded-for は利用者が偽装できるので、末尾から TRUSTED_PROXY_HOPS 番目（既定 1）だけを信じる。
 * CDN＋ロードバランサなら 2。設定が無いときは IP では制限しない（全員が同じ IP に見えて、他人を妨害できてしまうため）。
 */
export async function clientIp(): Promise<string | null> {
  if (process.env.TRUSTED_PROXY !== "1") return null;
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? "1");
  return pickClientIp((await headers()).get("x-forwarded-for"), hops);
}
