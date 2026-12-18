/**
 * テストが接続してよい DB かを確かめる。DB 名（URL のパス）が `_test` で終わるものだけを通す。
 * テストは各ケースの前に全テーブルを空にするので、開発用の DB に向いたまま走らせると
 * データが全て消える。その事故を、接続する前に止める。
 */
export function assertTestDatabaseUrl(raw: string | undefined): string {
  if (!raw) {
    throw new Error("TEST_DATABASE_URL が未設定です（.env.test を確認してください）");
  }

  let databaseName: string;
  try {
    databaseName = new URL(raw).pathname.replace(/^\//, "");
  } catch {
    throw new Error("TEST_DATABASE_URL が URL として読めません（.env.test を確認してください）");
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
