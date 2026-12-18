#!/usr/bin/env node
// PR の完了判定を機械的に検査する。CI の completion-check ジョブと、
// Claude Code のフック（.claude/hooks/check-pr-completion.sh）が、同じ関数を使う。
// 方針は docs/adr/0003-mechanical-completion-checks.md を参照。
//
// 使い方:
//   node scripts/check-pr.mjs --base origin/main [--body-stdin]   差分と PR 本文を検査する（違反があれば終了コード 1）
//   node scripts/check-pr.mjs --merge [PR番号]                    Claude が自分でマージしてよいかを調べる（妨げがあれば 1）
// PR 本文は環境変数 PR_BODY か --body-stdin、ブランチ名は PR_BRANCH（無ければ現在のブランチ）から読む。
// 終了コード 2 は、検査そのものができなかったとき（git や gh の失敗など）。

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// ADR を書くべき変更：後から戻しにくいファイル。package.json は dependencies の差分だけで判定する
const ADR_TRIGGERS = [
  /^prisma\/schema\.prisma$/,
  /^prisma\/migrations\//,
  /^\.github\/workflows\//,
  /^src\/lib\/(auth|session)\.ts$/,
  /^next\.config\.ts$/,
  /^\.claude\/(settings\.json|hooks\/)/,
  /^scripts\/check-/,
];
// HANDOVER.md に反映すべき変更：上に加えて、環境・配備に関わるファイル
const HANDOVER_TRIGGERS = [...ADR_TRIGGERS, /^\.env\.example$/, /^docker-compose\.yml$/, /^Dockerfile$/];
// テストを求める変更：データ層と Server Action（画面のコンポーネントは Vitest で描画できない）
const LOGIC_FILES = [/^src\/lib\//, /^src\/app\/actions\//];
// Claude が自分でマージしてはいけないパス（認証・認可・セッション・内部情報の遮断・スキーマ）
const SENSITIVE_FILES = [/^src\/lib\/(auth|session|portal)\.ts$/, /^prisma\//];

const ADR_FILE = /^docs\/adr\/\d{4}-.+\.md$/;
const AUTO_MERGEABLE_BRANCH = /^(docs|test|fix)\//;
const WAIVER_ITEMS = ["ADR", "テスト", "CHANGELOG", "HANDOVER"];

const matchesAny = (patterns, file) => patterns.some((p) => p.test(file));
const isTestFile = (file) => file.startsWith("tests/");
const isSrcFile = (file) => file.startsWith("src/") && !file.startsWith("src/generated/");

/** PR 本文の『項目: 不要 - 理由』の行を読む。理由が空のものは無効。Map<項目, 理由> */
export function parseWaivers(body) {
  const waivers = new Map();
  // 改行をまたがないよう、空白は [ \t] で書く（次の行を理由と読み違えない）
  const pattern = new RegExp(`^[ \\t]*(${WAIVER_ITEMS.join("|")})[ \\t]*[:：][ \\t]*不要[ \\t]*[-－ー—–][ \\t]*(\\S.*?)[ \\t]*$`, "gm");
  for (const match of body.matchAll(pattern)) waivers.set(match[1], match[2]);
  return waivers;
}

/** 『## 完了チェック』の見出しと、その後ろのチェックボックスの数 */
export function checklistStatus(body) {
  // 行頭とは限らない（gh pr create --body "## 完了チェック のように、コマンドの途中に現れる）
  const heading = /#{1,6}[ \t]*完了チェック.*$/m.exec(body);
  if (!heading) return { hasSection: false, total: 0, unchecked: 0 };
  const boxes = [...body.slice(heading.index).matchAll(/^[ \t]*[-*][ \t]+\[([ xX])\]/gm)];
  return { hasSection: true, total: boxes.length, unchecked: boxes.filter((b) => b[1] === " ").length };
}

/** package.json の dependencies（devDependencies は含まない）が変わったか */
export function dependenciesChanged(baseText, headText) {
  const deps = (text) => JSON.stringify(Object.entries(text ? (JSON.parse(text).dependencies ?? {}) : {}).sort());
  return deps(baseText) !== deps(headText);
}

/** 差分と PR 本文から、完了の基準を満たしていない点を返す。使った免除も返す */
export function checkPr({ changedFiles, body, branch, dependenciesChanged: depsChanged }) {
  const violations = [];
  const waived = [];
  const waivers = parseWaivers(body);

  // 満たせない項目は、免除（理由付き）があれば許し、使った免除を記録する
  const require = (item, satisfied, message) => {
    if (satisfied) return;
    if (waivers.has(item)) waived.push(item);
    else violations.push(`${message}（満たせない場合は、PR 本文に「${item}: 不要 - 理由」と書く）`);
  };

  const checklist = checklistStatus(body);
  if (!checklist.hasSection || checklist.total === 0) {
    violations.push("PR 本文に「## 完了チェック」の見出しと、チェックボックスがありません");
  } else if (checklist.unchecked > 0) {
    violations.push(`完了チェックに未チェックの項目が ${checklist.unchecked} 件あります（済んだものは [x]、該当しないものは理由を書いて [x]）`);
  }

  const adrTriggered = changedFiles.filter((f) => matchesAny(ADR_TRIGGERS, f));
  if (depsChanged) adrTriggered.push("package.json（dependencies）");
  if (adrTriggered.length > 0) {
    require(
      "ADR",
      changedFiles.some((f) => ADR_FILE.test(f)),
      `後から戻しにくい変更（${adrTriggered.join("、")}）に、docs/adr/ の ADR が追加されていません`,
    );
  }

  if (changedFiles.some((f) => matchesAny(LOGIC_FILES, f))) {
    require("テスト", changedFiles.some(isTestFile), "src/lib または Server Action を変えたのに、tests/ の差分がありません");
  }

  if (/^(feature|fix)\//.test(branch) && changedFiles.some(isSrcFile)) {
    require("CHANGELOG", changedFiles.includes("CHANGELOG.md"), "利用者から見える変更（src/）なのに、CHANGELOG.md の差分がありません");
  }

  const handoverTriggered = changedFiles.filter((f) => matchesAny(HANDOVER_TRIGGERS, f));
  if (depsChanged) handoverTriggered.push("package.json（dependencies）");
  if (handoverTriggered.length > 0) {
    require(
      "HANDOVER",
      changedFiles.includes("HANDOVER.md"),
      `本番化に影響する変更（${handoverTriggered.join("、")}）なのに、HANDOVER.md の差分がありません`,
    );
  }

  return { violations, waived };
}

/** Claude が自分でマージしてよいか。妨げの一覧を返す（空なら、よい）。CLAUDE.md「自走の範囲」と対応 */
export function mergeBlockers({ branch, files, body, checksPassed }) {
  const blockers = [];
  if (!AUTO_MERGEABLE_BRANCH.test(branch)) {
    blockers.push(`${branch} は docs/ test/ fix/ ではありません。feature/ と chore/ の PR は、人間がマージします`);
  }
  if (!checksPassed) blockers.push("CI のチェックが、まだすべては成功していません（completion-check を含む）");
  const sensitive = files.filter((f) => matchesAny(SENSITIVE_FILES, f));
  if (sensitive.length > 0) {
    blockers.push(`認証・認可・セッション・内部情報・スキーマに触れています（${sensitive.join("、")}）。人間がマージします`);
  }
  if (parseWaivers(body).size > 0) blockers.push("PR 本文で免除を使っています。免除を使った PR は、人間がマージします");
  return blockers;
}

// ---- 以下は、コマンドとして実行したときだけ使う ----

const run = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

function readBody(args) {
  if (args.includes("--body-stdin")) return readFileSync(0, "utf8");
  return process.env.PR_BODY ?? "";
}

function checkDiff(base, args) {
  const changedFiles = run("git", ["diff", "--name-only", `${base}...HEAD`]).split("\n").filter(Boolean);
  const branch = process.env.PR_BRANCH || run("git", ["branch", "--show-current"]).trim();
  let baseText;
  try {
    baseText = run("git", ["show", `${base}:package.json`]);
  } catch {
    baseText = undefined;
  }
  const headText = readFileSync("package.json", "utf8");

  const { violations, waived } = checkPr({
    changedFiles,
    body: readBody(args),
    branch,
    dependenciesChanged: dependenciesChanged(baseText, headText),
  });
  for (const item of waived) console.log(`免除を使っています: ${item}（${parseWaivers(readBody(args)).get(item)}）`);
  if (violations.length === 0) {
    console.log("完了の基準を満たしています。");
    return 0;
  }
  console.log("完了の基準を満たしていません:");
  for (const v of violations) console.log(`- ${v}`);
  return 1;
}

function checkMerge(number) {
  const json = run("gh", ["pr", "view", ...(number ? [number] : []), "--json", "headRefName,files,body,statusCheckRollup"]);
  const pr = JSON.parse(json);
  const rollup = pr.statusCheckRollup ?? [];
  const passed = (c) => ["SUCCESS", "NEUTRAL", "SKIPPED"].includes(c.conclusion ?? c.state ?? "");
  const blockers = mergeBlockers({
    branch: pr.headRefName,
    files: pr.files.map((f) => f.path),
    body: pr.body ?? "",
    checksPassed: rollup.length > 0 && rollup.every(passed),
  });
  if (blockers.length === 0) {
    console.log("自分でマージしてよい条件を満たしています。");
    return 0;
  }
  console.log("自分でマージしてよい条件を満たしていません:");
  for (const b of blockers) console.log(`- ${b}`);
  return 1;
}

function main(args) {
  try {
    const baseIndex = args.indexOf("--base");
    if (baseIndex >= 0) return checkDiff(args[baseIndex + 1], args);
    const mergeIndex = args.indexOf("--merge");
    if (mergeIndex >= 0) return checkMerge(args[mergeIndex + 1]);
    console.error("使い方: node scripts/check-pr.mjs --base <ref> [--body-stdin] | --merge [PR番号]");
    return 2;
  } catch (error) {
    console.error(`検査できませんでした: ${error.message}`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
