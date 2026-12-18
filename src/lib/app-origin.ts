// 招待・リセットのリンクの先頭（https://ホスト）。リクエストの Host ヘッダは偽装できるので使わず、環境変数で決める。
// server-only を付けない：スクリプトからも使えるようにするため。
type Env = { NODE_ENV?: string; APP_ORIGIN?: string };

/** 開発では未設定なら http://localhost:3000。本番では未設定・http・パス付きなら例外（誤ったリンクを配らない） */
export function appOrigin(env: Env = process.env): string {
  const production = env.NODE_ENV === "production";
  const raw = env.APP_ORIGIN?.trim();
  if (!raw) {
    if (production) throw new Error("APP_ORIGIN が未設定です（本番では https://ホスト名 を設定する）");
    return "http://localhost:3000";
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("APP_ORIGIN が URL として読めません");
  }
  const allowed = production ? ["https:"] : ["https:", "http:"];
  if (!allowed.includes(url.protocol)) {
    throw new Error(production ? "APP_ORIGIN は https で始めてください" : "APP_ORIGIN は http か https で始めてください");
  }
  if (url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new Error("APP_ORIGIN にはパスやクエリを含めず、https://ホスト名 の形にしてください");
  }
  return url.origin;
}
