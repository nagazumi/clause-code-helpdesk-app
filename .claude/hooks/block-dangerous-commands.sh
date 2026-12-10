#!/usr/bin/env bash
# PreToolUse（Bash）の hook。危険なコマンドを実行前に検知して拒否する。
#
# 拒否するもの:
#   1. rm -rf（再帰 -r / -R / --recursive と、強制 -f / --force の両方が付いた rm）
#   2. git push の強制（-f / --force / --force-with-lease / +ブランチ）
#   3. DROP TABLE（大文字小文字は区別しない）
#
# 入力: stdin に hook の JSON（.tool_input.command に実行しようとしているコマンド）
# 出力: 判断（deny / ask / allow）を JSON で stdout に出して exit 0。何も出さずに exit 0 なら、通常の権限チェックに任せる
#       （JSON は exit 0 のときだけ読まれる。exit 2 で終わると JSON は無視される）
#
# 将来、確認（ask）にしたいコマンドを足すときは、下の「判定」に ask を呼ぶ if を足す。例:
#   if matches_i 'delete[[:space:]]+from'; then ask 'DELETE FROM'; fi
# （matches は大文字小文字を区別する。SQL のように区別したくないときは matches_i を使う）
#
# 注意: コマンド全体の文字列を見るので、コミットメッセージなどに書いた文字列にも反応する。
#       文字列を組み立ててから実行する書き方（base64 など）は検知できない。誤操作の防止が目的。
#       jq が無い環境では何も判定せず、素通りする。

command=$(jq -r '.tool_input.command // empty')

# 改行は空白にして、複数行のコマンド（ヒアドキュメントの SQL など）も 1 行として判定する
command=${command//$'\n'/ }

# 先頭、または英数字・_ . - 以外の文字の直後にある rm だけを対象にする（"perform -rf" のような語の途中を除く）
RM='(^|[^[:alnum:]_.-])rm[[:space:]]+(.*[[:space:]])?'
# "-r" "-rf" "-fr" のようなまとまったフラグも拾うため、フラグの前後に英字を許す
RM_RECURSIVE="${RM}(-[a-zA-Z]*[rR][a-zA-Z]*|--recursive)([[:space:]]|\$)"
RM_FORCE="${RM}(-[a-zA-Z]*f[a-zA-Z]*|--force)([[:space:]]|\$)"

# "git push" と "git -C dir push" の両方を拾う。強制は -f（-uf も）、--force 系、+ブランチ
GIT_PUSH_FORCE='git[[:space:]]+(.*[[:space:]])?push[[:space:]]+(.*[[:space:]])?(-[a-zA-Z]*f[a-zA-Z]*|--force[^[:space:]]*|\+[^[:space:]]+)([[:space:]]|$)'

DROP_TABLE='drop[[:space:]]+table'

# 判断を JSON で返して終了する。$1 = deny | ask | allow、$2 = 理由（Claude とユーザーに伝わる）
# 理由に " などが入っても壊れないよう、JSON は jq で組み立てる
decide() {
  jq -n --arg decision "$1" --arg reason "$2" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: $decision,
      permissionDecisionReason: $reason
    }
  }'
  exit 0
}

# 実行を拒否する
deny() {
  decide deny "このプロジェクトの hook が $1 を拒否しました。必要な場合は、ユーザーが自分のターミナルで実行してください。"
}

# ユーザーに確認してから実行する（今は使っていない。将来用）
ask() {
  decide ask "$1 を含むコマンドです。実行してよいか確認してください。"
}

matches() { printf '%s' "$command" | grep -Eq "$1"; }
matches_i() { printf '%s' "$command" | grep -Eiq "$1"; }

# ---- 判定 ----

if matches "$RM_RECURSIVE" && matches "$RM_FORCE"; then
  deny 'rm -rf（再帰かつ強制の削除）'
fi

if matches "$GIT_PUSH_FORCE"; then
  deny 'git push --force（強制 push）'
fi

if matches_i "$DROP_TABLE"; then
  deny 'DROP TABLE'
fi

exit 0
