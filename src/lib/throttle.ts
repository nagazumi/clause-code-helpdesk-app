// ログイン失敗の回数を数えるキー（メール・IP）。生の値を DB に残さないためにハッシュにする。
// server-only を付けない：単体でテストできる純粋な関数。kind で用途を分ける（今は "email"・"ip"）。
import { createHash, createHmac } from "node:crypto";

let warned = false;
/** テスト用：本番の警告を、もう一度出せるようにする */
export function resetPepperWarning(): void {
  warned = false;
}

/**
 * pepper（LOGIN_THROTTLE_PEPPER）があれば HMAC-SHA256、無ければ素の SHA-256（ADR-0008）。
 * 素の SHA-256 は、DB が漏れたときに IP（約43億通り）などを総当たりで戻されうるので、本番では pepper を設定する。
 * 未設定でも制限は効くので止めはしないが、本番では1回だけ警告する。
 */
export function throttleKey(kind: string, value: string, pepper: string | undefined = process.env.LOGIN_THROTTLE_PEPPER): string {
  const input = `${kind}:${value}`;
  if (pepper) return createHmac("sha256", pepper).update(input).digest("hex");
  if (process.env.NODE_ENV === "production" && !warned) {
    warned = true;
    console.warn("LOGIN_THROTTLE_PEPPER が未設定です。制限のキーが素の SHA-256 になります（本番では設定してください）。");
  }
  return createHash("sha256").update(input).digest("hex");
}
