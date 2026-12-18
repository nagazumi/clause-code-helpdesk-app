// URL.hostname の表記（IPv6 は角括弧付き）
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * テストが接続してよい DB かを確かめる。次の両方を満たすものだけを通す。
 * - 手元のマシン上の DB（localhost / 127.0.0.1 / ::1）
 * - DB 名（URL のパス）が `_test` で終わる
 * テストは各ケースの前に全テーブルを空にするので、開発用の DB や、シェルに残った環境変数が
 * 指す別のサーバーに向いたまま走らせると、データが全て消える。その事故を、接続する前に止める。
 */
export function assertTestDatabaseUrl(raw: string | undefined): string {
  if (!raw) {
    throw new Error("TEST_DATABASE_URL が未設定です（.env.test を確認してください）");
  }

  let databaseName: string;
  let hostname: string;
  try {
    const url = new URL(raw);
    databaseName = url.pathname.replace(/^\//, "");
    hostname = url.hostname;
  } catch {
    throw new Error("TEST_DATABASE_URL が URL として読めません（.env.test を確認してください）");
  }

  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(
      `テスト用 DB は手元のマシン（localhost / 127.0.0.1 / ::1）のものだけ使えます（現在: "${hostname}"）。` +
        "他のサーバーのデータを消さないため、実行を中止しました。",
    );
  }

  // クエリ文字列（?...）は URL.pathname に含まれないので、名前だけで判定できる
  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `テスト用 DB の名前は _test で終わる必要があります（現在: "${databaseName}"）。` +
        "開発用の DB を消さないため、実行を中止しました。",
    );
  }
  return raw;
}
