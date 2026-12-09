#!/bin/bash
# Rebuild every quiz page of a unit after editing its drawings (<unit>/*.svg) or quiz sources (<unit>/*.src).
# usage (from anywhere):  tools/section_quizzes/rebuild.sh ueeec0028      (or ueeec0075)
here=$(cd "$(dirname "$0")" && pwd)
unit=${1:?usage: rebuild.sh <unit folder, e.g. ueeec0028>}
python3 "$here/gen.py" "$here/$unit"/*.src
