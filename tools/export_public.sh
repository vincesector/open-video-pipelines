#!/usr/bin/env bash
# Export the allowlisted, git-tracked files to a folder, then run the leak scan on it.
#
#   tools/export_public.sh <dest> [--init --author "Name <email>"] [--denylist F] [--logo-refs D]
#
# Never pushes. Never runs git in <dest> unless --init is given, which runs `git init -b main` and makes
# one commit with the given author. If the leak scan finds anything the script exits non-zero and
# (with --init) makes no commit.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="" INIT=0 AUTHOR="" SCAN_ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --init) INIT=1 ;;
    --author) AUTHOR="${2:-}"; shift ;;
    --denylist) SCAN_ARGS+=(--denylist "${2:-}"); shift ;;
    --logo-refs) SCAN_ARGS+=(--logo-refs "${2:-}"); shift ;;
    -h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "unknown option: $1" >&2; exit 2 ;;
    *) [ -z "$DEST" ] && DEST="$1" || { echo "only one destination allowed" >&2; exit 2; } ;;
  esac
  shift
done
[ -n "$DEST" ] || { echo "usage: export_public.sh <dest> [--init --author \"Name <email>\"]" >&2; exit 2; }
if [ "$INIT" -eq 1 ] && ! [[ "$AUTHOR" =~ ^.+\ \<[^\<\>]+\>$ ]]; then
  echo "--init needs --author \"Name <email>\"" >&2; exit 2
fi
if [ -e "$DEST" ] && [ -n "$(ls -A "$DEST" 2>/dev/null)" ]; then
  echo "destination $DEST exists and is not empty; pick a fresh folder" >&2; exit 2
fi

ALLOW="$REPO/tools/export_allowlist.txt"
INCLUDES=() EXCLUDES=()
while IFS= read -r line; do
  line="${line%%#*}"; line="$(echo "$line" | sed 's/[[:space:]]*$//')"
  [ -z "$line" ] && continue
  if [ "${line:0:1}" = "!" ]; then EXCLUDES+=(":(exclude,glob)${line:1}")
  else INCLUDES+=("$line"); fi
done < "$ALLOW"

mkdir -p "$DEST"
DEST="$(cd "$DEST" && pwd)"
cd "$REPO"
# only tracked files, so untracked junk never ships; a missing include path is not an error
FILES="$(git ls-files -z -- ${INCLUDES[@]+"${INCLUDES[@]}"} ${EXCLUDES[@]+"${EXCLUDES[@]}"} | tr '\0' '\n')"
[ -n "$FILES" ] || { echo "no tracked files match the allowlist" >&2; exit 1; }
n=0
while IFS= read -r f; do
  [ -f "$f" ] || continue
  mkdir -p "$DEST/$(dirname "$f")"
  cp -p "$f" "$DEST/$f"
  n=$((n + 1))
done <<< "$FILES"
echo "export: $n file(s) copied to $DEST"

if ! python3 "$REPO/tools/leak_scan.py" "$DEST" ${SCAN_ARGS[@]+"${SCAN_ARGS[@]}"}; then
  echo "export: leak scan FAILED. Fix the findings, then export again into a fresh folder." >&2
  exit 1
fi

if [ "$INIT" -eq 1 ]; then
  name="${AUTHOR% <*}"; email="${AUTHOR##*<}"; email="${email%>}"
  cd "$DEST"
  git init -q -b main
  git add -A
  GIT_AUTHOR_NAME="$name" GIT_AUTHOR_EMAIL="$email" GIT_COMMITTER_NAME="$name" GIT_COMMITTER_EMAIL="$email" \
    git commit -q -m "Initial release"
  echo "export: git repo initialised in $DEST with one commit by $name. Nothing was pushed."
fi
