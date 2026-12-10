#!/usr/bin/env bash
# PreToolUse（Edit / Write / NotebookEdit / Bash）の hook。
# main / master / develop ブランチでの開発作業を拒否する。
#
# 拒否するもの（保護ブランチにいるとき）:
#   1. Edit / Write / NotebookEdit による、このリポジトリ内のファイルの編集・追加
#   2. Bash の git commit
#
# 許可するもの:
#   - このリポジトリの外のファイル（一時ファイルなど）
#   - .gitignore の対象ファイル（コミットされないため）
#   - detached HEAD（rebase の途中など）
#
# 注意: Bash でのファイル書き換え（> や sed -i など）は検知しない。コミットの段階で止める。
#       "git switch -c x && git commit" のように 1 行にまとめると、実行前のブランチで判定する。
#       jq が無い環境では何も判定せず、素通りする。

PROTECTED_BRANCHES='main master develop'

input=$(cat)
field() { printf '%s' "$input" | jq -r "$1 // empty"; }

tool=$(field '.tool_name')
cwd=$(field '.cwd')
project=${CLAUDE_PROJECT_DIR:-$cwd}

# そのディレクトリが属するリポジトリの .git の場所。worktree でも本体と同じ値になる
repo_of() { git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null; }

# $1 のディレクトリがこのプロジェクトのリポジトリで、保護ブランチにいれば、ブランチ名を出力する
protected_branch() {
  local repo branch name
  repo=$(repo_of "$1")
  [ -n "$repo" ] && [ "$repo" = "$(repo_of "$project")" ] || return 1
  branch=$(git -C "$1" branch --show-current 2>/dev/null)
  for name in $PROTECTED_BRANCHES; do
    if [ "$branch" = "$name" ]; then
      printf '%s' "$branch"
      return 0
    fi
  done
  return 1
}

# 実行を拒否して終了する。理由は Claude に伝わるので、次にやることまで書く
deny() {
  jq -n --arg reason "このプロジェクトの hook が、$1 ブランチでの$2を拒否しました。git switch -c feature/<作業内容> で作業ブランチを作ってから、やり直してください。" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: $reason
    }
  }'
  exit 0
}

case "$tool" in
  Edit | Write | NotebookEdit)
    path=$(field '.tool_input.file_path // .tool_input.notebook_path')
    [ -n "$path" ] || exit 0
    [[ $path = /* ]] || path="$cwd/$path"

    # ブランチは「編集対象のファイルがある場所」で調べる。
    # まだ無いディレクトリへの Write は、存在する親までさかのぼる
    dir=$(dirname "$path")
    while [ ! -d "$dir" ]; do dir=$(dirname "$dir"); done

    branch=$(protected_branch "$dir") || exit 0
    git -C "$dir" check-ignore -q -- "$path" && exit 0
    deny "$branch" 'ファイルの編集・追加'
    ;;

  Bash)
    command=$(field '.tool_input.command')
    command=${command//$'\n'/;}

    # "git commit" "git -C dir commit" "git -c k=v commit" を拾う。commit-tree などは対象外
    GIT_COMMIT='(^|[;&|(])[[:space:]]*git[[:space:]]+((-[Cc][[:space:]]+[^[:space:]]+|--[^[:space:]]+)[[:space:]]+)*commit($|[[:space:];&|)])'
    [[ $command =~ $GIT_COMMIT ]] || exit 0
    matched=${BASH_REMATCH[0]}

    # -C があれば、そのディレクトリのブランチを調べる
    dir=$cwd
    GIT_DIR_OPTION='-C[[:space:]]+([^[:space:]]+)'
    if [[ $matched =~ $GIT_DIR_OPTION ]]; then
      target=${BASH_REMATCH[1]//[\"\']/}
      [[ $target = /* ]] || target="$cwd/$target"
      [ -d "$target" ] && dir=$target
    fi

    branch=$(protected_branch "$dir") || exit 0
    deny "$branch" 'コミット'
    ;;
esac

exit 0
