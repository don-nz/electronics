#!/usr/bin/env python3
"""Build learner-guide section quiz pages from .src files, one folder of sources per unit.

Usage:  python3 tools/section_quizzes/gen.py tools/section_quizzes/ueeec0075/s4a.src [more.src ...]
        ./tools/section_quizzes/check.sh ueeec0075/s4a 3 7      (build, report JS errors, screenshot Q3 and Q7)

A .src file has sections @@META / @@DEFS / @@SCRIPT (and an optional @@STYLE):
  META lines: key: value  (out, title, crumb, h1, sub, default, comment, shapes); indent two spaces to continue a value
  DEFS: the page's SVG figures (shared ones live in COMMON_DEFS below, and a unit's in <unit>/*.svg)
  SCRIPT: the QUESTIONS array (shared helpers live in COMMON_JS below)
Pages are written to cert_iii/<UNIT>/<out>, where <unit> is the folder the .src sits in (ueeec0075/ → UEEEC0075). Edit the .src and rebuild, rather than editing the HTML,
or the next rebuild will overwrite the hand edit."""
import sys, pathlib, html

CERT = pathlib.Path(__file__).resolve().parents[2] / 'cert_iii'

COMMON_DEFS = r'''
      <!-- ════════════════════ SHARED: transformer symbol, 230 V mains into T1, bridge block ════════════════════ -->
      <g id="xfmr-sym">
        <path d="M -30,-40 a 10,10 0 0 1 0,20 a 10,10 0 0 1 0,20 a 10,10 0 0 1 0,20 a 10,10 0 0 1 0,20" fill="none" style="stroke: var(--colour-inductor)" stroke-width="2.5" />
        <path d="M 30,-40 a 10,10 0 0 0 0,20 a 10,10 0 0 0 0,20 a 10,10 0 0 0 0,20 a 10,10 0 0 0 0,20" fill="none" style="stroke: var(--colour-inductor)" stroke-width="2.5" />
        <line x1="-6" y1="-50" x2="-6" y2="50" style="stroke: var(--colour-label)" stroke-width="2.5" />
        <line x1="6" y1="-50" x2="6" y2="50" style="stroke: var(--colour-label)" stroke-width="2.5" />
      </g>
      <g id="mains-in">
        <line x1="60" y1="80" x2="110" y2="80" style="stroke: var(--colour-series)" stroke-width="2" />
        <line x1="60" y1="160" x2="110" y2="160" style="stroke: var(--colour-series)" stroke-width="2" />
        <circle cx="60" cy="80" r="5" style="fill: var(--colour-component-fill); stroke: var(--colour-series)" stroke-width="2" />
        <circle cx="60" cy="160" r="5" style="fill: var(--colour-component-fill); stroke: var(--colour-series)" stroke-width="2" />
        <text class="ckt-rail-label" x="50" y="116" text-anchor="end">230 V</text>
        <text class="ckt-rail-label" x="50" y="134" text-anchor="end">AC</text>
        <use href="#xfmr-sym" transform="translate(140,120)" />
        <text class="ckt-l-label" x="140" y="58" text-anchor="middle">T1</text>
      </g>
      <g id="bridge-block">
        <rect x="220" y="66" width="80" height="108" rx="6" style="fill: var(--colour-component-fill); stroke: var(--colour-diode)" stroke-width="2" />
        <text class="ckt-pin" x="228" y="86" text-anchor="start">AC</text>
        <text class="ckt-pin" x="228" y="164" text-anchor="start">AC</text>
        <text class="ckt-pin" x="290" y="86" text-anchor="end">+</text>
        <text class="ckt-pin" x="290" y="164" text-anchor="end">−</text>
        <text class="ckt-diode-label" x="260" y="116" text-anchor="middle">bridge</text>
        <text class="ckt-pin" x="260" y="134" text-anchor="middle">BR1</text>
      </g>
      <!-- ── electrolytic capacitor, vertical, centred on the origin: straight + plate on top, curved − plate below ── -->
      <g id="ecap-v">
        <rect x="-14" y="-4" width="28" height="10" style="fill: var(--colour-component-fill)" />
        <line x1="-14" y1="-4" x2="14" y2="-4" style="stroke: var(--colour-capacitor)" stroke-width="2.5" />
        <path d="M -14,8 Q 0,1 14,8" fill="none" style="stroke: var(--colour-capacitor)" stroke-width="2.5" />
        <text x="-18" y="-9" text-anchor="end" font-size="14" font-weight="bold" style="fill: var(--colour-capacitor)">+</text>
      </g>
      <!-- ── short vertical resistor (24 × 50), top-centre on the origin, for tight rail spacing ── -->
      <g id="res-v50">
        <rect x="-12" y="0" width="24" height="50" rx="3" style="fill: var(--colour-component-fill)" stroke="var(--colour-resistor)" stroke-width="2" />
      </g>
      <!-- ── fuse, horizontal, centred on the origin (fuse colours, never resistor colours) ── -->
      <g id="fuse-h">
        <rect x="-16" y="-7" width="32" height="14" rx="3" style="fill: var(--colour-component-fill); stroke: var(--colour-fuse)" stroke-width="2" />
        <line x1="-16" y1="0" x2="16" y2="0" style="stroke: var(--colour-fuse)" stroke-width="1.5" />
      </g>
      <g id="ecap-v-rev">
        <rect x="-14" y="-6" width="28" height="10" style="fill: var(--colour-component-fill)" />
        <line x1="-14" y1="4" x2="14" y2="4" style="stroke: var(--colour-capacitor)" stroke-width="2.5" />
        <path d="M -14,-8 Q 0,-1 14,-8" fill="none" style="stroke: var(--colour-capacitor)" stroke-width="2.5" />
        <text x="-18" y="20" text-anchor="end" font-size="14" font-weight="bold" style="fill: var(--colour-capacitor)">+</text>
      </g>
'''

