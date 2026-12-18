## 概要
<!-- 何を・なぜ変えたか。1〜3行 -->

## 内容
-

## 確認したこと
-

## 完了チェック
<!-- 済んだものは [x]。該当しないものは、理由を書いて [x]。未チェックの箱が残ると、CI の completion-check が失敗する -->
- [ ] 先に失敗するテストを書き、意図した理由で失敗することを確認した（既存コードへの後付けは、コードを壊してテストが失敗することを確認した）
- [ ] `npm test`・`npm run lint`・`npx tsc --noEmit`・`npm run build` が成功した
- [ ] `src/` を変えた場合は、`/code-review` を実行し、指摘を処理した
- [ ] 利用者から見える変更は CHANGELOG.md に、状況の変化は HANDOVER.md・README・CLAUDE.md に反映した
- [ ] 重要な判断は ADR（`docs/adr/`）に残した

<!--
免除：機械の検査（ADR・テスト・CHANGELOG・HANDOVER）を満たせないときだけ、次の形で1行ずつ書く。理由が空だと無効。
免除を使った PR は、Claude は自分でマージせず、人間がマージする。

ADR: 不要 - 理由
テスト: 不要 - 理由
CHANGELOG: 不要 - 理由
HANDOVER: 不要 - 理由
-->
