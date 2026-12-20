#!/bin/sh
# One-time setup: run from inside this folder after copying it to the Mac.
set -e
chmod +x test.sh setup.sh
[ -d .git ] || git init -b main
git add -A
git commit -m "Crew starter" >/dev/null 2>&1 || true
for n in 1 2; do
  [ -d ".worktrees/qwen-$n" ] || git worktree add -b "crew/qwen-$n" ".worktrees/qwen-$n" main
done
git worktree list
