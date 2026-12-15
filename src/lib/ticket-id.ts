import { notFound } from "next/navigation";

const MAX_INT4 = 2_147_483_647; // PostgreSQL の integer の上限。超えると DB エラーになる

/** URL の id を検証して数値にする。不正なら 404 */
export function parseTicketId(raw: string): number {
  if (!/^\d+$/.test(raw)) notFound();
  const id = Number(raw);
  if (id < 1 || id > MAX_INT4) notFound();
  return id;
}
