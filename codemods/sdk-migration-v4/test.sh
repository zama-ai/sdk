#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
MAIN_REPO_ROOT=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null | sed 's|/\.git$||' || true)
PATH="$PWD/node_modules/.bin:$PWD/../../node_modules/.bin:${MAIN_REPO_ROOT:+$MAIN_REPO_ROOT/node_modules/.bin:}$PATH"

rc=0
for f in scripts/*.ts; do
  name=$(basename "$f" .ts)
  echo "==> $name"
  if ! codemod jssg test -l tsx --strictness ast "$@" "$f" "tests/$name"; then
    rc=1
  fi
done

echo "==> ast-grep rules (ast-grep test)"
if ! ast-grep test; then
  rc=1
fi

echo "==> end-to-end chain (tests/_e2e)"
if ! node test-e2e.mjs; then
  rc=1
fi

exit "$rc"
