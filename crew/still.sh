#!/bin/sh
# Makes one small still for review and prints its path.
#   crew/still.sh qwen-1 600            frame 600 from that worker's branch
#   crew/still.sh main 600              frame 600 from main
#   crew/still.sh qwen-1 out/x.png      shrink a PNG a tool already wrote there
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
[ $# -eq 2 ] || { echo "usage: crew/still.sh <main|qwen-1|qwen-2> <frame|png path>" >&2; exit 2; }
case $1 in main) tree=$root ;; qwen-1|qwen-2) tree=$root/.worktrees/$1 ;; *) echo "unknown: $1" >&2; exit 2 ;; esac
cd "$tree"
case $2 in
  *.png) src=$2 ;;
  *) node render.js --frame "$2" >/dev/null; src=$(printf 'out/frame-%04d.png' "$2") ;;
esac
mkdir -p "$root/out/review"
dst=$root/out/review/$1-$(basename "$src")
sips -Z 640 "$src" --out "$dst" >/dev/null
echo "$dst"
