import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// .claude/hooks/check-pr-completion.sh の動作確認。一時的な git リポジトリを作り、フックを実際に実行する。
// （gh pr merge は GitHub への通信が要るので、ここでは試さない。判定そのものは check-pr.test.ts で確かめている）

const PROJECT = path.resolve(import.meta.dirname, "../..");
const HOOK = path.join(PROJECT, ".claude/hooks/check-pr-completion.sh");
const DONE = "## 完了チェック\\n- [x] テストを先に書いた\\n";

let repo: string;
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo, encoding: "utf8" });

function write(file: string, content: string) {
  mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  writeFileSync(path.join(repo, file), content);
}

/** main から枝分かれした作業ブランチで、指定のファイルを変更した状態を作る */
function setup(branch: string, changed: string[]) {
  git("init", "-q", "-b", "main");
  write("README.md", "first\n");
  write("package.json", JSON.stringify({ dependencies: {} }));
  git("add", "-A");
  git("commit", "-q", "-m", "first");
  git("update-ref", "refs/remotes/origin/main", "HEAD"); // origin/main の代わり
  git("switch", "-q", "-c", branch);
  for (const file of changed) write(file, "changed\n");
  git("add", "-A");
  git("commit", "-q", "-m", "work");
}

function runHook(command: string): string {
  const input = JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: repo });
  return execFileSync("bash", [HOOK], {
    input,
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: PROJECT },
  });
}

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), "check-pr-hook-"));
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("check-pr-completion.sh", () => {
  it("PR に関係ないコマンドは、何も出力せず通す", () => {
    setup("docs/x", ["README.md"]);
    expect(runHook("npm test")).toBe("");
    expect(runHook("gh pr view 1")).toBe("");
  });

  it("gh pr create：完了の基準を満たしていなければ拒否し、直し方を伝える", () => {
    setup("docs/x", ["prisma/schema.prisma"]);

    const out = JSON.parse(runHook('gh pr create --title t --body "概要だけ"'));

    expect(out.hookSpecificOutput.permissionDecision).toBe("deny");
    expect(out.hookSpecificOutput.permissionDecisionReason).toContain("ADR");
    expect(out.hookSpecificOutput.permissionDecisionReason).toContain("完了チェック");
  });

  it("gh pr create：基準を満たしていれば通す（HEREDOC の本文も読む）", () => {
    setup("docs/x", ["README.md"]);
    const command = `gh pr create --title t --body "$(cat <<'EOF'\n${DONE.replaceAll("\\n", "\n")}EOF\n)"`;

    expect(runHook(command)).toBe("");
  });

  it("gh pr create：理由付きの免除で通す", () => {
    setup("docs/x", ["prisma/schema.prisma"]);
    const body = `${DONE}ADR: 不要 - 列を足すだけ\\nHANDOVER: 不要 - 影響なし`;

    expect(runHook(`gh pr create --title t --body "${body.replaceAll("\\n", "\n")}"`)).toBe("");
  });

  it("origin/main が無いなど、検査できないときは、PR の作成を止めない", () => {
    setup("docs/x", ["README.md"]);
    git("update-ref", "-d", "refs/remotes/origin/main");

    expect(runHook('gh pr create --title t --body "概要だけ"')).toBe("");
  });
});
