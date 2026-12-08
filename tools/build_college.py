#!/usr/bin/env python3
"""Build self-contained single-file copies of student pages for the college folder.

Why: the teacher opens files from a USB stick or email, without the shared
assets/ folder, and wants a college look (TAFE's, or the AHT showcase brand) rather than the site's own theme.

    python3 tools/build_college.py PAGE.html [PAGE.html ...] [--out DIR] [--theme tafe|showcase]

--theme picks the look of converted pages: tafe (default, the NSW TAFE look) or showcase
(the AHT brand used for demos to other colleges, tools/college/theme-showcase.css).

Default --out is build/college (git-ignored). Output names get a _college
suffix. Nothing in cert_iii/UEEEC0069/college/ is touched — review the result,
then copy it across yourself.

Two kinds of page are handled:

  Waveform-builder pages (they load assets/waveform-builder.js — the timing-diagram
  drills) and the simulators (standard .quiz-wrap skeleton, no quiz-engine) are CONVERTED: the student page's own markup and script are kept, so the
  college copy always has the same behaviour, and are dressed in the chosen theme:
    - tools/college/base.css       replaces assets/quiz-common.css (.main-wrap/.card-top-bar
                                   layout, light/dark, print; no brand)
    - tools/college/theme-<name>.css then sets the brand (palette, fonts, radii)
    - tools/college/theme-toggle.js replaces assets/theme-init.js
    - the page skeleton is rewritten (breadcrumb, .quiz-wrap, progress bar and footer
      become the college top bar and copyright line; button classes are mapped)
    - assets/waveform-builder.js (when the page uses it) and the trimmed assets/shapes.js are inlined as they are
    - the page's own <style> goes first so the theme wins any clash, and the page
      script has the student-only "← Back" breadcrumb code removed
  To change the layout of every college page, edit tools/college/base.css; for one brand,
  edit its theme-<name>.css. Then rebuild.

  Any other page (quiz-engine pages, pages with their own layout) is BUNDLED: every local <link rel=stylesheet> and <script src> is
  inlined as it is, assets/shapes.js trimmed to the sets the page asks for, and the
  breadcrumb script dropped. That keeps the site's own styling, so it is not a
  college look.

Limits: relative url(...) references inside inlined CSS are left alone (the
suite uses none); google-font <link>s stay as they are (they degrade to system
fonts offline).
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SKIP = {'breadcrumb.js'}

TAFE_FONTS = ('<link href="https://fonts.googleapis.com/css2?family=Public+Sans:ital,wght@0,400;0,600;0,700;0,800;1,400;1,600'
                 '&family=Share+Tech+Mono&display=swap" rel="stylesheet">')
SHOWCASE_FONTS = ('<link href="https://fonts.googleapis.com/css2?family=Raleway:wght@600;700;800'
                  '&family=Atkinson+Hyperlegible+Next:wght@400;500;700&family=Share+Tech+Mono&display=swap" rel="stylesheet">')
SHOWCASE_ICON = ('data:image/svg+xml,' + "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E"
                 "%3Crect width='64' height='64' rx='14' fill='%23071326'/%3E%3Cg transform='translate(5 18) scale(0.0442)'%3E"
                 "%3Cpath fill='%2357fd75' d='M294,10 10,524 115,524 188,391 359,391 404,300 241,300 342,117 423,263 473,163 388,10Z'/%3E"
                 "%3Cpath fill='%230ab9e2' d='M576,10 322,524 420,524 531,303 706,303 599,524 698,524 862,195 895,124 798,124 751,213 577,213 674,10Z'/%3E"
                 "%3Cpath fill='%233288dd' d='M831,55 810,102 968,102 759,524 861,524 1071,102 1174,102 1220,10 853,10Z'/%3E"
                 "%3C/g%3E%3C/svg%3E")

# --theme picks the look of the converted pages. Each theme is the shared layout (college/base.css) plus
# its own brand stylesheet laid over it, its fonts, its favicon and its saved-preference key.
THEMES = {
    'tafe': dict(css=['base.css', 'theme-tafe.css'], fonts=TAFE_FONTS, icon='data:,', key='tafe-quiz-theme'),
    # the AHT showcase brand (moodle-showcase repo, docs/brand/style-guide.md); circuit colours stay the site's own
    'showcase': dict(css=['base.css', 'theme-showcase.css'], fonts=SHOWCASE_FONTS, icon=SHOWCASE_ICON, key='showcase-quiz-theme'),
}
def top_bar(href, label):
    return f'''<div class="card-top-bar">
      <a class="back-link" href="{href}">{label}</a>
      <button class="theme-toggle" onclick="toggleTheme()" aria-label="Toggle dark and light theme">
        <span id="themeIcon">🌙</span> <span id="themeLabel">Dark Mode</span>
      </button>
    </div>
'''


COPYRIGHT = '<p class="site-copyright">&copy; 2026 Anderson Home Technology. All rights reserved.</p>'


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def trim_shapes(js, page):
    """Keep only the SETS entries named in the page's Shapes.use(...) calls."""
    wanted = set()
    for call in re.findall(r'Shapes\.use\(([^;]*?)\)\s*;', page):
        wanted.update(re.findall(r'[\'"]([a-z0-9-]+)[\'"]', call))
    head, rest = js.split('var SETS = {', 1)
    body, tail = rest.split('\n  };', 1)
    lines = [l for l in body.split('\n') if l.strip()]
    keep = [l for l in lines if re.match(r'\s*"([^"]+)":', l) and re.match(r'\s*"([^"]+)":', l).group(1) in wanted]
    if keep:
        keep[-1] = keep[-1].rstrip(',')
    return head + 'var SETS = {\n' + '\n'.join(keep) + '\n  };' + tail