COMMON_JS = r'''
    // ── shared helpers: coloured symbols, formula-first options, waveform sketches, reveals, readings tables ──
    const V = s => `<b class="colour-voltage">${s}</b>`, I = s => `<b class="colour-current">${s}</b>`, R = s => `<b class="colour-resistor">${s}</b>`;
    const C_ = s => `<b class="colour-cap">${s}</b>`, P_ = s => `<b class="colour-power">${s}</b>`;
    const calcOpt = (chain, value, type) => ({ label: `<span class="calc-option">${chain} <span style="white-space:nowrap">= ${value}</span></span>`, type });
    // order questions: steps = [[key, label], …] in the right order; each step must come after the one before it
    const orderOpts = steps => shuffle(steps.map(([key, label], i) => ({ label, key, col: i, after: i ? [steps[i - 1][0]] : [] })));
    const orderCount = noun => st => {
      const ok = st.opts.filter((o, i) => orderChipOk(st, i)).length;
      return ok === st.opts.length ? `All ${st.opts.length} ${noun} in order` : `${ok} of ${st.opts.length} ${noun} in the right place`;
    };
    const matchCount = noun => st => {
      const wrong = st.opts.filter((o, i) => st.place[i] !== st.cor[i]).length;
      return wrong === 0 ? `All ${st.opts.length} ${noun} matched` : `${st.opts.length - wrong} of ${st.opts.length} ${noun} matched`;
    };

    // Two cycles of 50 Hz (40 ms). Positive-only kinds sit on a low baseline; 'sine', 'hw-neg', 'diode-hw', 'diode-ct' on a centre line.
    function wave(kind, caption) {
      const W = 300, N = 300, pts = [], ghost = [];
      const centred = ['sine', 'hw-neg', 'diode-hw', 'diode-ct'].includes(kind);
      let c = 0;
      for (let k = 0; k <= N; k++) {
        const x = 10 + k * (W - 20) / N, s = Math.sin(2 * Math.PI * 2 * k / N);
        let v;
        if (kind === 'sine') v = s;
        else if (kind === 'hw') v = Math.max(0, s);
        else if (kind === 'hw-neg') v = -Math.max(0, s);
        else if (kind === 'fw') v = Math.abs(s);
        else if (kind === 'diode-hw') v = s > 0 ? 0.04 : s;
        else if (kind === 'diode-ct') v = s > 0 ? 0.02 : s;          // drawn at half scale: the trough is 2 × the peak
        else {                                                         // 'hw-c' / 'fw-c' / 'fw-c-big': reservoir C charges to the peak, droops between
          const r = kind === 'hw-c' ? Math.max(0, s) : Math.abs(s), droop = kind === 'fw-c' ? 0.0028 : 0.0075;
          c = r >= c ? r : Math.max(0, c - droop);
          v = c; ghost.push(`${x.toFixed(1)},${(80 - 60 * r).toFixed(1)}`);
        }
        pts.push(`${x.toFixed(1)},${(centred ? 46 - 36 * v : 80 - 60 * v).toFixed(1)}`);
      }
      const zero = centred ? 46 : 80;
      return `<span class="wave-fig"><svg viewBox="0 0 ${W} 92" xmlns="http://www.w3.org/2000/svg">
        <line x1="10" y1="${zero}" x2="${W - 10}" y2="${zero}" style="stroke: var(--colour-label)" stroke-width="1" />
        ${ghost.length ? `<polyline points="${ghost.join(' ')}" fill="none" style="stroke: var(--colour-label)" stroke-width="1" stroke-dasharray="3 3" />` : ''}
        <polyline points="${pts.join(' ')}" fill="none" style="stroke: var(--colour-signal)" stroke-width="2.2" stroke-linejoin="round" />
      </svg>${caption}</span>`;
    }

    // Walkthrough style: a question names the parts it is about (focus: [...data-part names]) and they get a dashed
    // box behind them — never the answer. The drawing sits in <defs> behind a <use>, so each part is cloned (with its
    // parents' transforms) into a hidden group to measure it; the box goes in #hlLayer, under the drawing.
    function showFocus() {
      const NS = 'http://www.w3.org/2000/svg', svg = document.getElementById('circuitSvg'), layer = document.getElementById('hlLayer');
      layer.innerHTML = '';
      const q = QUESTIONS[cur] || {}, fig = document.getElementById((document.getElementById('circuitRefUse').getAttribute('href') || '').slice(1));
      if (!q.focus || !fig) return;
      // parts can sit in the figure itself or in a shared template it shows with <use href="#template">
      const wrap = (node, from, stop) => {
        for (let p = from; p && p !== stop; p = p.parentNode) {
          if (!p.getAttribute || !p.getAttribute('transform')) continue;
          const w = document.createElementNS(NS, 'g');
          w.setAttribute('transform', p.getAttribute('transform')); w.appendChild(node); node = w;
        }
        return node;
      };
      const scopes = [{ root: fig, use: null }];
      fig.querySelectorAll('use').forEach(u => {
        const t = document.getElementById((u.getAttribute('href') || '').slice(1));
        if (t && t.querySelector('[data-part]')) scopes.push({ root: t, use: u });
      });
      q.focus.forEach(name => {
        const tmp = document.createElementNS(NS, 'g');
        tmp.setAttribute('visibility', 'hidden');
        scopes.forEach(({ root, use }) => root.querySelectorAll(`[data-part="${name}"]`).forEach(el => {
          let node = wrap(el.cloneNode(true), el.parentNode, root);
          if (use) node = wrap(node, use, fig);
          tmp.appendChild(node);
        }));
        if (!tmp.childNodes.length) { console.warn('focus: no part', name); return; }
        svg.appendChild(tmp);
        const b = tmp.getBBox(), pad = 7;
        svg.removeChild(tmp);
        const r = document.createElementNS(NS, 'rect');
        r.setAttribute('class', 'hl-box'); r.setAttribute('rx', 9);
        r.setAttribute('x', b.x - pad); r.setAttribute('y', b.y - pad);
        r.setAttribute('width', b.width + 2 * pad); r.setAttribute('height', b.height + 2 * pad);
        layer.appendChild(r);
      });
    }
    // Short single-choice options from a shared list: pick(['Reference', 'Sampling', ...], 'Sampling') (shuffled)
    const pick = (labels, right) => shuffle(labels.map(l => ({ label: l, type: l === right ? 'correct' : 'wrong' })));
    // "Explore … ↗" link under a question's text, opening a simulator or topic quiz in a new tab
    const explore = (href, what) => `<div class="explore"><a href="${href}" target="_blank" rel="noopener">Explore ${what} ↗</a></div>`;

    // Known values on a drawing: <g id="rv…"> groups appear once their own question (reveal: 'rv…') is answered
    function fitHighlight(g) {
      const t = g.querySelector('text'), box = g.querySelector('rect'), svg = document.getElementById('circuitSvg');
      const tmp = t.cloneNode(true);
      tmp.setAttribute('visibility', 'hidden');
      svg.appendChild(tmp);
      const s = tmp.textContent, a = s.lastIndexOf('=') + 1;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = a; i < tmp.getNumberOfChars(); i++) {
        if (s[i] === ' ') continue;
        const e = tmp.getExtentOfChar(i);
        x0 = Math.min(x0, e.x); x1 = Math.max(x1, e.x + e.width); y0 = Math.min(y0, e.y); y1 = Math.max(y1, e.y + e.height);
      }
      svg.removeChild(tmp);
      if (x1 > x0) { box.setAttribute('x', x0 - 2); box.setAttribute('width', x1 - x0 + 4); box.setAttribute('y', y0 + 1); box.setAttribute('height', y1 - y0 - 2); }
    }
    function showReveals() {
      QUESTIONS.forEach((q, i) => {
        if (!q.reveal) return;
        [].concat(q.reveal).forEach(id => {
          const g = document.getElementById(id);
          if (!g) return;
          const on = !!(Q[i] && Q[i].ans);
          g.setAttribute('display', on ? 'inline' : 'none');
          if (on) fitHighlight(g);
        });
      });
    }
    // Readings given with a question sit between the question/hint and the options: readings: [[label, value, normal?]]
    function showReadings() {
      let box = document.getElementById('qReadings');
      if (!box) {
        box = document.createElement('div');
        box.id = 'qReadings'; box.className = 'q-readings';
        const opts = document.getElementById('qOptions');
        opts.parentNode.insertBefore(box, opts);
      }
      const q = QUESTIONS[cur] || {}, r = q.readings;
      box.hidden = !r;
      box.innerHTML = r ? `<table><caption>${q.readingsTitle || 'Readings'}</caption>${r.map(([k, v, n]) => `<tr><td>${k}</td><td class="val">${v}${n ? `<span class="norm">(${n})</span>` : ''}</td></tr>`).join('')}</table>` : '';
    }
'''

