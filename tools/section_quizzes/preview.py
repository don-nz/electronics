#!/usr/bin/env python3
"""Live preview while editing a unit's drawings (<unit>/*.svg) or quiz sources (<unit>/*.src).

Usage (from anywhere):   python3 tools/section_quizzes/preview.py ueeec0028   [port, default 8028]

Then open the printed gallery address. Leave it running: every time a .svg or .src in the unit folder is saved,
the pages are rebuilt and any open page or gallery tab refreshes itself (scroll position kept). If a saved .svg
has a typing mistake (unclosed tag, missing quote), a red banner names the file and line instead.

Gallery: every drawing in the unit, big, with
  - the area each quiz page shows (its circuitViewBox) as a dashed red frame, so you can see what will be cut off;
  - x, y of the mouse in drawing coordinates (click to copy "x,y");
  - what is under the mouse: a part and its translate, or a wire's end points and the comment above it;
  - grid and known-values toggles.
Ctrl+C to stop."""
import sys, re, json, importlib, time, threading, pathlib, http.server, socketserver, xml.etree.ElementTree as ET
from urllib.parse import urlparse

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import gen  # noqa: E402  (build(), COMMON_DEFS, SHELL)

UNIT = sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__)
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8028
UNIT_DIR = HERE / UNIT
if not UNIT_DIR.is_dir():
    sys.exit(f'no unit folder {UNIT_DIR}')

state = {'v': 0, 'error': ''}


# ───────────── rebuilding ─────────────
def check_svg(f):
    """'' if the file parses as XML, else 'file line N: message'"""
    text = f.read_text()
    try:
        ET.fromstring('<root xmlns="http://www.w3.org/2000/svg">' + text + '</root>')
        return ''
    except ET.ParseError as e:
        line, col = e.position
        return f'{f.name} line {line}: {str(e).split(":")[0]}'


def rebuild(srcs):
    errors = [m for m in (check_svg(f) for f in sorted(UNIT_DIR.glob('*.svg'))) if m]
    if not errors:
        importlib.reload(gen)  # pick up gen.py edits too
        for s in srcs:
            try:
                gen.build(str(s))
            except Exception as e:  # keep serving; show the problem in the page
                errors.append(f'{s.name}: {e}')
    state['error'] = ' · '.join(errors)
    state['v'] += 1
    print(time.strftime('%H:%M:%S'), 'rebuilt' if not errors else 'NOT rebuilt', ', '.join(s.stem for s in srcs), state['error'], flush=True)


def watch():
    def snap():
        return {f: f.stat().st_mtime for f in list(UNIT_DIR.glob('*.svg')) + list(UNIT_DIR.glob('*.src'))}
    last = snap()
    while True:
        time.sleep(0.3)
        now = snap()
        changed = [f for f in now if last.get(f) != now[f]]
        if changed:
            time.sleep(0.15)  # let the editor finish writing
            now = snap()
            if any(f.suffix == '.svg' for f in changed):
                rebuild(sorted(UNIT_DIR.glob('*.src')))
            else:
                rebuild(sorted(changed))
        last = now


# ───────────── gallery ─────────────
def figure_info():
    """fig id → {'file': svg file, 'views': {viewBox: [quiz names]}, 'pages': {quiz: url}}"""
    figs = {}
    for f in sorted(UNIT_DIR.glob('*.svg')):
        for fid in re.findall(r'<g id="(fig-[^"]+)"', f.read_text()):
            figs[fid] = {'file': f.name, 'views': {}, 'pages': {}}
    for src in sorted(UNIT_DIR.glob('*.src')):
        text = src.read_text()
        out = re.search(r'^out:\s*(\S+)', text, re.M).group(1)
        url = f'/cert_iii/{UNIT.upper()}/{out}'
        consts = {}
        for name, body in re.findall(r'const (\w+) = \{(.*?)\};', text):
            d = {}
            for spread in re.findall(r'\.\.\.(\w+)', body):
                d.update(consts.get(spread, {}))
            for k in ('circuitId', 'circuitViewBox'):
                m = re.search(k + r":\s*'([^']*)'", body)
                if m:
                    d[k] = m.group(1)
            consts[name] = d
        for d in consts.values():
            fid = d.get('circuitId')
            if fid in figs:
                figs[fid]['pages'][src.stem] = url
                if d.get('circuitViewBox'):
                    figs[fid]['views'].setdefault(d['circuitViewBox'], [])
                    if src.stem not in figs[fid]['views'][d['circuitViewBox']]:
                        figs[fid]['views'][d['circuitViewBox']].append(src.stem)
    return figs


