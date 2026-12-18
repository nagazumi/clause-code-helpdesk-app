// 自己登録を開けるか。環境変数 ALLOW_SIGNUP=1 のときだけ true（既定は閉じている）。
// 判定はここ1か所にまとめ、ページ・ログイン画面のリンク・Server Action・lib/signup が同じ関数を呼ぶ（ADR-0009）。
// server-only を付けない：単体でテストできる純粋な関数。
export function isSignupAllowed(env: Record<string, string | undefined> = process.env): boolean {
  return env.ALLOW_SIGNUP === "1";
}
