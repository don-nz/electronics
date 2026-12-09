#!/bin/bash
# Live preview while editing a unit's drawings: tools/section_quizzes/preview.sh ueeec0028   (details in preview.py)
exec python3 "$(cd "$(dirname "$0")" && pwd)/preview.py" "$@"