def gallery():
    style = re.search(r'<style>(.*?)\{style\}', gen.SHELL, re.S).group(1).replace('{{', '{').replace('}}', '}')
    defs = gen.COMMON_DEFS + ''.join(f.read_text().rstrip() + '\n' for f in sorted(UNIT_DIR.glob('*.svg')))
    figs = figure_info()
    cards = []
    for fid, info in figs.items():
        links = ' '.join(f'<a href="{u}" target="_blank">{q}</a>' for q, u in info['pages'].items())
        cards.append(f'''<section class="pv-card" data-fig="{fid}" data-views='{json.dumps(info["views"])}'>
  <header><b>{fid}</b> <span class="pv-file">{info["file"]}</span> <span class="pv-pages">{links}</span>
    <span class="pv-xy"></span></header>
  <div class="pv-info">&nbsp;</div>
  <svg class="pv-svg" xmlns="http://www.w3.org/2000/svg"></svg>
</section>''')
    return f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>{UNIT.upper()} drawings — preview</title>
<script src="/cert_iii/assets/theme-init.js"></script>
<script src="/cert_iii/assets/shapes.js"></script>
<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700&family=Share+Tech+Mono&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/cert_iii/assets/quiz-common.css">
<style>{style}
  body {{ padding: 1rem 1.5rem; }}
  .pv-bar {{ position: sticky; top: 0; z-index: 5; background: var(--colour-panel, #fff); padding: .5rem 0; display: flex; gap: 1.2rem; align-items: center; flex-wrap: wrap; border-bottom: 1px solid var(--colour-border); }}
  .pv-bar h1 {{ font-size: 1.1rem; margin: 0; }}
  .pv-card {{ margin: 1.2rem 0 2rem; width: 100%; max-width: 1150px; }}
  .pv-bar {{ width: 100%; max-width: 1150px; }}
  .pv-card header {{ display: flex; gap: 1rem; align-items: baseline; flex-wrap: wrap; font-size: .95rem; }}
  .pv-file {{ color: var(--colour-label); font-family: 'Share Tech Mono', monospace; }}
  .pv-pages a {{ margin-right: .4rem; }}
  .pv-xy {{ margin-left: auto; font-family: 'Share Tech Mono', monospace; color: var(--colour-ui-primary); min-width: 9rem; text-align: right; }}
  .pv-info {{ font-family: 'Share Tech Mono', monospace; font-size: .9rem; color: var(--colour-text); min-height: 1.3em; }}
  .pv-svg {{ display: block; width: 100%; max-width: 1150px; border: 1px solid var(--colour-border); border-radius: 8px; background: var(--circuit-tint, transparent); font-family: 'Share Tech Mono', monospace; cursor: crosshair; }}
  .pv-view {{ fill: none; stroke: #e0245e; stroke-width: 1.5; stroke-dasharray: 8 5; pointer-events: none; }}
  .pv-view-label {{ fill: #e0245e; font-size: 11px; pointer-events: none; }}
  .pv-grid line {{ stroke: var(--colour-border); stroke-width: .5; }}
  .pv-grid line.major {{ stroke: var(--colour-label); stroke-width: .6; opacity: .5; }}
  .pv-grid text {{ fill: var(--colour-label); font-size: 9px; }}
  .pv-grid {{ pointer-events: none; }}
  .pv-hover {{ fill: rgba(255, 0, 200, .08); stroke: #ff00c8; stroke-width: 1.5; pointer-events: none; }}
  #pvBanner {{ display: none; position: fixed; left: 0; right: 0; bottom: 0; z-index: 10; background: #c0001a; color: #fff; padding: .6rem 1rem; font-family: 'Share Tech Mono', monospace; }}
</style></head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>{defs}</defs></svg>
<div class="pv-bar"><h1>{UNIT.upper()} drawings</h1>
  <label><input type="checkbox" id="pvGrid"> grid</label>
  <label><input type="checkbox" id="pvKnown"> known values</label>
  <label><input type="checkbox" id="pvViews" checked> page frames</label>
  <span style="color: var(--colour-label)">Save a .svg and this page refreshes. Hover for coordinates and parts; click copies x,y.</span>
</div>
{"".join(cards)}
<script>Shapes.use('circuit-components', 'diodes-led', 'bjt-symbols', 'mosfet-symbols');</script>
<script>
const NS = 'http://www.w3.org/2000/svg';
const opt = k => localStorage.getItem('pv-' + k) === '1';
['Grid', 'Known', 'Views'].forEach(k => {{
  const box = document.getElementById('pv' + k);
  if (localStorage.getItem('pv-' + k) !== null) box.checked = opt(k);
  box.onchange = () => {{ localStorage.setItem('pv-' + k, box.checked ? '1' : '0'); draw(); }};
}});
function el(tag, attrs, parent) {{
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}}
// a <use> of a shared template (a group holding data-part components) is copied in, so its parts and wires can be hovered
function expandTemplates(root) {{
  root.querySelectorAll('use').forEach(u => {{
    const t = document.getElementById((u.getAttribute('href') || '').slice(1));
    if (!t || !t.querySelector('[data-part], line')) return;
    const g = el('g', {{ 'data-template': t.id }});
    if (u.getAttribute('transform')) g.setAttribute('transform', u.getAttribute('transform'));
    [...t.childNodes].forEach(n => g.appendChild(n.cloneNode(true)));
    u.replaceWith(g);
    expandTemplates(g);
  }});
}}
function draw() {{
  document.querySelectorAll('.pv-card').forEach(card => {{
    const svg = card.querySelector('.pv-svg'), src = document.getElementById(card.dataset.fig);
    svg.innerHTML = '';
    const g = src.cloneNode(true);
    g.removeAttribute('id');
    expandTemplates(g);
    if (document.getElementById('pvKnown').checked) g.querySelectorAll('[id^="rv"]').forEach(r => r.removeAttribute('display'));
    svg.appendChild(g);
    // drawing coordinates: the drawing's own extent joined with every page frame, plus a margin
    let b = g.getBBox(), x0 = b.x, y0 = b.y, x1 = b.x + b.width, y1 = b.y + b.height;
    const views = JSON.parse(card.dataset.views);
    for (const v in views) {{
      const [vx, vy, vw, vh] = v.split(/[ ,]+/).map(Number);
      x0 = Math.min(x0, vx); y0 = Math.min(y0, vy); x1 = Math.max(x1, vx + vw); y1 = Math.max(y1, vy + vh);
    }}
    x0 = Math.floor((x0 - 20) / 10) * 10; y0 = Math.floor((y0 - 20) / 10) * 10; x1 = Math.ceil((x1 + 20) / 10) * 10; y1 = Math.ceil((y1 + 20) / 10) * 10;
    svg.setAttribute('viewBox', `${{x0}} ${{y0}} ${{x1 - x0}} ${{y1 - y0}}`);
    if (document.getElementById('pvGrid').checked) {{
      const grid = el('g', {{ class: 'pv-grid' }});
      svg.insertBefore(grid, g);
      for (let x = x0; x <= x1; x += 10) {{
        el('line', {{ x1: x, y1: y0, x2: x, y2: y1, class: x % 50 ? '' : 'major' }}, grid);
        if (x % 50 === 0) el('text', {{ x: x + 2, y: y0 + 9 }}, grid).textContent = x;
      }}
      for (let y = y0; y <= y1; y += 10) {{
        el('line', {{ x1: x0, y1: y, x2: x1, y2: y, class: y % 50 ? '' : 'major' }}, grid);
        if (y % 50 === 0) el('text', {{ x: x0 + 2, y: y - 2 }}, grid).textContent = y;
      }}
    }}
    if (document.getElementById('pvViews').checked) {{
      for (const v in views) {{
        const [vx, vy, vw, vh] = v.split(/[ ,]+/).map(Number);
        el('rect', {{ x: vx, y: vy, width: vw, height: vh, class: 'pv-view' }}, svg);
        el('text', {{ x: vx + 4, y: vy + vh - 4, class: 'pv-view-label' }}, svg).textContent = 'page view: ' + views[v].join(', ') + ' (' + v + ')';
      }}
    }}
    svg.__fig = g;
    hookHover(card, svg);
  }});
}}
// ── hover: what is under the mouse ──
const r1 = n => Math.round(n * 10) / 10;
function toSvg(svg, e) {{ const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }}
function boxOf(svg, node) {{   // node's bounding box in drawing coordinates
  const b = node.getBBox(), m = svg.getScreenCTM().inverse().multiply(node.getScreenCTM());
  const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => {{
    const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); }});
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return {{ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }};
}}
function segs(svg, node) {{   // a wire's segments in drawing coordinates
  const m = svg.getScreenCTM().inverse().multiply(node.getScreenCTM());
  const P = (x, y) => {{ const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); }};
  if (node.tagName === 'line') return [[P(+node.getAttribute('x1'), +node.getAttribute('y1')), P(+node.getAttribute('x2'), +node.getAttribute('y2'))]];
  if (node.tagName === 'polyline') {{
    const n = node.getAttribute('points').trim().split(/\\s+/).map(s => s.split(',').map(Number));
    return n.slice(1).map((q, i) => [P(...n[i]), P(...q)]);
  }}
  return [];
}}
function dist(p, a, b) {{
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}}
function commentAbove(node) {{
  for (let n = node.previousSibling; n; n = n.previousSibling) {{
    if (n.nodeType === 8) return n.textContent.trim();
    if (n.nodeType === 1 && n.tagName !== node.tagName) break;
  }}
  if (node.parentNode && node.parentNode.tagName === 'g' && !node.parentNode.dataset.part) {{
    for (let n = node.parentNode.previousSibling; n; n = n.previousSibling) {{ if (n.nodeType === 8) return n.textContent.trim(); if (n.nodeType === 1) break; }}
  }}
  return '';
}}
function describe(svg, e) {{
  const p = toSvg(svg, e), fig = svg.__fig;
  const part = e.target.closest && e.target.closest('[data-part]');
  if (part && fig.contains(part)) return {{ node: part, text: `part ${{part.dataset.part}}  ${{part.getAttribute('transform') || '(no transform)'}}` }};
  let best = null, bd = 6;
  fig.querySelectorAll('line, polyline').forEach(w => {{
    if (w.closest('[data-part]') || w.closest('[id^="rv"]')) return;
    segs(svg, w).forEach(([a, b]) => {{ const d = dist(p, a, b); if (d < bd) {{ bd = d; best = w; }} }});
  }});
  if (best) {{
    const pts = best.tagName === 'line' ? `(${{best.getAttribute('x1')}},${{best.getAttribute('y1')}}) → (${{best.getAttribute('x2')}},${{best.getAttribute('y2')}})` : best.getAttribute('points');
    const c = commentAbove(best);
    return {{ node: best, text: `${{best.tagName}} ${{pts}}${{c ? '   ' + c : ''}}` }};
  }}
  const t = e.target;
  if (t.tagName === 'circle' && fig.contains(t)) return {{ node: t, text: `circle (${{t.getAttribute('cx')}},${{t.getAttribute('cy')}}) r=${{t.getAttribute('r')}}` }};
  if (t.tagName === 'text' || t.tagName === 'tspan') {{ const tx = t.closest('text'); return {{ node: tx, text: `text "${{tx.textContent}}" x=${{tx.getAttribute('x')}} y=${{tx.getAttribute('y')}}` }}; }}
  return null;
}}
function hookHover(card, svg) {{
  const xy = card.querySelector('.pv-xy'), info = card.querySelector('.pv-info');
  let hover = null;
  svg.onmousemove = e => {{
    const p = toSvg(svg, e);
    xy.textContent = `x ${{Math.round(p.x)}}, y ${{Math.round(p.y)}}`;
    const d = describe(svg, e);
    if (hover) {{ hover.remove(); hover = null; }}
    info.innerHTML = '&nbsp;';
    if (d) {{
      info.textContent = d.text;
      const b = boxOf(svg, d.node), pad = 3;
      hover = el('rect', {{ x: b.x - pad, y: b.y - pad, width: b.w + 2 * pad, height: b.h + 2 * pad, rx: 3, class: 'pv-hover' }}, svg);
    }}
  }};
  svg.onmouseleave = () => {{ if (hover) hover.remove(); hover = null; xy.textContent = ''; info.innerHTML = '&nbsp;'; }};
  svg.onclick = e => {{ const p = toSvg(svg, e); navigator.clipboard && navigator.clipboard.writeText(`${{Math.round(p.x)}},${{Math.round(p.y)}}`); }};
}}
(document.fonts ? document.fonts.ready : Promise.resolve()).then(draw);
</script>
<script src="/__reload.js"></script>
</body></html>'''


RELOAD_JS = r'''(() => {
  const key = 'pv-scroll:' + location.pathname + location.search;
  const y = sessionStorage.getItem(key);
  if (y !== null) { sessionStorage.removeItem(key); addEventListener('load', () => setTimeout(() => scrollTo(0, +y), 50)); }
  let v = null;
  const banner = document.getElementById('pvBanner') || Object.assign(document.createElement('div'), { id: 'pvBanner' });
  banner.style.cssText = 'display:none;position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#c0001a;color:#fff;padding:.6rem 1rem;font:14px monospace';
  addEventListener('DOMContentLoaded', () => document.body.appendChild(banner));
  setInterval(async () => {
    try {
      const s = await (await fetch('/__version', { cache: 'no-store' })).json();
      banner.textContent = s.error ? 'Not rebuilt: ' + s.error : '';
      banner.style.display = s.error ? 'block' : 'none';
      if (v !== null && s.v !== v && !s.error) { sessionStorage.setItem(key, scrollY); location.reload(); }
      v = s.v;
    } catch (e) { /* preview stopped */ }
  }, 400);
})();
'''


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, *a):
        pass

    def send(self, body, ctype):
        data = body.encode()
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlparse(self.path).path
        if path in ('/', '/gallery'):
            return self.send(gallery(), 'text/html; charset=utf-8')
        if path == '/__version':
            return self.send(json.dumps(state), 'application/json')
        if path == '/__reload.js':
            return self.send(RELOAD_JS, 'text/javascript')
        f = ROOT / path.lstrip('/')
        if f.suffix == '.html' and f.is_file():  # quiz pages: add the auto-refresh
            html = f.read_text()
            return self.send(html.replace('</body>', '<script src="/__reload.js"></script>\n</body>', 1), 'text/html; charset=utf-8')
        return super().do_GET()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == '__main__':
    rebuild(sorted(UNIT_DIR.glob('*.src')))
    threading.Thread(target=watch, daemon=True).start()
    print(f'\n  Drawings gallery:  http://localhost:{PORT}/\n  Quiz pages:        http://localhost:{PORT}/cert_iii/{UNIT.upper()}/…\n  Watching {UNIT_DIR}  (Ctrl+C to stop)\n', flush=True)
    try:
        Server(('127.0.0.1', PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
