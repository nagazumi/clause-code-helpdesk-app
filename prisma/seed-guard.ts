// seed は全テーブルを削除してから作り直す。本番や他人のサーバーに向けて実行されないよう、
// 実行前に接続先と環境を確かめる。
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function assertSeedAllowed(databaseUrl: string | undefined, nodeEnv: string | undefined): void {
  if (nodeEnv === "production") {
    throw new Error("NODE_ENV=production では seed を実行できません（全データが消えるため）。");
  }
  if (!databaseUrl) throw new Error("DATABASE_URL が未設定です（.env.local を確認してください）。");

  let hostname: string;
  try {
    hostname = new URL(databaseUrl).hostname;
  } catch {
    // 接続情報（パスワード）を例外に含めない
    throw new Error("DATABASE_URL が URL として読めません。");
  }
  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(
      `seed は手元のマシン（localhost / 127.0.0.1 / ::1）の DB にだけ実行できます（現在: "${hostname}"）。他のサーバーのデータを消さないため、中止しました。`,
    );
  }
}