SHELL = r'''<!--
{comment}
-->
<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script src="../../assets/theme-init.js"></script>
  <script src="../../assets/shapes.js"></script>
  <script src="../../assets/quiz-engine.js"></script>
  <title>{title}</title>
  <link href="https://fonts.googleapis.com/css2?family=Raleway:wght@600;700;800&family=Atkinson+Hyperlegible+Next:wght@400;500;700&family=Share+Tech+Mono&display=swap"
    rel="stylesheet">
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="../../assets/quiz-common.css">
  <script src="../../assets/breadcrumb.js" defer></script>
  <style>
    .ckt-r-label {{ fill: var(--colour-resistor-labels); font-size: 16px; font-weight: 700; }}
    .ckt-l-label {{ fill: var(--colour-inductor-labels); font-size: 16px; font-weight: 700; }}
    .ckt-cap-label {{ fill: var(--colour-capacitor-labels); font-size: 16px; font-weight: 700; }}
    .ckt-diode-label {{ fill: var(--colour-diode-labels); font-size: 15px; font-weight: 700; }}
    .ckt-value {{ fill: var(--colour-text); font-size: 14px; font-weight: 700; }}
    .ckt-rail-label {{ fill: var(--colour-voltage-label); font-size: 15px; font-weight: 700; }}
    .ckt-note {{ fill: var(--colour-text); font-size: 13px; font-weight: 700; }}
    .ckt-pin {{ fill: var(--colour-label); font-size: 13px; font-weight: 700; }}
    .ckt-block {{ fill: var(--colour-gain); font-size: 15px; font-weight: 700; }}
    .ckt-letter {{ fill: var(--colour-ui-primary); font-size: 20px; font-weight: 700; }}
    .ckt-bjt-label {{ fill: var(--colour-bjt-labels); font-size: 16px; font-weight: 700; }}
    .ckt-fuse-label {{ fill: var(--colour-fuse-labels); font-size: 15px; font-weight: 700; }}
    .ckt-mos-label {{ fill: var(--colour-mosfet-labels); font-size: 16px; font-weight: 700; }}
    .ckt-sw-label {{ fill: var(--colour-switch-labels); font-size: 16px; font-weight: 700; }}
    .rv-text {{ font-size: 16px; font-weight: 700; }}
    #circuitSvg {{ font-family: 'Share Tech Mono', monospace; }}
    .q-readings {{ margin: .2rem 0 .9rem; }}
    .q-readings table {{ min-width: 14rem; border-collapse: collapse; font-family: 'Share Tech Mono', monospace; font-size: .9rem; }}
    .q-readings caption {{ white-space: nowrap; text-align: left; font-size: .72rem; letter-spacing: .08em; text-transform: uppercase; color: var(--colour-label); padding-bottom: .25rem; }}
    .q-readings td {{ padding: .25rem .9rem .25rem 0; border-bottom: 1px solid var(--colour-border); }}
    .q-readings td.val {{ white-space: nowrap; font-weight: bold; color: var(--colour-voltage-label); padding-right: 0; }}
    .q-readings .norm {{ display: block; font-weight: normal; color: var(--colour-label); font-size: .78rem; }}
    .wave-fig {{ display: inline-block; margin: .3rem 1rem .5rem 0; vertical-align: top; text-align: center; font-size: .75rem; color: var(--colour-label); }}
    .wave-fig svg {{ display: block; width: 240px; max-width: 100%; }}
    .calc-option {{ font-size: .9em; }}
    .hl-box {{ fill: var(--colour-highlight); stroke: var(--colour-ui-primary); stroke-width: 1.5; stroke-dasharray: 6 4; }}
    .explore {{ margin-top: .45rem; font-size: .85rem; font-weight: normal; }}
    @media(min-width:900px) {{
      .quiz-wrap {{ display: grid; grid-template-columns: minmax(340px, min(760px, 58%)) 1fr; gap: 1.2rem; align-items: start; }}
    }}
{style}  </style>
</head>

<body>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <defs>{common_defs}{defs}
    </defs>
  </svg>

  <div class="crumb" id="crumb" data-current="{crumb}"></div>
  <header>
    <h1>{h1}</h1>
    <p>{sub}</p>
  </header>

  <div class="quiz-wrap" id="quizWrap">

    <div class="circuit-col">
      <div class="circuit-panel">
        <div class="panel-label" id="circuitRefLabel">Reference circuit</div>
        <svg id="circuitSvg" viewBox="0 0 600 320" xmlns="http://www.w3.org/2000/svg">
          <g id="hlLayer"></g>
          <use id="circuitRefUse" href="#{default}" />
        </svg>
      </div>
      <div id="qShapeGridPanel" style="display:none">
        <div class="panel-label">{grid}</div>
        <div class="shape-grid" id="shapeGridCells"></div>
      </div>
    </div>

    <div class="questions-col">
      <div class="card">
        <div class="progress-wrap">
          <div id="progressDots" style="display:contents"></div>
          <span class="progress-label" id="progressLabel"></span>
          <a id="menuLink" class="menu-link" href="#" onclick="goBack(event)" style="display:none">← Back</a>
        </div>

        <div class="q-panel" id="qPanel">
          <div class="q-header">
            <div class="q-num" id="qNum"></div>
            <div>
              <div class="q-text" id="qText"></div>
              <div class="q-hint" id="qHint"></div>
            </div>
          </div>

          <div class="options" id="qOptions"></div>
          <div class="match-wrap" id="qMatch" style="display:none">
            <div class="match-pool-row" id="matchPoolRow">
              <div class="match-pool-arrow">▶</div>
              <div class="match-pool" id="matchPool"></div>
            </div>
            <div class="match-columns" id="matchColumns"></div>
          </div>
          <div class="selected-list" id="qSelectedList" style="display:none"></div>
          <div class="result-banner" id="qBanner"><span id="qIcon"></span>&nbsp;<span id="qBannerText"></span></div>
          <div class="working-box" id="qWorking">
            <div class="working-title">Worked Solution</div>
            <div id="qWorkingContent"></div>
          </div>
          <div class="btn-row">
            <button class="btn btn-prev" id="qBack" onclick="backQuestion()" style="display:none">← Prev</button>
            <button class="btn btn-check" id="qCheck" onclick="checkAnswer()" disabled>Check</button>
            <button class="btn btn-next" id="qNext" onclick="nextQuestion()" style="display:none">Next →</button>
            <button class="btn btn-summary" id="qSummary" onclick="showSummary()" style="display:none">See Summary →</button>
            <button class="btn btn-shuffle" onclick="resetQuiz()">↺ Restart</button>
          </div>
        </div>

        <div id="summaryPanel" style="display:none">
          <div class="summary-head">
            <div class="summary-title">Quiz Summary</div>
            <button class="btn btn-shuffle" onclick="resetQuiz()">↺ Restart</button>
          </div>
          <div id="summaryContent"></div>
        </div>
      </div>
    </div>

  </div>

  <script>Shapes.use({shapes});</script>
  <script>{common_js}  </script>
  <script>{script}
  </script>
  <script>
    RENDER_EXTRA = () => {{ showReveals(); showReadings(); showFocus(); if (typeof PAGE_RENDER === 'function') PAGE_RENDER(); }};
    initQuizNav();
    resetQuiz();
    initQuizFromURL();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => RENDER_EXTRA());
  </script>
</body>
</html>
'''