def uses(page, name):
    """True if the page loads assets/<name> with a real <script src> — not merely mentions it in a comment."""
    return re.search(r'<script[^>]*\bsrc="[^"]*' + re.escape(name) + '"', page) is not None


def inline_js(js):
    return '<script>\n' + js.replace('</script', '<\\/script') + '\n</script>'


def sub_once(pattern, repl, text, what, flags=re.S, path=''):
    """re.sub that insists the pattern is found — a student page that no longer matches the
    skeleton this tool expects should fail loudly, not produce a quietly broken college page."""
    new, n = re.subn(pattern, repl, text, count=1, flags=flags)
    if n != 1:
        raise SystemExit(f'build_college: could not find {what} in {path or "the page"} — update tools/build_college.py')
    return new


def build_college(path, out_dir, theme='tafe'):
    """Convert a waveform-builder student page into a standalone college page."""
    look = THEMES[theme]
    page = read(path)
    base = os.path.dirname(os.path.abspath(path))
    asset = lambda name: read(os.path.join(ROOT, 'cert_iii', 'assets', name))
    # exercise pages go back to the exercises list, simulators to the simulators list, resources to the menu
    if '/resources/' in os.path.abspath(path):
        back = ('./index.html', '← Menu')
    elif 'simulator' in os.path.basename(path) or 'explorer' in os.path.basename(path):   # explorers are listed with the simulators
        back = ('./simulators.html', '← All simulators')
    else:
        back = ('./exercises.html', '← All exercises')

    title = re.search(r'<title>.*?</title>', page, re.S).group(0)
    page_css = '\n'.join(re.findall(r'<style>(.*?)</style>', page, re.S))
    theme_css = '\n'.join(read(os.path.join(HERE, 'college', f)) for f in look['css'])
    theme_js = read(os.path.join(HERE, 'college', 'theme-toggle.js')).replace('tafe-quiz-theme', look['key'])
    shapes = trim_shapes(asset('shapes.js'), page) if uses(page, 'shapes.js') else ''
    # a quiz-engine page draws with the engine's own classes (options, progress dots, summary, working box…),
    # and a page with the shared zoom modal uses its classes too: quiz-common.css goes first as the base layer,
    # so anything the theme does not restyle still works
    # quiz-common.css is dark-first (:root) with its light set under :root[data-theme="light"], but the college
    # switch is body.dark-theme, so the light set is flipped to body:not(.dark-theme) — otherwise light mode
    # keeps the dark circuit colours. The theme's own core colours (background, panel, text…) are dropped from
    # that light set so the theme decides them.
    def college_base():
        qc = asset('quiz-common.css').replace(':root[data-theme="light"]', 'body:not(.dark-theme)')
        theme_vars = set(re.findall(r'(--[a-z0-9-]+)\s*:', theme_css))
        def drop_theme_vars(m):
            keep = [l for l in m.group(2).split('\n') if not (re.match(r'\s*(--[a-z0-9-]+)\s*:', l) and re.match(r'\s*(--[a-z0-9-]+)\s*:', l).group(1) in theme_vars)]
            return m.group(1) + '\n'.join(keep) + m.group(3)
        return re.sub(r'(body:not\(\.dark-theme\)\s*\{)(.*?)(\n\})', drop_theme_vars, qc, count=1, flags=re.S)
    # a quiz-engine page draws with the engine's own classes (options, progress dots, summary, working box…),
    # and a page with the shared zoom modal uses its classes too: quiz-common.css goes first as the base layer,
    # so anything the theme does not restyle still works. A resources current-flow simulator (a circuit panel,
    # no quiz engine) draws with the site's full component palette (wires, current flow, R / C / D / Q colours,
    # the AC/DC buttons), so it gets the same base layer.
    # A page with its own .main-wrap layout is built from quiz-common.css's classes (cards, panel labels,
    # buttons, circuit panels), so it gets the base layer as well.
    if (uses(page, 'quiz-engine.js') or 'class="diagram-modal"' in page
            or ('/resources/' in os.path.abspath(path) and 'class="circuit-panel"' in page)
            or '<div class="main-wrap">' in page):
        base_css = college_base()
    else:
        base_css = ''
    # the student pages are dark-first (:root) with a light override under :root[data-theme="light"]; the college
    # pages are light-first with body.dark-theme, so a page that uses that pattern is flipped to match
    if ':root[data-theme="light"]' in page_css:
        page_css = re.sub(r':root\s*\{', 'body.dark-theme {', page_css)
        page_css = page_css.replace(':root[data-theme="light"]', ':root')

    body_at = re.search(r'</head>\s*<body', page).end() - len('<body')   # the real tag, not text in a comment or a style
    body = page[body_at:page.rindex('</body>')]
    body = re.sub(r'<div class="crumb"[^>]*></div>\s*', '', body)
    body = re.sub(r'<footer>.*?</footer>\s*', '', body, flags=re.S)
    body = re.sub(r'<a id="menuLink"[^>]*>.*?</a>\s*', '', body, flags=re.S)                 # the student-only "← Back" link
    body = re.sub(r'<div class="back-link-row">\s*<a id="backLink"[^>]*>.*?</a>\s*</div>\s*', '', body, flags=re.S)   # …or its "backLink" form
    body = re.sub(r"\n\s*if \(history\.length > 1\) \{ document\.getElementById\('backLink'\)[^\n]*", '', body)
    body = re.sub(r'<div class="progress-wrap"[^>]*>\s*</div>\s*', '', body, count=1)        # a progress bar left empty (builders, simulators)
    if re.search(r'<div class="quiz-wrap single-col" id="quizWrap" [^>]+>', body):
        # a quiz behind a picker (e.g. rearranging formulas): the picker comes first and the quiz wrapper
        # starts hidden, shown by the page script. Both go inside one .main-wrap with the top bar at its top;
        # the wrapper keeps its id and style (the script toggles it) but loses the student layout classes.
        body = sub_once(r'(</header>\s*)', lambda m: m.group(1) + '<div class="main-wrap">\n    ' + top_bar(*back) + '\n    ', body, 'the end of the <header>', path=path)
        body = sub_once(r'<div class="quiz-wrap single-col" (id="quizWrap" [^>]+)>\s*(?:<!--.*?-->\s*)*<div class="questions-col">\s*',
                        r'<div \1>\n    ', body, 'the hidden .quiz-wrap / .questions-col wrapper', path=path)
    elif '<div class="main-wrap">' in body:
        # a page with its own .main-wrap layout (e.g. the rotary encoder explorer): it gets the wide college
        # layout (its own width rule loses to the theme's), with the top bar first inside it
        body = sub_once(r'<div class="main-wrap">\s*', lambda m: '<div class="main-wrap wide">\n    ' + top_bar(*back) + '\n    ', body, 'the .main-wrap', path=path)
    elif 'quiz-wrap single-col' in body:
        body = sub_once(r'<div class="quiz-wrap single-col" id="quizWrap">\s*(?:<!--.*?-->\s*)*<div class="questions-col">\s*',
                        '<div class="main-wrap">\n    ' + top_bar(*back) + '\n    ', body, 'the .quiz-wrap / .questions-col wrapper', path=path)
        # the wrapper ends before #printWorksheet, the page script, or a hidden <svg> of shape defs
        body = sub_once(r'\s*</div>\s*</div>(?=(?:\s*<!--.*?-->)*\s*(?:<div id="printWorksheet"|<script|<svg))', '\n  </div>', body, 'the end of the wrapper (before #printWorksheet, the page script or a hidden defs <svg>)', path=path)
    else:
        # a heading followed by free-form content (a gallery): the heading and everything after it, up to the
        # first script, go inside a wide .main-wrap, with the top bar under the heading
        body = sub_once(r'(<header>.*?</header>)', lambda m: '<div class="main-wrap wide">\n  ' + m.group(1) + '\n\n  ' + top_bar(*back), body, 'the <header>', path=path)
        body = sub_once(r'(?=\s*<script)', '\n  </div>\n', body, 'the first script (end of the page content)', path=path)
    body = re.sub(r'btn btn-(?:shuffle|summary)', 'btn btn-secondary', body)
    body = body.replace('class="btn" id="printBtn"', 'class="btn btn-secondary" id="printBtn"')

    # drop the student-only breadcrumb "← Back" code from every inline script, and put the theme toggle
    # (the college pages' dark/light switch) in front of the last one
    back_code = r"\n\s*if \(history\.length > 1\) \{[^}]*menuLink[^}]*\}\s*\n\s*function goBack\(e\)[^\n]*\n"
    # …or the other way round: goBack first, then (after comments) the block that shows the link
    back_code_2 = r"\n\s*function goBack\(e\)[^\n]*\n(?:\s*//[^\n]*\n)*\s*if \(history\.length > 1\) \{[^}]*menuLink[^}]*\}\s*\n"
    # …or the block that shows the link on its own (with its comment lines), wherever goBack is: the link is
    # gone from the college page, so left in, it stops the page script on a missing element
    back_code_3 = r"\n(?:[ \t]*//[^\n]*\n)*[ \t]*if \(history\.length > 1\) \{\s*document\.getElementById\('menuLink'\)\.style\.display = '';\s*\}[ \t]*(?=\n)"
    strip_back = lambda js: re.sub(back_code_3, '', re.sub(back_code_2, '\n', re.sub(back_code, '\n', js)))
    body = re.sub(r'<script>(.*?)</script>', lambda m: '<script>' + strip_back(m.group(1)) + '</script>', body, flags=re.S)
    last = list(re.finditer(r'<script>', body))[-1]   # after the page markup, so the toggle button exists when it first runs
    body = body[:last.start()] + inline_js(theme_js) + '\n  ' + body[last.start():]

    head = ('<!DOCTYPE html>\n<html lang="en">\n\n<head>\n  <meta charset="UTF-8">\n'
            '  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n'
            f'  {title}\n  {look["fonts"]}\n  <link rel="icon" href="{look["icon"]}">\n'
            f'  <style>\n{base_css}\n{page_css}\n{theme_css}\n  </style>\n')
    if shapes:
        head += '  ' + inline_js(shapes) + '\n'
    # inplace-zoom.js: loaded by the sims directly, and fetched by quiz-engine.js at run time — which a
    # bundled page can't do, so it goes in whenever the engine does
    for lib in ('inplace-zoom.js', 'quiz-engine.js', 'interactive-circuit.js', 'waveform-builder.js'):
        if uses(page, lib) or (lib == 'inplace-zoom.js' and uses(page, 'quiz-engine.js')):
            head += '  ' + inline_js(asset(lib)) + '\n'
    head += '</head>\n\n'
    out_html = head + body.rstrip() + '\n  ' + COPYRIGHT + '\n</body>\n\n</html>\n'

    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, os.path.basename(path)[:-5] + '_college.html')
    with open(out, 'w', encoding='utf-8') as f:
        f.write(out_html)
    return out


