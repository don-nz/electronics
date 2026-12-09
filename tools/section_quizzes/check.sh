#!/bin/bash
# usage: check.sh <unit>/<name> [q ...]  e.g. check.sh ueeec0075/s4a 3 7
# Builds <unit>/<name>.src, prints any uncaught page JS errors, and screenshots the listed questions to /tmp/<name>-<q>.png
here=$(cd "$(dirname "$0")" && pwd)
src=$here/${1%.src}.src; shift
out=$(python3 "$here/gen.py" "$src") || exit 1
echo "$out"
page=${out#wrote }
chrome=${CHROME:-$(command -v chromium || command -v google-chrome)}
"$chrome" --headless --disable-gpu --enable-logging=stderr --v=0 --virtual-time-budget=3000 --dump-dom "file://$page" 2>&1 >/dev/null | grep -i "uncaught" | head -5
name=$(basename "$src" .src)
for q in "$@"; do
  "$chrome" --headless --disable-gpu --window-size=1300,1100 --virtual-time-budget=4000 --screenshot="/tmp/$name-$q.png" "file://$page?q=$q" 2>/dev/null
  echo "screenshot /tmp/$name-$q.png"
done
