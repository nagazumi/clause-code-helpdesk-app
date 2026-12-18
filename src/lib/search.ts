/**
 * LIKE 検索の検索語を、ただの文字として探せるようにする。
 * PostgreSQL の LIKE では `%`（任意の文字列）と `_`（任意の1文字）がワイルドカード、`\` が退避文字。
 * Prisma の `contains` はこれらを退避しないので、利用者が入力した `%` で全件にヒットしてしまう。
 * 検索語を `contains` に渡す前に、この関数を通す。
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}