def bundle(path, out_dir):
    """Inline every local stylesheet and script as it is (site styling, not the college theme)."""
    page = read(path)
    base = os.path.dirname(os.path.abspath(path))

    def script(m):
        src = m.group(1)
        if re.match(r'[a-z]+:|//', src):
            return m.group(0)
        name = os.path.basename(src)
        if name in SKIP:
            return ''
        js = read(os.path.normpath(os.path.join(base, src)))
        if name == 'shapes.js':
            js = trim_shapes(js, page)
        if name == 'quiz-engine.js':   # the engine fetches inplace-zoom.js at run time; inline it alongside instead
            return inline_js(read(os.path.join(os.path.dirname(os.path.normpath(os.path.join(base, src))), 'inplace-zoom.js'))) + '\n' + inline_js(js)
        return inline_js(js)

    def css(m):
        tag = m.group(0)
        h = re.search(r'href="([^"]+)"', tag)
        if not h or re.match(r'[a-z]+:|//', h.group(1)) or 'stylesheet' not in tag:
            return tag
        return '<style>\n' + read(os.path.normpath(os.path.join(base, h.group(1)))) + '\n</style>'

    page = re.sub(r'<script\s+src="([^"]+)"[^>]*>\s*</script>', script, page)
    page = re.sub(r'<link\b[^>]*>', css, page)
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, os.path.basename(path)[:-5] + '_college.html')
    with open(out, 'w', encoding='utf-8') as f:
        f.write(page)
    return out


