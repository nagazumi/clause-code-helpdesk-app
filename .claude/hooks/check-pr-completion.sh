#!/usr/bin/env bash
# PreToolUse（Bash）の hook。PR の完了判定を、PR を作る前・マージする前に検査する。
# 判定の中身は scripts/check-pr.mjs（CI の completion-check ジョブと同じもの）。方針は docs/adr/0003 を参照。
#
#   gh pr create  完了の基準（ADR・テスト・CHANGELOG・HANDOVER・完了チェック）を満たさなければ拒否する。
#                 PR 本文は、コマンド文字列（--body や HEREDOC）から読む。
#   gh pr merge   Claude が自分でマージしてよい条件（CLAUDE.md「自走の範囲」）を満たさなければ、
#                 拒否ではなく「確認」にする。人間が明示的に頼んだマージは、確認を通せばできる。
#
# 検査そのものができないとき（origin/main が無い、gh が使えない、など）:
#   gh pr create は通す（検査の不具合で、PR が作れなくならないように）。gh pr merge は確認にする。
# 注意: jq が無い環境では何も判定せず、素通りする（他の hook と同じ）。CI の completion-check が最終の検査になる。

input=$(cat)
field() { printf '%s' "$input" | jq -r "$1 // empty"; }

[ "$(field '.tool_name')" = "Bash" ] || exit 0
command=$(field '.tool_input.command')
cwd=$(field '.cwd')
project=${CLAUDE_PROJECT_DIR:-$cwd}
script="$project/scripts/check-pr.mjs"
[ -f "$script" ] || exit 0

# 複数行のコマンドも、行の先頭の "gh pr ..." を拾えるよう、改行を ; にして判定する
flat=${command//$'\n'/;}
GH_PR_CREATE='(^|[;&|(])[[:space:]]*gh[[:space:]]+pr[[:space:]]+create($|[[:space:];&|)])'
GH_PR_MERGE='(^|[;&|(])[[:space:]]*gh[[:space:]]+pr[[:space:]]+merge($|[[:space:];&|)])'

# $1: deny / ask、$2: 理由
respond() {
  jq -n --arg decision "$1" --arg reason "$2" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: $decision,
      permissionDecisionReason: $reason
    }
  }'
  exit 0
}

if [[ $flat =~ $GH_PR_CREATE ]]; then
  cd "$cwd" 2>/dev/null || exit 0
  output=$(printf '%s' "$command" | node "$script" --base origin/main --body-stdin 2>&1)
  code=$?
  [ "$code" -eq 1 ] || exit 0
  respond deny "PR の完了の基準を満たしていません。直してから、gh pr create をやり直してください（本文には「## 完了チェック」と、必要なら「項目: 不要 - 理由」を書く）。
$output"
fi

if [[ $flat =~ $GH_PR_MERGE ]]; then
  cd "$cwd" 2>/dev/null || exit 0
  # "gh pr merge 12 --merge" の 12 を取り出す（無ければ、現在のブランチの PR）
  number=
  MERGE_NUMBER='gh[[:space:]]+pr[[:space:]]+merge[[:space:]]+([0-9]+)'
  [[ $flat =~ $MERGE_NUMBER ]] && number=${BASH_REMATCH[1]}
  output=$(node "$script" --merge $number 2>&1)
  code=$?
  [ "$code" -eq 0 ] && exit 0
  respond ask "この PR は、Claude が自分でマージしてよい条件（CLAUDE.md「自走の範囲」）を満たしていない、または確認できませんでした。人間が頼んだマージなら、そのまま許可してください。
$output"
fi

exit 0