def build(src):
    text = pathlib.Path(src).read_text()
    meta_s, rest = text.split('@@DEFS', 1)
    defs, script = rest.split('@@SCRIPT', 1)
    style = ''
    if '@@STYLE' in script:
        script, style = script.split('@@STYLE', 1)
    meta = {}
    key = None
    for line in meta_s.replace('@@META', '').splitlines():
        if not line.strip():
            continue
        if line.startswith('  ') and key:
            meta[key] += '\n' + line.strip()
            continue
        key, _, val = line.partition(':')
        key = key.strip(); meta[key] = val.strip()
    unit_dir = pathlib.Path(src).resolve().parent
    out = CERT / unit_dir.name.upper() / meta['out']
    # optional: drawings shared by one unit's quizzes, every <unit>/*.svg (all edited by hand)
    common_defs = COMMON_DEFS + ''.join(f.read_text().rstrip() + '\n' for f in sorted(unit_dir.glob('*.svg')))
    out.parent.mkdir(parents=True, exist_ok=True)
    page = SHELL.format(
        comment='  ' + meta['comment'].replace('\n', '\n  '), title=meta['title'], crumb=meta['crumb'],
        h1=meta['h1'], sub=meta['sub'], grid=meta.get('grid', 'Click a symbol to choose it'), default=meta['default'], shapes=meta.get('shapes', "'circuit-components', 'diodes-led'"),
        style=style, common_defs=common_defs, defs=defs.rstrip(), common_js=COMMON_JS, script=script.rstrip())
    out.write_text(page)
    print('wrote', out)


if __name__ == '__main__':
    for s in sys.argv[1:]:
        build(s)