def converts(page):
    """Pages with the standard student skeleton (.quiz-wrap single-col) — the waveform builders, the
    simulators and the single-column quiz-engine pages — are converted, as are gallery pages (a heading and
    free-form content, e.g. the IC reference) and pages with a header and their own .main-wrap layout (e.g. the
    rotary encoder explorer). Pages with a two-column circuit panel are bundled."""
    return (uses(page, 'waveform-builder.js') or 'quiz-wrap single-col' in page
            or ('class="crumb"' in page and '<header>' in page))


def build(path, out_dir, theme='tafe'):
    if converts(read(path)):
        return build_college(path, out_dir, theme)
    return bundle(path, out_dir)


def main(argv):
    out_dir = os.path.join(ROOT, 'build', 'college')
    if '--out' in argv:
        i = argv.index('--out')
        out_dir = argv[i + 1]
        del argv[i:i + 2]
    theme = 'tafe'
    if '--theme' in argv:
        i = argv.index('--theme')
        theme = argv[i + 1]
        del argv[i:i + 2]
        if theme not in THEMES:
            print(f'Unknown theme {theme!r}; choose from {", ".join(THEMES)}')
            return 2
    if not argv:
        print(__doc__)
        return 2
    for p in argv:
        o = build(p, out_dir, theme)
        print(f'{p} -> {o} ({os.path.getsize(o) // 1024} KB)')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
