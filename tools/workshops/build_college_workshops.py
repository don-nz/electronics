#!/usr/bin/env python3
"""College copies of the Workshops pages: self-contained single files for the teacher (USB stick / email).

    python3 tools/workshops/build_college_workshops.py  [unit/workshops/page.html ...]

With no arguments it rebuilds every page listed in PAGES. Each page is bundled by tools/build_college.py
(every local stylesheet and script inlined, so the site's own look: the circuit drawing needs quiz-common.css's
circuit classes, which the college theme doesn't have), then given a college header: a fixed breadcrumb
(unit → page) and a "← Menu" link to the college folder's index.html instead of the student "← Back".
The output goes straight into cert_iii/<unit>/college/. Add the page to that folder's index.html by hand.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import build_college  # noqa: E402

PAGES = ['cert_iii/UEEEC0075/workshops/week_03_full_wave.html']


def build(rel):
    src = ROOT / rel
    unit = src.parts[src.parts.index('cert_iii') + 1]
    out_dir = ROOT / 'cert_iii' / unit / 'college'
    out = Path(build_college.bundle(str(src), str(out_dir)))
    page = out.read_text(encoding='utf-8')

    def one(pattern, repl, what):
        nonlocal page
        page, n = re.subn(pattern, repl, page, count=1, flags=re.S)
        assert n == 1, f'{rel}: {what} not found'

    # the breadcrumb: breadcrumb.js isn't bundled, so write it out (unit → this page)
    one(r'<div class="crumb" id="crumb" data-current="([^"]+)"></div>',
        lambda m: f'<div class="crumb" id="crumb"><a href="./index.html">{unit}</a> / <span>{m.group(1)}</span></div>',
        'the #crumb div')
    # the student "← Back" (history.back, hidden on a fresh tab) becomes "← Menu" to the college index, styled as the
    # site's .menu-link (the plain .back-link has no style of its own, so it is hard to read in dark mode)
    one(r'<a id="backLink" class="back-link" href="#" onclick="goBack\(event\)" style="display:none">← Back</a>',
        '<a id="backLink" class="menu-link" href="./index.html">← Menu</a>', 'the ← Back link')
    one(r"\n\s*if \(history\.length > 1\) \{ document\.getElementById\('backLink'\)\.style\.display = ''; \}", '',
        'the Back-link script')
    out.write_text(page, encoding='utf-8')
    print(f'{rel} -> {out.relative_to(ROOT)} ({out.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    for p in sys.argv[1:] or PAGES:
        build(p)
