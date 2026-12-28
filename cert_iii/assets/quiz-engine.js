/*
  Shared QUESTIONS[]-driven quiz engine for cert_iii quiz pages.

  Extracted from bjt_knowledge_basics.html and digital_knowledge_basics.html,
  which had independently grown apart after both being cloned from the same
  original template — this file is a genuine SYNTHESIS of the two (the union
  of every `kind`/`leftPanel` mode either one used), not a copy of either.
  See the "assets/quiz-engine.js migration assessment" — this is Phase 2:
  the two `*_basics.html` template files, proving the extraction before it's
  rolled out to the rest of cert_iii's ~27 other quiz pages.

  LOAD ORDER MATTERS: include this with a plain, non-deferred
  `<script src="path/to/quiz-engine.js"></script>` in <head> (same pattern as
  theme-init.js — NOT breadcrumb.js's `defer`, since deferred execution can
  run AFTER an inline body script that calls these functions, throwing
  "not defined"). This file only declares functions/globals at the top
  level — it never touches the DOM until one of its functions is actually
  called — so it's safe to load before <body> exists.

  Each page's own inline <script> (after this one) still needs to:
    1. Define `const QUESTIONS = [...]` (all page-specific content lives here)
    2. Define any page-specific helpers its own QUESTIONS reference
       (fmtO0/fmtA/frac-style formatters, custom visualizer widgets, etc.)
    3. Call `initQuizNav()`, then whatever produces the first render for that
       page (usually `resetQuiz()`; bjt_knowledge_basics.html instead calls
       its own `setMode('example1')`, which calls resetQuiz() internally
       after applying its own circuit-value setup), then `initQuizFromURL()`.

  SUPPORTED so far (the union of what all migrated files actually use —
  Phase 2: the two `*_basics.html` templates; Phase 3 so far:
  bjt_knowledge_ac_params_formulas.html):
  `kind`: unset (single-select) | 'multi' | 'match' (plain, `matchByLabel`,
  or `reusablePool` — see below) | 'bits' | 'truth' (see below) | 'fill'
  (see below) | 'switches' (see below).
  `leftPanel`: unset/'circuit' (a static circuit-panel div, optionally swapped
  per-question via showCircuitRef(data.circuitId, data.circuitLabel,
  data.circuitViewBox, data.circuitLoad, data.circuitAmmeter) if the page has
  a #circuitRefUse/#circuitRefLabel to target — see the CIRCUIT_SVG_ID/
  DEFAULT_CIRCUIT_VIEWBOX/CIRCUIT_REF_EXTRA/SUMMARY_CIRCUIT_REF globals below
  for pages whose reference circuit swaps per question rather than staying
  static) | 'viz' (a named file-specific panel div — see swapLeftPanel(),
  still requires the page to define its own #q5VizPanel-equivalent and drive
  it) | 'shapeGrid' | 'none'. Zoom modal (openModal/closeModal) and the dev
  xy-ruler overlay (buildXYRuler/setXY) are both included, both fully
  defensive — pages without a #diagramModal/CIRCUIT_SVG_ID element simply
  never trigger them.

  Per-question circuit swapping (bjt_knowledge_ac_params_ce.html and its
  whole sibling family) uses four more configurable globals, all optional:
  - `CIRCUIT_SVG_ID` (default `'circuitSvg'`) — the reference `<svg>`'s own
    id. bjt_knowledge_basics.html's single always-static circuit uses the
    default; the ac_parameters family's swappable one uses `'circuitRefSvg'`
    instead — set this before resetQuiz() if your page matches that family.
  - `DEFAULT_CIRCUIT_VIEWBOX` — fallback viewBox when a question's own
    `circuitViewBox` is unset.
  - `CIRCUIT_REF_EXTRA` — optional `(id, loadTerminal, ammeter) => void`,
    called after every circuit/viewBox swap. Each ac_parameters file's own
    ammeter-badge/load-terminal-toggle dispatch is genuinely different (one
    ammeter id vs two, gated by which circuit id is showing, a dead
    `loadTerminal` param in some files and a live one in others) — kept as a
    per-page hook rather than forced into one generic shape.
  - `SUMMARY_CIRCUIT_REF` — optional `{id, label, viewBox}`. If set,
    showSummary() calls `swapLeftPanel('circuit')` then shows this specific
    circuit instead of hiding the panel via `swapLeftPanel('none')` — for
    pages where each question shows a different circuit and there's a
    natural "default" one to settle the review page on. The explicit
    swapLeftPanel('circuit') call matters for any page that ALSO uses
    leftPanel:'shapeGrid' on some questions — otherwise the shapeGrid panel
    from the last-viewed question would stay visible on the summary page.
  - `printFigure(st)` / `printAnswerFigure(st)` — optional per-question
    functions returning an HTML string (an <img>, an <svg>) that the print
    worksheet places under the question / above its worked solution. For
    pages whose per-question picture is not the shared circuit <svg> (e.g.
    filter_gain_quiz.html's canvas graph, rendered to an image).
  - `printAnswer(st)` — optional per-question function returning the HTML
    printed in place of the options, for a question answered on the drawing
    itself (test_equipment_knowledge_basics.html's meter set-up question).
  - `readings` / `readingsTitle` / `tags` — optional per-question measured
    values: `readings` is [[name, value, normal?], …] (or st => rows), `tags`
    is { data-tag name: text } written on the drawing. The page draws both on
    screen (showReadings()/showTags()); the printed worksheet adds them itself.
  - `RENDER_EXTRA` — optional `() => void`, called at the end of every
    renderQuestion(). For per-file logic that needs to run on EVERY render
    regardless of the current question — e.g. bjt_knowledge_ac_params_
    ce.html's own re′/Zb/Zin/Zout progressive-reveal badges, which persist
    once their own question is answered independent of which question is
    currently showing (a genuinely different lifecycle than
    CIRCUIT_REF_EXTRA, which only fires when the circuit itself swaps).
  - `RESET_EXTRA` — optional `() => void`, called at the very START of
    every resetQuiz() call, including "Restart" clicks, not just the first
    load. For per-file setup that must happen before the Q[] array is
    (re)built — e.g. digital_gate_identification.html's own
    `shuffle(QUESTIONS)`, which reorders the QUESTIONS array itself (each
    of the 7 gates lives in a fixed slot) rather than shuffling each
    question's own options, so every playthrough covers all 7 gates
    exactly once in a random order.

  `kind:'match'` has two duplicate-value-aware sub-modes, both opt-in per
  question (plain match — exact one-option-per-column — is still the
  default when neither flag is set):
  - `matchByLabel: true` — several pool options may share byte-identical
    text (e.g. three circuits with the same calculated value); grading
    checks the LABEL sitting in each column, not which specific option
    instance landed there, while still requiring exactly one chip per
    column (matchColumnCorrect()). See bjt_knowledge_ac_params_formulas.html
    Q5 (its own re′/RB/Zb match question) for why this was needed — the
    default exact-index check would mark a fully-correct swap of two
    identical-looking chips as wrong.
  - `reusablePool: true` — a genuinely different mechanic: ONE pool option
    can be assigned to SEVERAL columns at once, and the pool never empties.
    State moves from per-OPTION (`st.place[i] = column`) to per-COLUMN
    (`st.assign[colIdx] = option index`); `options()` gives `{label, cols:
    [colIdx, ...]}` (the columns that option validly fills) instead of a
    single `col` number. Own render path (renderMatchReusable() etc.) rather
    than branching inside the plain one — the pool-never-empties behaviour
    is different enough that merging them would hurt both. See
    bjt_knowledge_ac_params_formulas.html's own Zout question (one formula
    assigned to 3 circuits at once).

  - `order: true` — "put the steps in order": a kind:'match' whose columns are
    the numbered slots ("Step 1" ... "Step n") and whose chips are the steps.
    Grading is FAIR rather than a single fixed sequence: each option carries a
    `key` and `after: [keys]` (the steps it needs first), and an order is
    correct when every step sits alone in a slot AND in a later slot than
    everything it `after`-depends on — so two independent steps may swap.
    `col` (the slot in one canonical valid order) is still given on each
    option: it feeds the answer key and fast-forward, not the grading.
    Optional `numbered: true` drops the slot boxes altogether: just the list of
    steps, and clicking one gives it the next number (1, 2, 3 ...) shown beside
    it; clicking a numbered step takes its number back and closes the gap. Same
    state (`st.place` = slot index) and the same grading either way — add
    `keepPicker: true` to keep the coloured numbered list after Check, and
    `prefilled: [html, ...]` shows already-given steps as locked, numbered
    chips at the top of the list (1, 2, ...), and the steps to click are then
    numbered after them — for a derivation whose first line is handed over;
    `orderCols` (default 3) for how many steps sit side by side — keep the
    chip labels short (a symbol, no description) so they fit on a phone.
    Optional `matchMaxCols` sets the column-grid width of the slot boxes
    (default 4, 2 on phones). See orderChipOk(). First used by coupling_circuit_analysis.html Q1.

  Shape-based rendering (leftPanel:'shapeGrid' cells, match column titles,
  match:'shapeId' chips) uses two configurable globals, `SHAPE_VIEWBOX` and
  `MATCH_COL_TITLE_MAX_WIDTH` — override them in your own inline script
  BEFORE calling resetQuiz()/initQuizNav() if your file's own shapes use a
  different coordinate scale than the default (bjt_knowledge_basics.html's
  small BJT symbols / digital_knowledge_basics.html's waveforms & DIP
  packages, both on a `-32 -36 96 76` viewBox — bjt_knowledge_ac_params_
  formulas.html's own mini circuit thumbnails need `0 0 140 200` instead,
  and set both globals accordingly). For a file that mixes MULTIPLE shape
  families at once (e.g. bjt_knowledge_amp_config.html's tall circuit
  schematics alongside its own separate wide/short waveform shapes), set
  a per-question `shapeViewBox` field on the QUESTIONS[] entry instead —
  all three shape-rendering call sites (renderShapeGrid, the match
  column-title SVG, matchChipContent) check `data.shapeViewBox` first and
  fall back to the SHAPE_VIEWBOX global, so only questions that need a
  different scale from the file's own default have to say so.

  `kind:'truth'` — an interactive truth table: read-only input columns in
  natural binary-counting row order, plus one click-cyclable output column
  (blank -> 0 -> 1 -> blank per cell, via zFromClicks()/clickTruthZ() — the
  same click-cycle shape as `kind:'bits'`'s own bitFromClicks(), kept as its
  own separately-named function since the two kinds are conceptually
  different tables). `st.opts` is an array of `{ inputs: [...], z }` rows,
  built by `data.options()`. See renderTruth()'s own header comment for the
  two header shapes it supports (`data.headerGroups()` fixed grouped header
  vs `data.inputsHeading()`/`outputHeading()` plus an optional
  `data.inputCounts()` 2-or-3-input toggle) and which project files use
  which. `truthCorrectExplain(st)`/`truthMistakeLine(labels, st)` are
  shared, gate-agnostic helpers every 'truth' question's own
  correctExplain()/working() can call directly — the actual gate-logic
  data (which rows produce which Z, e.g. GATE_FN/buildTruthRows in
  digital_knowledge_logic_gates.html) stays page-local, same as
  AMP_CIRCUITS/GRID_CIRCUITS for shapeGrid — every file's own truth-table
  CONTENT is different enough (single gate vs multi-gate staged network)
  that centralising it wouldn't fit every file.

  `kind:'fill'` — a non-consuming pool of items (a chip stays pickable
  after being placed, never removed from the pool) placed onto one-or-more
  slot(s) elsewhere on the page, addressed by `data.slotIds` (an array of
  DOM element ids) and SLOT index — not by pool-item index, so a slot's
  correctness is independent of which/how-many pool items exist, and the
  same pool item can be placed into more than one slot if a question ever
  needs that. Each slot element `elId` needs a sibling text target
  `elId + 'Text'` for its rendered content, and `onclick="slotClicked(N)"`
  wired directly in the page's own markup (N = the slot's 0-based index
  within THAT question's own `slotIds` array, not a global index).
  `st.slotPlaced` is an array (one per slot) of the placed pool-item index
  or null. First (and so far only) used by
  digital_circuit_derivation_ab.html for a single persistent circuit
  diagram spanning every question, progressively revealed as fill
  questions are answered — that reveal/visibility logic
  (updateReveal()/RENDER_EXTRA) and the "always show this one circuit,
  never swapLeftPanel('none') it away" behaviour (a page-local no-op
  swapLeftPanel() override) are both page-local, since no other file
  shares that architecture yet.

  `kind:'switches'` — a bank of individual toggle switches, one per bit,
  each starting OFF and flipping 0<->1 on click (no blank third state — a
  physical switch is never genuinely unset, unlike a 'bits'/'truth' table
  cell). `data.switchLabels()` gives each switch's label (e.g. a 4-bit BCD
  input: `['A3','A2','A1','A0']`); `data.options()` gives the single
  correct bit array, MSB-first matching switchLabels' own order — there's
  only ever one bank of switches per question, not per-row values like
  'bits'. Correctness is per-bit (`st.switches` vs `st.cor`); the engine
  has no idea what the bits MEAN or decode to — any derived output a
  question wants to show (e.g. a live 7-segment glyph reacting to the
  current switch state) is entirely page-local, read from `Q[cur].switches`
  via `RENDER_EXTRA` on every render. First used by
  digital_bcd_decoder_practice.html (a 7447 BCD-to-7-segment exercise:
  given a target digit, set the 4 BCD switches, Check reveals the actual
  decoded segment pattern).

  Every function that runs on EVERY render regardless of the current
  question's own kind (the qMatch/qBits/qOptions display toggles inside
  renderQuestion(), and swapLeftPanel()'s per-mode panel toggles) null-checks
  its target element first — a page that never uses 'match'/'bits'/'viz'
  doesn't need to carry those containers in its own markup just to avoid a
  crash. The kind-specific render functions themselves (renderMatch(),
  renderBits(), renderShapeGrid()) are NOT defensive — if the current
  question's own `kind` needs one of these, its container genuinely must
  exist, and a missing one is a real authoring bug worth throwing on rather
  than silently swallowing.
*/

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

// Coordinate scale for shapeGrid cells / match column titles / match:shapeId
// chips — override both before calling resetQuiz() if your page's own
// shapes use a different scale (see this file's own header comment).
let SHAPE_VIEWBOX = '-32 -36 96 76';
let MATCH_COL_TITLE_MAX_WIDTH = 80;

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// Generic stacked-fraction helper (numerator over denominator) — identical
// across every file that had its own copy of this; genuinely file-agnostic.
function frac(num, den) { return `<span class="working-frac"><span class="num">${num}</span><span class="den">${den}</span></span>`; }

// Square root with the bar drawn over everything inside it, like frac() does for the
// fraction line: sqrt(`${a}² + ${b}²`). The radical sign is sized to the content.
function sqrt(inner) { return `<span class="working-sqrt"><span class="sqrt-sign">√</span><span class="sqrt-body">${inner}</span></span>`; }

// Formats a number to AT MOST `decimals` places, trimming trailing zeros
// (and a trailing decimal point) — e.g. trimNum(1.750, 3) -> "1.75",
// trimNum(0, 2) -> "0", trimNum(-2, 1) -> "-2". Same parseFloat(x.toFixed(n))
// trick several bespoke files (e.g. jfet_self_bias.html's own fmtV/fmtA)
// already used locally — shared here so every quiz's meter/badge value text
// follows one consistent convention instead of each file re-rolling it.
function trimNum(v, decimals) { return parseFloat(v.toFixed(decimals)).toString(); }

// kind:'multi' questions allow any number of selections; kind:'match'
// questions sort every option into one of N columns; kind:'bits' fills in a
// table of binary digits by click-cycling each cell; everything else is
// single-select (A/B/C/D...). `sel`/`cor` are a single index for single-
// select, an array of indices for multi, or (for match) `cor` is an array of
// correct column-per-option and live placement lives in `st.place` (array of
// column-per-option, null = still in the pool). For bits, `cor` is a 2D
// array [row][col] of correct 0/1 values and live input lives in
// `st.clicks` (2D array of click counts — every cell starts blank, each
// click cycles it: blank -> 0 -> 1 -> blank).
function isMulti(data) { return data.kind === 'multi'; }
function isMatch(data) { return data.kind === 'match'; }
function isBits(data) { return data.kind === 'bits'; }
function isTruth(data) { return data.kind === 'truth'; }
function isFill(data) { return data.kind === 'fill'; }
function isSwitches(data) { return data.kind === 'switches'; }
function bitFromClicks(n) { const m = n % 3; return m === 0 ? null : m - 1; }
// 'truth' cells cycle the same blank→0→1→blank way as 'bits' cells — kept as
// its own identically-implemented function (not an alias) since the two
// kinds' semantics are conceptually different (a truth table's Z column vs
// a fixed bit pattern) and every prior kind in this engine gets its own
// same-shaped helper, even when the logic happens to match.
function zFromClicks(n) { const m = n % 3; return m === 0 ? null : m - 1; }
// Shared, gate-agnostic correctExplain() for any 'truth' question.
function truthCorrectExplain(st) {
  const wrongCount = st.opts.filter((o, i) => zFromClicks(st.clicks[i]) !== st.cor[i]).length;
  return wrongCount === 0 ? `All ${st.opts.length} rows correct` : `${st.opts.length - wrongCount} of ${st.opts.length} rows correct`;
}
// Shared "list the wrong rows" working() fragment — `labels` is the
// space-joined input column labels (e.g. "C B A" or "A"), given by the question since column labels/order are genuinely per-question.
function truthMistakeLine(labels, st) {
  const mistakes = st.opts
    .map((o, i) => ({ o, i }))
    .filter(({ i }) => zFromClicks(st.clicks[i]) !== st.cor[i])
    .map(({ o }) => `${labels} = ${o.inputs.join(' ')}`);
  return mistakes.length
    ? `<div class="working-step" style="margin-top:.6rem">Incorrect rows:</div><div class="working-line">${mistakes.join(', ')}</div>`
    : '';
}

// True when the student pressed Check having entered nothing at all — shown
// as "Not answered" (and marked wrong) instead of being silently graded.
// 'switches' is never unanswered: every switch always holds a real 0/1.
function isUnanswered(data, st) {
  if (isBits(data)) return st.clicks.every(row => row.every(n => bitFromClicks(n) === null));
  if (isTruth(data)) return st.clicks.every(n => zFromClicks(n) === null);
  if (isFill(data)) return st.slotPlaced.every(p => p === null);
  if (isSwitches(data)) return false;
  if (isMatch(data)) return data.reusablePool ? st.assign.every(a => a === null) : st.place.every(p => p === null);
  return isMulti(data) ? st.sel.length === 0 : st.sel === null;
}

// kind:'match' + order:true — is step i placed alone in its slot, with every
// step it depends on (opt.after = [keys]) sitting in an EARLIER slot?
function orderChipOk(st, i) {
  const p = st.place[i];
  if (p === null) return false;
  if (st.opts.filter((_, k) => st.place[k] === p).length !== 1) return false;
  return (st.opts[i].after || []).every(key => {
    const k = st.opts.findIndex(o => o.key === key);
    return k !== -1 && st.place[k] !== null && st.place[k] < p;
  });
}

function isAnswerCorrect(data, st) {
  if (isBits(data)) return st.clicks.every((row, r) => row.every((n, c) => bitFromClicks(n) === st.cor[r][c]));
  if (isTruth(data)) return st.clicks.every((n, r) => zFromClicks(n) === st.cor[r]);
  // cor[slot] === -1 means no pool option targets that slot at all — a
  // slot that should CORRECTLY stay empty (e.g. a segment that's OFF for
  // a given digit), not an unanswered one. Every existing kind:'fill'
  // question provides one option per slot, so cor[slot] is never -1 for
  // them and this branch never changes their behaviour.
  if (isFill(data)) return st.slotPlaced.every((p, slot) => st.cor[slot] === -1 ? p === null : p === st.cor[slot]);
  if (isSwitches(data)) return st.switches.every((b, i) => b === st.cor[i]);
  if (isMatch(data)) {
    if (data.reusablePool) return st.assign.every((_, c) => isColumnCorrectReusable(st, c));
    if (data.matchByLabel) return st.corLabel.every((_, c) => matchColumnCorrect(st, c));
    if (data.order) return st.opts.every((_, i) => orderChipOk(st, i));
    return st.place.every((p, i) => p === st.cor[i]);
  }
  if (!isMulti(data)) return st.sel === st.cor;
  const a = [...st.sel].sort((x, y) => x - y), b = [...st.cor].sort((x, y) => x - y);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function selectedLabel(data, st) {
  if (isUnanswered(data, st)) return 'Not answered';
  if (isBits(data)) {
    let correct = 0, total = 0;
    st.clicks.forEach((row, r) => row.forEach((n, c) => { total++; if (bitFromClicks(n) === st.cor[r][c]) correct++; }));
    return `${correct} / ${total} bits correct`;
  }
  if (isTruth(data)) {
    const correct = st.clicks.filter((n, r) => zFromClicks(n) === st.cor[r]).length;
    return `${correct} / ${st.opts.length} rows correct`;
  }
  if (isFill(data)) {
    const correctCount = st.slotPlaced.filter((p, slot) => p === st.cor[slot]).length;
    return `${correctCount} / ${st.slotPlaced.length} correctly placed`;
  }
  if (isSwitches(data)) return st.switches.join('');
  if (isMatch(data)) {
    if (data.reusablePool) {
      const correctCount = st.assign.filter((_, c) => isColumnCorrectReusable(st, c)).length;
      return `${correctCount} / ${st.assign.length} correctly placed`;
    }
    if (data.matchByLabel) {
      const correctCount = st.corLabel.filter((_, c) => matchColumnCorrect(st, c)).length;
      return `${correctCount} / ${st.corLabel.length} correctly placed`;
    }
    if (data.order) return `${st.opts.filter((_, i) => orderChipOk(st, i)).length} / ${st.opts.length} steps in a valid place`;
    const correctCount = st.place.filter((p, i) => p === st.cor[i]).length;
    return `${correctCount} / ${st.opts.length} correctly sorted`;
  }
  const asLabel = i => data.leftPanel === 'shapeGrid' ? (i + 1) : LETTERS[i];
  if (!isMulti(data)) {
    if (st.sel == null || !st.opts[st.sel]) return 'Not answered';
    return data.leftPanel === 'shapeGrid' ? `${data.shapeNoun || 'Circuit'} ${asLabel(st.sel)}` : st.opts[st.sel].label;
  }
  return st.sel.length ? [...st.sel].sort((a, b) => a - b).map(asLabel).join(', ') : 'Not answered';
}

// Fills in the fully-correct answer for a question without marking it
// answered — used by jump()/jumpToSummary() to fast-forward prior questions.
// Works across every kind.
function fillCorrectSelection(i) {
  const data = QUESTIONS[i], st = Q[i];
  if (isBits(data)) st.clicks = st.cor.map(row => row.map(bit => bit + 1)); // clicks bit+1 -> bitFromClicks() lands on 0/1 (0 would land on blank)
  else if (isTruth(data)) st.clicks = st.cor.map(z => z + 1); // same +1 trick as bits: zFromClicks(z+1) lands back on z
  else if (isFill(data)) st.slotPlaced = st.cor.map(c => c === -1 ? null : c); // -1 = correctly-empty slot, not a real pool-item index
  else if (isSwitches(data)) st.switches = st.cor.slice();
  else if (isMatch(data)) {
    if (data.reusablePool) st.assign = st.assign.map((_, c) => st.opts.findIndex(o => o.cols.includes(c)));
    else st.place = st.cor.slice();
  }
  else if (isMulti(data)) st.sel = [...st.cor];
  else st.sel = st.cor;
}

let Q = [];   // per-question live state: { sel, ans, cor, opts, place?, clicks? }
let cur = 0;  // 0-based index into QUESTIONS

function buildProgressDots() {
  document.getElementById('progressDots').innerHTML =
    QUESTIONS.map((_, i) => `<div class="progress-dot" id="dot-${i}"></div>`).join('');
}

function updateProgress() {
  QUESTIONS.forEach((_, i) => {
    const d = document.getElementById('dot-' + i);
    d.className = 'progress-dot';
    if (i === cur) d.classList.add('active'); else if (Q[i].ans) d.classList.add('done');
  });
  document.getElementById('progressLabel').textContent = (cur + 1) + ' / ' + QUESTIONS.length;
}

// ── leftPanel:'shapeGrid' ──
function renderShapeGrid() {
  const st = Q[cur], data = QUESTIONS[cur], multi = isMulti(data);
  const c = document.getElementById('shapeGridCells'); c.innerHTML = '';
  // optional data.shapeColumns: cells per row (the stylesheet's default is 4)
  c.style.gridTemplateColumns = data.shapeColumns ? `repeat(${data.shapeColumns}, 1fr)` : '';
  st.opts.forEach((opt, i) => {
    const cell = document.createElement('div'); cell.className = 'shape-cell';
    const selected = multi ? st.sel.includes(i) : i === st.sel;
    if (st.ans) {
      if (opt.type === 'correct') {
        // Single-select: the correct circuit is always shown correct/green
        // regardless of pick, matching renderOptions()'s convention. Multi:
        // a correct one the student didn't pick is "missed" (amber).
        const missed = multi && !selected;
        cell.classList.add(missed ? 'missed' : 'correct');
      }
      else cell.classList.add(selected ? 'wrong' : 'dimmed');
    } else {
      if (selected) cell.classList.add('selected');
      cell.addEventListener('click', () => selectOption(i));
    }
    const content = opt.shapeId
      ? `<svg viewBox="${data.shapeViewBox || SHAPE_VIEWBOX}"><use href="#${opt.shapeId}"/></svg>`
      : `<div class="shape-cell-text">${opt.label}</div>`;
    cell.innerHTML = `<span class="shape-num">${i + 1}</span>${content}`;
    c.appendChild(cell);
  });
}

function renderOptions() {
  const st = Q[cur], data = QUESTIONS[cur], multi = isMulti(data);
  const c = document.getElementById('qOptions'); c.innerHTML = '';
  st.opts.forEach((opt, i) => {
    const btn = document.createElement('button'); btn.className = 'option-btn';
    const selected = multi ? st.sel.includes(i) : i === st.sel;
    btn.innerHTML = `<span class="option-letter">${LETTERS[i]}</span><span>${opt.label}</span>`;
    if (st.ans) {
      btn.disabled = true;
      if (opt.type === 'correct') {
        // The correct answer is always shown correct/green — whether or not
        // it was selected — matching the single-select convention. For
        // multi-select, a correct option the student didn't pick is
        // "missed" (amber) rather than plain wrong (red).
        const missed = multi && !selected;
        btn.classList.add(missed ? 'missed' : 'correct');
        btn.innerHTML += `<span class="result-icon">${missed ? '○' : '✓'}</span>`;
      } else if (selected) { btn.classList.add('wrong'); btn.innerHTML += `<span class="result-icon">✗</span>`; }
      else btn.classList.add('dimmed');
    } else {
      if (selected) btn.classList.add('selected');
      btn.addEventListener('click', () => selectOption(i));
    }
    c.appendChild(btn);
  });
}

function selectOption(i) {
  const st = Q[cur], data = QUESTIONS[cur];
  if (st.ans) return;
  if (isMulti(data)) {
    const pos = st.sel.indexOf(i);
    if (pos >= 0) st.sel.splice(pos, 1); else st.sel.push(i);
  } else {
    st.sel = i;
  }
  renderQuestion();
}

// ── kind:'match' — click a pool chip to "pick it up" (st.sel = its index),
// then click a column to drop it there. Click a placed chip to send it back
// to the pool. No drag events at all, so it behaves identically on mouse,
// touch and keyboard. columns() may return any number of targets, each
// either a plain string (a text pill) or `{ shapeId }` (rendered as an SVG
// shape via matchChipContent() instead). Pool/placed chips work the same
// way via opt.shapeId.
function matchChipContent(opt, constrained, viewBox) {
  if (!opt.shapeId) return opt.label;
  const svgStyle = constrained ? 'width:100%;max-width:92px;height:auto;display:block' : 'width:92px;height:auto;display:block';
  return `<svg viewBox="${viewBox || SHAPE_VIEWBOX}" style="${svgStyle}"><use href="#${opt.shapeId}"/></svg>`;
}

// kind:'match' + order:true + numbered:true — no slot boxes: click a step to
// give it the next number, click a numbered step to take its number back (the
// later numbers close up). st.place[i] is still the 0-based slot, so grading,
// the answer key and fast-forward all work unchanged.
function renderOrderList() {
  const st = Q[cur], data = QUESTIONS[cur];
  document.getElementById('matchColumns').style.display = 'none';
  const nothingYet = st.place.every(p => p === null);
  document.getElementById('matchPoolRow').classList.toggle('needs-pick', !st.ans && nothingYet);
  const pool = document.getElementById('matchPool');
  pool.classList.toggle('needs-pick', !st.ans && nothingYet);
  pool.innerHTML = '';
  // short chips sit in a fixed grid (default 3 across, `orderCols` to change) so the list stays compact, phones included
  pool.style.display = 'grid';
  pool.style.gridTemplateColumns = `repeat(${data.orderCols || 3}, 1fr)`;
  // `prefilled` steps are given: locked chips numbered 1..k above the list, so clickable steps are numbered from k + 1
  const given = data.prefilled || [];
  given.forEach((label, n) => {
    const chip = document.createElement('div');
    chip.className = 'match-chip order-chip picked';
    chip.style.cursor = 'default';
    chip.innerHTML = `<span class="order-num set">${n + 1}</span><span>${label}</span>`;   // span keeps the spaces (the chip is a flex row)
    pool.appendChild(chip);
  });
  st.opts.forEach((opt, i) => {
    const chip = document.createElement('button');
    const placed = st.place[i] !== null;
    chip.className = 'match-chip order-chip' + (placed ? ' picked' : '');
    chip.innerHTML = `<span class="order-num${placed ? ' set' : ''}">${placed ? st.place[i] + 1 + given.length : ''}</span><span>${opt.label}</span>`;
    if (st.ans) {
      chip.disabled = true;
      chip.classList.remove('picked');
      chip.classList.add(orderChipOk(st, i) ? 'correct' : 'wrong');
    } else {
      chip.addEventListener('click', (e) => { e.stopPropagation(); orderToggle(i); });
    }
    pool.appendChild(chip);
  });
}

function orderToggle(i) {
  const st = Q[cur];
  if (st.ans) return;
  if (st.place[i] === null) {
    st.place[i] = st.place.filter(p => p !== null).length;   // next number
  } else {
    const n = st.place[i];
    st.place[i] = null;
    st.place.forEach((p, k) => { if (p !== null && p > n) st.place[k] = p - 1; });   // close the gap
  }
  renderQuestion();
}

function renderMatch() {
  const st = Q[cur], data = QUESTIONS[cur];
  if (data.order && data.numbered) return renderOrderList();
  const cols = data.columns();

  const picking = st.sel !== null;
  const poolHasItems = st.opts.some((_, i) => st.place[i] === null);
  // When nothing is picked yet (and the pool isn't empty), flash the pool
  // itself to prompt the student to pick a word — the mirror image of the
  // column glow that prompts them to place one once it's picked.
  const needsPick = !st.ans && !picking && poolHasItems;
  document.getElementById('matchPoolRow').classList.toggle('needs-pick', needsPick);
  document.getElementById('matchPool').classList.toggle('needs-pick', needsPick);

  const pool = document.getElementById('matchPool');
  pool.innerHTML = '';
  pool.style.display = ''; pool.style.gridTemplateColumns = '';   // a numbered-order question may have made it a grid
  st.opts.forEach((opt, i) => {
    if (st.place[i] !== null) return;
    const chip = document.createElement('button');
    const isPicked = st.sel === i;
    chip.className = 'match-chip' + (isPicked ? ' picked' : '') + (opt.shapeId ? ' match-chip-shape' : '');
    chip.innerHTML = matchChipContent(opt, false, data.shapeViewBox);
    chip.disabled = st.ans || (picking && !isPicked);
    // Checked with this chip never placed: flag it as unassigned (decoys that
    // should stay in the pool are left as plain dimmed chips).
    if (st.ans && st.cor[i] !== null) chip.classList.add('wrong', 'unassigned');
    if (!chip.disabled) chip.addEventListener('click', (e) => { e.stopPropagation(); selectPoolItem(i); });
    pool.appendChild(chip);
  });

  const colsEl = document.getElementById('matchColumns');
  colsEl.innerHTML = '';
  colsEl.style.display = '';   // a numbered-order question may have hidden it
  const maxCols = window.innerWidth < 500 ? 2 : (data.matchMaxCols || 4);
  colsEl.style.gridTemplateColumns = `repeat(${Math.min(cols.length, maxCols)}, 1fr)`;
  cols.forEach((col, colIdx) => {
    const colDiv = document.createElement('div');
    colDiv.className = 'match-column';
    colDiv.addEventListener('click', () => assignToColumn(colIdx));

    const arrow = document.createElement('div'); arrow.className = 'match-col-arrow'; arrow.textContent = '▼';
    const title = document.createElement('div'); title.className = 'match-col-title';
    title.innerHTML = (typeof col === 'string') ? col : `<svg viewBox="${data.shapeViewBox || SHAPE_VIEWBOX}" style="width:100%;max-width:${MATCH_COL_TITLE_MAX_WIDTH}px;display:block;margin:0 auto"><use href="#${col.shapeId}"/></svg>`;
    const items = document.createElement('div'); items.className = 'match-col-items';

    st.opts.forEach((opt, i) => {
      if (st.place[i] !== colIdx) return;
      const chip = document.createElement('button');
      chip.className = 'match-chip' + (opt.shapeId ? ' match-chip-shape' : '');
      chip.innerHTML = matchChipContent(opt, true, data.shapeViewBox);
      if (st.ans) {
        chip.disabled = true;
        chip.classList.add((data.order ? orderChipOk(st, i) : st.place[i] === st.cor[i]) ? 'correct' : 'wrong');
      } else {
        chip.disabled = picking;
        if (!chip.disabled) chip.addEventListener('click', (e) => { e.stopPropagation(); unassignItem(i); });
      }
      items.appendChild(chip);
    });

    if (st.ans) {
      const expected = st.cor.filter(c => c === colIdx).length;
      const placed = st.opts.filter((_, i) => st.place[i] === colIdx).length;
      for (let k = placed; k < expected; k++) items.appendChild(unassignedChip());
    }

    colDiv.append(arrow, title, items);
    colDiv.classList.toggle('droppable', !st.ans && picking);
    colsEl.appendChild(colDiv);
  });
}

// Stand-in shown in a column that the student left empty once the question
// is checked — the "unassigned" counterpart to a correct/wrong placed chip.
function unassignedChip() {
  const chip = document.createElement('span');
  chip.className = 'match-chip wrong unassigned';
  chip.textContent = 'Unassigned';
  return chip;
}

function selectPoolItem(i) {
  const st = Q[cur];
  if (st.ans) return;
  st.sel = (st.sel === i) ? null : i;
  renderQuestion();
}

function assignToColumn(colIdx) {
  const st = Q[cur];
  if (st.ans || st.sel === null) return;
  if (QUESTIONS[cur].order && st.place.includes(colIdx)) return;   // order mode: one step per slot — send the occupant back first
  st.place[st.sel] = colIdx;
  st.sel = null;
  renderQuestion();
}

function unassignItem(i) {
  const st = Q[cur];
  if (st.ans) return;
  st.place[i] = null;
  renderQuestion();
}

// matchColumnCorrect(st, c) — is exactly one item sitting under column c,
// and does its LABEL (not its specific option identity) match what that
// column expects? Used instead of the default exact place[i]===cor[i]
// check for `matchByLabel` questions, where several pool options can share
// byte-identical text — any one of those interchangeable chips is a valid
// fill for any of their shared columns, not just the one it happened to
// start out mapped to before shuffle. Still requires exactly ONE chip per
// column, so stacking two chips onto one column and leaving another empty
// is correctly marked wrong, not accidentally rewarded.
function matchColumnCorrect(st, c) {
  const placedHere = st.opts.filter((o, i) => st.place[i] === c);
  return placedHere.length === 1 && placedHere[0].label === st.corLabel[c];
}

// ── kind:'match', reusablePool:true — a genuinely different mechanic from
// the standard one-option-per-column match above: the pool never empties
// (an option can be assigned to several columns at once), so state is keyed
// per COLUMN (st.assign[colIdx] = option index or null) instead of per
// OPTION (st.place[i] = column index). options() gives {label, cols:
// [colIdx, ...]} — the list of columns that option is a correct fill for.
function isColumnCorrectReusable(st, c) {
  const optIdx = st.assign[c];
  return optIdx !== null && st.opts[optIdx].cols.includes(c);
}
function renderMatchReusable() {
  const st = Q[cur], data = QUESTIONS[cur];
  const cols = data.columns();

  const picking = st.sel !== null;
  const needsPick = !st.ans && !picking;
  document.getElementById('matchPoolRow').classList.toggle('needs-pick', needsPick);
  document.getElementById('matchPool').classList.toggle('needs-pick', needsPick);

  const pool = document.getElementById('matchPool');
  pool.innerHTML = '';
  st.opts.forEach((opt, i) => {
    const chip = document.createElement('button');
    const isPicked = st.sel === i;
    chip.className = 'match-chip' + (isPicked ? ' picked' : '') + (opt.shapeId ? ' match-chip-shape' : '');
    chip.innerHTML = matchChipContent(opt, false, data.shapeViewBox);
    chip.disabled = st.ans || (picking && !isPicked);
    if (!chip.disabled) chip.addEventListener('click', (e) => { e.stopPropagation(); selectPoolItemReusable(i); });
    pool.appendChild(chip);
  });

  const colsEl = document.getElementById('matchColumns');
  colsEl.innerHTML = '';
  const maxCols = window.innerWidth < 500 ? 2 : 4;
  colsEl.style.gridTemplateColumns = `repeat(${Math.min(cols.length, maxCols)}, 1fr)`;
  cols.forEach((col, colIdx) => {
    const colDiv = document.createElement('div');
    colDiv.className = 'match-column';
    colDiv.addEventListener('click', () => assignToColumnReusable(colIdx));

    const arrow = document.createElement('div'); arrow.className = 'match-col-arrow'; arrow.textContent = '▼';
    const title = document.createElement('div'); title.className = 'match-col-title';
    title.innerHTML = (typeof col === 'string') ? col : `<svg viewBox="${data.shapeViewBox || SHAPE_VIEWBOX}" style="width:100%;max-width:${MATCH_COL_TITLE_MAX_WIDTH}px;display:block;margin:0 auto"><use href="#${col.shapeId}"/></svg>`;
    const items = document.createElement('div'); items.className = 'match-col-items';

    const assignedIdx = st.assign[colIdx];
    if (assignedIdx !== null) {
      const opt = st.opts[assignedIdx];
      const chip = document.createElement('button');
      chip.className = 'match-chip' + (opt.shapeId ? ' match-chip-shape' : '');
      chip.innerHTML = matchChipContent(opt, true, data.shapeViewBox);
      if (st.ans) {
        chip.disabled = true;
        chip.classList.add(opt.cols.includes(colIdx) ? 'correct' : 'wrong');
      } else {
        chip.disabled = picking;
        if (!chip.disabled) chip.addEventListener('click', (e) => { e.stopPropagation(); unassignColumnReusable(colIdx); });
      }
      items.appendChild(chip);
    } else if (st.ans) {
      items.appendChild(unassignedChip());
    }

    colDiv.append(arrow, title, items);
    colDiv.classList.toggle('droppable', !st.ans && picking);
    colsEl.appendChild(colDiv);
  });
}
function selectPoolItemReusable(i) {
  const st = Q[cur];
  if (st.ans) return;
  st.sel = (st.sel === i) ? null : i;
  renderQuestion();
}
function assignToColumnReusable(colIdx) {
  const st = Q[cur];
  if (st.ans || st.sel === null) return;
  st.assign[colIdx] = st.sel;
  st.sel = null;
  renderQuestion();
}
function unassignColumnReusable(colIdx) {
  const st = Q[cur];
  if (st.ans) return;
  st.assign[colIdx] = null;
  renderQuestion();
}

// ── kind:'bits' — a fixed 4-bit-wide binary entry table (the only shape
// needed so far — see digital_knowledge_basics.html). Every cell starts
// blank; each click cycles blank -> 0 -> 1 -> blank.
function renderBits() {
  const st = Q[cur];
  const body = document.getElementById('bitsBody');
  body.innerHTML = '';
  st.opts.forEach((row, r) => {
    const tr = document.createElement('tr');
    const valTd = document.createElement('td');
    valTd.textContent = row.value;
    tr.appendChild(valTd);
    for (let c = 0; c < 4; c++) {
      const td = document.createElement('td');
      const bit = bitFromClicks(st.clicks[r][c]);
      td.textContent = bit === null ? '' : String(bit);
      if (st.ans) {
        if (bit === null) td.textContent = '—';
        td.className = 'bits-cell ' + (bit === st.cor[r][c] ? 'correct' : 'wrong') + (bit === null ? ' unassigned' : '');
      } else {
        td.className = 'bits-cell';
        td.addEventListener('click', () => clickBit(r, c));
      }
      tr.appendChild(td);
    }
    body.appendChild(tr);
  });
}

function clickBit(r, c) {
  const st = Q[cur];
  if (st.ans) return;
  st.clicks[r][c]++;
  renderQuestion();
}

// ── kind:'truth' — a staged/interactive truth table: read-only input
// columns (natural binary-counting row order — a truth table shouldn't
// shuffle) plus one click-cyclable output column (blank -> 0 -> 1 -> blank
// per cell, via zFromClicks/clickTruthZ). st.opts is an array of
// { inputs: [...], z } rows; data.options() (or data.options(n) — see
// below) builds them.
//
// Two header shapes exist across the project's truth-table files, and this
// function supports BOTH, branching on which fields a question provides:
//   - data.headerGroups() -> [{label, span}, ...] fixed grouped header row
//     (targets #truthGroupHeads) — the more common shape (boolean_algebra/
//     logic_combos/truth_tables.html), for staged/multi-gate build-ups
//     where the columns naturally fall into named groups ("Inputs",
//     "Stage 1", "Output", etc).
//   - data.inputsHeading()/data.outputHeading() -> single "Inputs"/"Output"
//     header cells (targets #truthInputHead/#truthOutputHead), optionally
//     paired with data.inputCounts()/data.defaultInputCount()/a 2-or-3-input
//     TOGGLE (targets #truthToggle) — digital_knowledge_logic_gates.html's
//     own single-gate-at-a-time shape, where inputLabels()/options() take
//     the current input count `n` as an argument instead of being called
//     plain (every other 'truth' field is called the same way as other
//     kinds' fields; only these two differ, and only for this shape).
// Either way, data.inputLabels() (or data.inputLabels(n)) and
// data.outputLabel() feed the shared #truthColLabels row, and the row body
// itself (targets #truthBody) is rendered identically regardless of shape.
function renderTruth() {
  const st = Q[cur], data = QUESTIONS[cur];
  const inputLabels = data.inputCounts ? data.inputLabels(st.n) : data.inputLabels();

  // Staged/multi-gate build-ups (digital_knowledge_logic_combos.html,
  // digital_truth_tables.html) optionally dim already-irrelevant columns
  // and draw a double-line divider between column groups (raw inputs |
  // staged outputs | final output), and/or show extra read-only reference
  // columns AFTER the fillable Z column (e.g. previewing a later stage's
  // own output ahead of time). All three are optional per question — a
  // single-pass 'truth' question (no staging) simply omits them and
  // nothing is highlighted/dimmed/trailing.
  const highlight = data.highlightLabels ? data.highlightLabels() : [];
  const breaks = data.groupBreakAfter ? data.groupBreakAfter() : [];
  const trailingLabels = data.trailingLabels ? data.trailingLabels() : [];
  const colClass = i => (highlight.length && !highlight.includes(inputLabels[i]) ? ' truth-dim' : '') + (breaks.includes(i) ? ' truth-group-end' : '');
  const trailingClass = highlight.length ? ' truth-dim' : '';

  if (data.headerGroups) {
    const groupHeadsEl = document.getElementById('truthGroupHeads');
    if (groupHeadsEl) groupHeadsEl.innerHTML = data.headerGroups().map(g => `<th colspan="${g.span}">${g.label}</th>`).join('');
  } else {
    const inputHeadEl = document.getElementById('truthInputHead');
    if (inputHeadEl) { inputHeadEl.colSpan = inputLabels.length; inputHeadEl.innerHTML = data.inputsHeading(); }
    const outputHeadEl = document.getElementById('truthOutputHead');
    if (outputHeadEl) outputHeadEl.textContent = data.outputHeading();
    const toggle = document.getElementById('truthToggle');
    if (toggle) {
      if (data.inputCounts) {
        toggle.style.display = 'flex';
        toggle.innerHTML = '';
        data.inputCounts().forEach(n => {
          const btn = document.createElement('button');
          btn.className = 'truth-toggle-btn' + (st.n === n ? ' active' : '');
          btn.textContent = n + '-input';
          btn.addEventListener('click', () => setTruthInputCount(n));
          toggle.appendChild(btn);
        });
      } else {
        toggle.style.display = 'none';
      }
    }
  }

  const colLabelsEl = document.getElementById('truthColLabels');
  if (colLabelsEl) {
    colLabelsEl.innerHTML = inputLabels.map((l, i) => `<th class="${colClass(i)}">${l}</th>`).join('') +
      `<th>${data.outputLabel()}</th>` +
      trailingLabels.map(l => `<th class="${trailingClass}">${l}</th>`).join('');
  }

  const body = document.getElementById('truthBody');
  body.innerHTML = '';
  st.opts.forEach((row, r) => {
    const tr = document.createElement('tr');
    row.inputs.forEach((v, i) => {
      const td = document.createElement('td');
      td.textContent = String(v);
      td.className = 'truth-input-cell' + colClass(i);
      tr.appendChild(td);
    });
    const zTd = document.createElement('td');
    const z = zFromClicks(st.clicks[r]);
    zTd.textContent = z === null ? '' : String(z);
    if (st.ans) {
      if (z === null) zTd.textContent = '—';
      zTd.className = 'bits-cell' + (z === st.cor[r] ? ' correct' : ' wrong') + (z === null ? ' unassigned' : '');
    } else {
      zTd.className = 'bits-cell';
      zTd.addEventListener('click', () => clickTruthZ(r));
    }
    tr.appendChild(zTd);
    (row.trailing || []).forEach(v => {
      const td = document.createElement('td');
      td.textContent = v === null ? '' : String(v);
      td.className = 'truth-input-cell' + trailingClass;
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

function clickTruthZ(r) {
  const st = Q[cur];
  if (st.ans) return;
  st.clicks[r]++;
  renderQuestion();
}

// Only relevant for questions with data.inputCounts (the 2/3-input toggle
// shape) — switching input count rebuilds the table from scratch for the
// new n and clears any existing answer, since the previous table's clicks
// don't mean anything once the row count itself has changed.
function setTruthInputCount(n) {
  const st = Q[cur], data = QUESTIONS[cur];
  if (st.n === n) return;
  st.n = n;
  st.opts = data.options(n);
  st.cor = st.opts.map(row => row.z);
  st.clicks = st.opts.map(() => 0);
  st.ans = false;
  renderQuestion();
}

// ── kind:'fill' — a non-consuming pool of items (a chip stays pickable
// after being placed) placed onto one-or-more slot(s) elsewhere on the
// page, addressed by `data.slotIds` (an array of DOM element ids) and SLOT
// index — not by pool-item index, so a slot's correctness is independent
// of which/how-many pool items exist, and the same pool item can be
// placed into more than one slot if a question ever needs that. Each slot
// element `elId` needs a sibling text target `elId + 'Text'` for its
// rendered content. `st.slotPlaced` is an array (one per slot) of the
// placed pool-item index or null. First (and so far only) used by
// digital_circuit_derivation_ab.html — a single persistent circuit
// diagram, progressively revealed as fill questions are answered; that
// reveal logic is entirely page-local (see its own updateReveal(), called
// via RENDER_EXTRA) since no other file shares this "one diagram spans
// every question" architecture yet. The needs-pick pulse styling targets
// (`circuitPanel`/`circuitArrow`) are page-specific-sounding ids, kept
// null-checked/defensive; `fillPool`/`fillPoolRow` are core to the
// mechanic itself, same non-defensive convention as `matchPool`.
function renderFill() {
  const st = Q[cur], data = QUESTIONS[cur];
  const picking = st.sel !== null;
  const needsPick = !st.ans && !picking && st.slotPlaced.some((p, slot) => p === null && st.cor[slot] !== -1);
  const circuitNeedsPick = !st.ans && picking;
  const poolRowEl = document.getElementById('fillPoolRow');
  if (poolRowEl) poolRowEl.classList.toggle('needs-pick', needsPick);
  const circuitPanelEl = document.getElementById('circuitPanel');
  if (circuitPanelEl) circuitPanelEl.classList.toggle('needs-pick', circuitNeedsPick);
  const circuitArrowEl = document.getElementById('circuitArrow');
  if (circuitArrowEl) circuitArrowEl.classList.toggle('needs-pick', circuitNeedsPick);

  const pool = document.getElementById('fillPool');
  pool.classList.toggle('needs-pick', needsPick);
  pool.innerHTML = '';
  st.opts.forEach((opt, i) => {
    const chip = document.createElement('button');
    const isPicked = st.sel === i;
    chip.className = 'match-chip' + (isPicked ? ' picked' : '');
    chip.innerHTML = opt.poolHtml;
    chip.disabled = st.ans || (picking && !isPicked);
    if (!chip.disabled) chip.addEventListener('click', (e) => { e.stopPropagation(); selectFillItem(i); });
    pool.appendChild(chip);
  });

  data.slotIds.forEach((elId, slot) => {
    const box = document.getElementById(elId);
    const txt = document.getElementById(elId + 'Text');
    const placedIdx = st.slotPlaced[slot];
    box.classList.remove('filled', 'correct', 'wrong', 'plain');
    box.classList.remove('unassigned');
    if (placedIdx === null) {
      txt.innerHTML = '';
      if (st.ans && st.cor[slot] !== -1) { txt.textContent = '—'; box.classList.add('wrong', 'unassigned'); box.title = 'Unassigned'; }
    } else {
      txt.innerHTML = st.opts[placedIdx].poolHtml;
      box.classList.add('filled');
      if (st.ans) box.classList.add(placedIdx === st.cor[slot] ? 'correct' : 'wrong');
    }
    txt.classList.toggle('correct', st.ans && placedIdx !== null && placedIdx === st.cor[slot]);
    txt.classList.toggle('wrong', st.ans && placedIdx !== null && placedIdx !== st.cor[slot]);
  });
}
function selectFillItem(i) {
  const st = Q[cur];
  if (st.ans) return;
  st.sel = (st.sel === i) ? null : i;
  renderQuestion();
}
function slotClicked(slot) {
  const st = Q[cur], data = QUESTIONS[cur];
  if (!isFill(data) || st.ans) return;
  if (st.sel === null) {
    if (st.slotPlaced[slot] !== null) { st.slotPlaced[slot] = null; renderQuestion(); }
    return;
  }
  st.slotPlaced[slot] = st.sel;
  st.sel = null;
  renderQuestion();
}
window.slotClicked = slotClicked;

// ── kind:'switches' — a bank of individual toggle switches (one per bit,
// e.g. a 4-bit BCD input), each starting OFF and flipping 0<->1 on click —
// no "blank" third state like 'bits'/'truth' cells, since a physical
// switch is never genuinely unset. `data.switchLabels()` gives each
// switch's label (e.g. ['A3','A2','A1','A0']); `data.options()` gives the
// single correct bit array (MSB-first, matching switchLabels' own order —
// there's only ever one bank, not per-row values like 'bits'). `st.switches`
// is the live 0/1 array. Correctness is purely per-bit (st.switches vs
// st.cor) — the engine itself has no idea these bits mean "BCD" or decode
// to anything; whatever derived output a question wants to show (e.g. a
// 7-segment glyph) is entirely page-local, built from Q[cur].switches via
// RENDER_EXTRA (see e.g. digital_bcd_decoder_practice.html), same as any
// other per-file visualisation this engine doesn't know about.
function renderSwitches() {
  const st = Q[cur], data = QUESTIONS[cur];
  const labels = data.switchLabels();
  const c = document.getElementById('qSwitches'); c.innerHTML = '';
  labels.forEach((label, i) => {
    const btn = document.createElement('button');
    btn.className = 'switch-btn';
    const val = st.switches[i];
    btn.innerHTML = `<span class="switch-label">${label}</span><span class="switch-value">${val}</span>`;
    if (st.ans) {
      btn.disabled = true;
      btn.classList.add(val === st.cor[i] ? 'correct' : 'wrong');
    } else {
      btn.classList.toggle('on', val === 1);
      btn.addEventListener('click', () => toggleSwitch(i));
    }
    c.appendChild(btn);
  });
}
function toggleSwitch(i) {
  const st = Q[cur], data = QUESTIONS[cur];
  if (!isSwitches(data) || st.ans) return;
  st.switches[i] = st.switches[i] ? 0 : 1;
  renderQuestion();
}

// ── answer key appended to every worked solution of a sort/pick question ──
// 'match': one bullet list per column with the statements that belong there
// (plus a list of any decoys that belong nowhere). 'multi': the correct
// selections and the ones that are not. Everything is derived from the same
// options() data the question already has, so no page needs to write it.
// A question can opt out with `noAnswerKey: true`.
function answerKeyHtml(data, st) {
  if (data.noAnswerKey || !st.opts) return '';
  const vb = data.shapeViewBox || SHAPE_VIEWBOX;
  // status: 'correct' (the student got this one right), 'wrong', 'missed' (left
  // unplaced / not picked though it applies) or '' (neutral — nothing to judge)
  const item = (o, i, status) => {
    const cls = status ? ` class="ak-${status}"` : '';
    if (o.shapeId) return `<li${cls}><svg viewBox="${vb}" style="width:64px;height:auto;vertical-align:middle"><use href="#${o.shapeId}"/></svg>${data.leftPanel === 'shapeGrid' ? ` <span class="answer-key-num">${i + 1}</span>` : ''}</li>`;
    return `<li${cls}>${o.label}</li>`;
  };
  const list = (title, entries) => entries.length
    ? `<div class="answer-key-group"><div class="answer-key-title">${title}</div><ul class="answer-key">${entries.join('')}</ul></div>` : '';
  const colTitle = c => typeof c === 'string' ? c : `<svg viewBox="${vb}" style="width:72px;height:auto;vertical-align:middle"><use href="#${c.shapeId}"/></svg>`;
  let groups = '';
  let heading = '';
  if (isMatch(data) && data.order && data.numbered) {
    // numbered-order question: show one valid order in the same grid as the pool, number beside each step
    const given = data.prefilled || [];
    const cells = given.map((label, n) => `<div class="match-chip order-chip"><span class="order-num set">${n + 1}</span><span>${label}</span></div>`).join('') +
      st.opts.slice().sort((x, y) => x.col - y.col)
      .map((o, n) => `<div class="match-chip order-chip"><span class="order-num set">${n + 1 + given.length}</span><span>${o.label}</span></div>`).join('');
    return `<div class="working-step answer-key-heading">One valid order:</div>` +
      `<div class="order-key" style="display:grid;grid-template-columns:repeat(${data.orderCols || 3},1fr);gap:.5rem;margin-top:.4rem">${cells}</div>`;
  }
  if (isMatch(data)) {
    heading = data.order ? 'One valid order' : 'Where each one belongs';
    const cols = data.columns();
    cols.forEach((c, ci) => {
      const here = st.opts.map((o, i) => ({ o, i })).filter(({ o }) => data.reusablePool ? (o.cols || []).includes(ci) : o.col === ci);
      const status = i => {
        if (data.reusablePool) {
          if (st.assign[ci] === i) return 'correct';
          return isColumnCorrectReusable(st, ci) ? '' : (st.assign[ci] === null ? 'missed' : 'wrong');
        }
        if (data.matchByLabel) {
          const placedHere = st.opts.filter((_, k) => st.place[k] === ci).length;
          return matchColumnCorrect(st, ci) ? 'correct' : (placedHere === 0 ? 'missed' : 'wrong');
        }
        const placed = st.place[i];
        if (data.order) return placed === null ? 'missed' : (orderChipOk(st, i) ? 'correct' : 'wrong');
        return placed === null ? 'missed' : (placed === ci ? 'correct' : 'wrong');
      };
      groups += list(colTitle(c), here.map(({ o, i }) => item(o, i, status(i))));
    });
    if (!data.reusablePool) {
      const none = st.opts.map((o, i) => ({ o, i })).filter(({ o }) => o.col === null || o.col === undefined);
      groups += list('Not in any column', none.map(({ o, i }) => item(o, i, st.place[i] === null ? 'correct' : 'wrong')));
    }
  } else if (isMulti(data)) {
    heading = 'The selectable answers';
    const picked = i => st.sel.includes(i);
    const yes = st.opts.map((o, i) => ({ o, i })).filter(({ o }) => o.type === 'correct');
    const no = st.opts.map((o, i) => ({ o, i })).filter(({ o }) => o.type !== 'correct');
    groups += list('Correct', yes.map(({ o, i }) => item(o, i, picked(i) ? 'correct' : 'missed')));
    groups += list('Not correct', no.map(({ o, i }) => item(o, i, picked(i) ? 'wrong' : '')));
  }
  return groups ? `<div class="working-step answer-key-heading">${heading}:</div>${groups}` : '';
}
function workingHtml(data, st) { return data.working(st) + answerKeyHtml(data, st); }

function renderQuestion() {
  const data = QUESTIONS[cur], st = Q[cur];
  const multi = isMulti(data);
  // every question starts with its diagram unzoomed (inplace-zoom.js)
  document.querySelectorAll('.circuit-panel svg').forEach(s => { if (s._ipz) s._ipz.reset(); });

  document.getElementById('qNum').textContent = 'Q' + (cur + 1);
  document.getElementById('qText').innerHTML = data.text(st);
  document.getElementById('qHint').innerHTML = data.hint(st);

  const qMatchEl = document.getElementById('qMatch');
  if (qMatchEl) qMatchEl.style.display = isMatch(data) ? 'flex' : 'none';
  const qBitsEl = document.getElementById('qBits');
  if (qBitsEl) qBitsEl.style.display = isBits(data) ? 'block' : 'none';
  const qTruthEl = document.getElementById('qTruth');
  if (qTruthEl) qTruthEl.style.display = isTruth(data) ? 'block' : 'none';
  const qSwitchesEl = document.getElementById('qSwitches');
  if (qSwitchesEl) qSwitchesEl.style.display = isSwitches(data) ? 'flex' : 'none';
  const qOptionsEl = document.getElementById('qOptions');
  if (qOptionsEl) qOptionsEl.style.display = (isMatch(data) || isBits(data) || isTruth(data) || isFill(data) || isSwitches(data) || data.leftPanel === 'shapeGrid') ? 'none' : '';
  const qOptionsBoxEl = document.getElementById('qOptionsBox');
  if (qOptionsBoxEl) qOptionsBoxEl.style.display = (isFill(data) || isTruth(data)) ? 'none' : '';

  if (isMatch(data)) {
    if (data.reusablePool) renderMatchReusable(); else renderMatch();
  } else if (isBits(data)) {
    renderBits();
  } else if (isTruth(data)) {
    renderTruth();
  } else if (isFill(data)) {
    renderFill();
  } else if (isSwitches(data)) {
    renderSwitches();
  } else if (data.leftPanel === 'shapeGrid') {
    renderShapeGrid();
  } else {
    renderOptions();
  }

  const selList = document.getElementById('qSelectedList');
  if (selList) {
    if (multi) {
      selList.style.display = '';
      const asLabel = i => data.leftPanel === 'shapeGrid' ? (i + 1) : LETTERS[i];
      selList.textContent = st.sel.length
        ? `Selected: ${[...st.sel].sort((a, b) => a - b).map(asLabel).join(', ')}`
        : (data.leftPanel === 'shapeGrid' ? 'Click the shapes above to select your answer.' : 'Click every option that applies.');
    } else {
      selList.style.display = 'none';
    }
  }

  const banner = document.getElementById('qBanner');
  if (st.ans) {
    const ok = isAnswerCorrect(data, st);
    banner.className = 'result-banner ' + (ok ? 'correct' : 'wrong');
    document.getElementById('qIcon').textContent = ok ? '✓' : '✗';
    const blank = !ok && isUnanswered(data, st);
    // For the table/placement kinds correctExplain() is a score ("0 of 16 bits
    // correct"), which reads oddly after "Not answered" — point at the solution.
    const scoreKind = isBits(data) || isTruth(data) || isFill(data) || isMatch(data);
    document.getElementById('qBannerText').innerHTML = ok ? `Correct! ${data.correctExplain(st)}`
      : blank ? (scoreKind ? '<b>Not answered.</b> The correct answers are shown in the worked solution below.' : `<b>Not answered.</b> The correct answer is ${data.correctExplain(st)}`)
      : `The correct answer is ${data.correctExplain(st)}`;
  } else {
    banner.className = 'result-banner';
  }

  const working = document.getElementById('qWorking');
  working.className = 'working-box' + (st.ans ? ' visible' : '');
  document.getElementById('qWorkingContent').innerHTML = st.ans ? workingHtml(data, st) : '';

  document.getElementById('qBack').style.display = cur > 0 ? 'inline-block' : 'none';
  const check = document.getElementById('qCheck');
  check.style.display = st.ans ? 'none' : 'inline-block';
  // Check is always clickable once a question is on screen. Pressing it
  // with nothing (or only part) entered grades what is there: a blank
  // question reads "Not answered" and counts wrong, and unfilled parts of a
  // match/fill/bits/truth question show as unassigned beside the correct
  // and wrong ones. The worked solution is shown either way.
  check.disabled = st.ans;
  const isLast = cur === QUESTIONS.length - 1;
  document.getElementById('qNext').style.display = (st.ans && !isLast) ? 'inline-block' : 'none';
  document.getElementById('qSummary').style.display = (st.ans && isLast) ? 'inline-block' : 'none';

  // Optional Example 1/2/3/Randomise mode-switcher (.mode-toggle — see
  // coupling_circuit_analysis.html/bjt_npn_voltage_divider.html for the
  // pattern) only makes sense before the student has committed to any
  // answer: switching values mid-quiz has no way to carry existing
  // progress forward, it just silently resets everything via setMode()'s
  // own resetQuiz() call. So it shows only while the whole attempt is
  // still blank, and hides the moment ANYTHING is answered — including
  // questions other than the current one, since a page could jump/deep-
  // link to a later question. Backing all the way to a truly fresh Q1
  // (backQuestion() clears cur..end) naturally re-shows it, same as a
  // Restart would. A no-op on every other page — querySelector just
  // returns null if there's no .mode-toggle in the markup.
  const modeToggle = document.querySelector('.mode-toggle');
  if (modeToggle) modeToggle.style.display = Q.every(q => !q.ans) ? '' : 'none';

  // Print Worksheet button (.print-worksheet-btn — see
  // coupling_circuit_analysis.html's own buildPrintWorksheet() comment)
  // gets the exact same "before quiz started" rule as .mode-toggle above,
  // and for the same underlying reason: it's meant for printing a BLANK
  // worksheet before attempting it, not a snapshot of progress mid-quiz.
  const printBtn = document.querySelector('.print-worksheet-btn');
  if (printBtn) printBtn.style.display = Q.every(q => !q.ans) ? '' : 'none';

  // Default to 'circuit' only when the question actually carries a
  // circuitId — most files always set leftPanel explicitly whenever a
  // circuit shows (so this never mattered before), but some files (e.g.
  // digital_knowledge_boolean_algebra.html) mix circuit and non-circuit
  // questions and only set circuitId, never leftPanel, on the ones that
  // need it — defaulting bare to 'circuit' would show an empty circuit
  // panel on every OTHER question in that file.
  const panelMode = data.leftPanel || (data.circuitId ? 'circuit' : 'none');
  swapLeftPanel(panelMode);
  if (panelMode === 'circuit') showCircuitRef(data.circuitId, data.circuitLabel, data.circuitViewBox, data.circuitLoad, data.circuitAmmeter);
  // Once the answer is displayed the worked solution carries the same
  // information (answerKeyHtml), so the pick/place widgets are hidden to stop
  // the page repeating itself. A shape grid stays: it is the figure itself.
  // `keepPicker: true` on a question keeps them; `noAnswerKey: true` has no
  // key to replace them, so they stay too.
  const hidePicker = st.ans && !data.noAnswerKey && !data.keepPicker &&
    (isMatch(data) || (isMulti(data) && data.leftPanel !== 'shapeGrid'));
  if (hidePicker) {
    if (qMatchEl) qMatchEl.style.display = 'none';
    if (qOptionsEl) qOptionsEl.style.display = 'none';
    const sl = document.getElementById('qSelectedList');
    if (sl) sl.style.display = 'none';
  }
  if (RENDER_EXTRA) RENDER_EXTRA();
  updateProgress();
}

function checkAnswer() {
  const st = Q[cur], data = QUESTIONS[cur];
  if (st.ans) return;
  st.ans = true;
  renderQuestion();
  document.getElementById('qBanner').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function scrollToQuestionTop() {
  document.getElementById('qPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function nextQuestion() { if (cur < QUESTIONS.length - 1) { cur++; renderQuestion(); scrollToQuestionTop(); } }

// Going back re-opens the previous question for a fresh answer — so it and
// every question after it (all now "ahead" of where the student is) are
// cleared back to unanswered, rather than staying locked from before.
function backQuestion() {
  if (cur <= 0) return;
  cur--;
  for (let i = cur; i < QUESTIONS.length; i++) {
    const data = QUESTIONS[i];
    Q[i].ans = false;
    if (isMatch(data)) {
      if (data.reusablePool) Q[i].assign = Q[i].assign.map(() => null);
      else Q[i].place = Q[i].opts.map(() => null);
      Q[i].sel = null;
    }
    else if (isBits(data)) { Q[i].clicks = Q[i].opts.map(() => [0, 0, 0, 0]); }
    else if (isTruth(data)) { Q[i].clicks = Q[i].opts.map(() => 0); }
    else if (isFill(data)) { Q[i].slotPlaced = Q[i].cor.map(() => null); Q[i].sel = null; }
    else Q[i].sel = isMulti(data) ? [] : null;
  }
  renderQuestion();
  scrollToQuestionTop();
}

// mode: 'circuit' (default, a static .circuit-panel) | 'viz' (a page-defined
// #q5VizPanel-style widget) | 'shapeGrid' | 'none' (collapses the whole
// layout to a single centred column via .quiz-wrap.single-col). Every
// target is null-checked — a page only needs to carry the containers for
// the modes it actually uses.
function swapLeftPanel(mode) {
  const circuitPanel = document.querySelector('.circuit-panel');
  if (circuitPanel) circuitPanel.style.display = mode === 'circuit' ? '' : 'none';
  const vizPanel = document.getElementById('q5VizPanel');
  if (vizPanel) vizPanel.style.display = mode === 'viz' ? 'block' : 'none';
  const shapeGridPanel = document.getElementById('qShapeGridPanel');
  if (shapeGridPanel) shapeGridPanel.style.display = mode === 'shapeGrid' ? 'block' : 'none';
  const circuitCol = document.querySelector('.circuit-col');
  if (circuitCol) circuitCol.style.display = mode === 'none' ? 'none' : '';
  const quizWrap = document.getElementById('quizWrap');
  if (quizWrap) quizWrap.classList.toggle('single-col', mode === 'none');
}

// Circuit-reference config for pages whose reference SVG swaps to a
// different viewBox per question (rather than a single always-the-same
// static one) and/or reveals extra per-question badges (ammeter/load-
// terminal toggles) alongside the circuit swap — override before calling
// resetQuiz() if your page needs them.
let CIRCUIT_SVG_ID = 'circuitSvg';    // the reference <svg>'s own id — bjt_knowledge_basics.html's default; the ac_parameters family uses 'circuitRefSvg' instead
let DEFAULT_CIRCUIT_VIEWBOX = null;   // fallback viewBox when a question doesn't specify its own
let CIRCUIT_REF_EXTRA = null;         // optional (id, loadTerminal, ammeter) => void, called after the base circuit/viewBox swap — for pages with their own ammeter/load-terminal badges (each file's own dispatch is genuinely different, so this stays a per-page hook rather than a generic config shape)
let SUMMARY_CIRCUIT_REF = null;       // optional { id, label, viewBox } — if set, showSummary() shows this specific circuit instead of hiding the panel via swapLeftPanel('none')
let RENDER_EXTRA = null;              // optional () => void, called at the end of every renderQuestion() — for per-file "runs on every render" logic quiz-engine.js can't know about, e.g. progressive-reveal value badges (re′/Zb/Zin/Zout) that persist once their own question is answered, independent of which question is currently on screen
let RESET_EXTRA = null;               // optional () => void, called at the very START of every resetQuiz() (including on "Restart" clicks, not just the first load) — e.g. digital_gate_identification.html's own `shuffle(QUESTIONS)`, which shuffles the QUESTIONS array's ORDER itself (each of the 7 gates appears in a fixed slot, one per gate) rather than each question's own options, so every playthrough covers all 7 exactly once in a random order. When RESET_EXTRA reorders QUESTIONS like this, resetQuiz() itself automatically SKIPS calling it whenever the URL already has a ?q=N param (see resetQuiz()'s own comment) — no per-page opt-in needed, it's a plain "is ?q= present" check done once in the shared engine — so ?q=N stays a reliable, repeatable deep-link to "the Nth question as written" for debugging/sharing, while a plain load/Restart still shuffles normally
let SUMMARY_EXTRA = null;            // optional () => void, called at the end of showSummary() — e.g. interactive-circuit.js uses it to set the inline circuit's label/viewBox for the summary page

// For leftPanel:'circuit' questions that reference a DIFFERENT circuit per
// question (rather than always the same static one) — swaps which <use>
// target the reference SVG points at, and its viewBox if the page uses
// CIRCUIT_SVG_ID/DEFAULT_CIRCUIT_VIEWBOX. Defensive: pages with only one
// static circuit (no per-question circuitId) simply never have anything
// call this.
function showCircuitRef(id, label, viewBox, loadTerminal, ammeter) {
  const use = document.getElementById('circuitRefUse');
  if (!use) return;
  use.setAttribute('href', '#' + id);
  const labelEl = document.getElementById('circuitRefLabel');
  if (labelEl) labelEl.textContent = label || 'Reference Circuit';
  const svgEl = document.getElementById(CIRCUIT_SVG_ID);
  if (svgEl) svgEl.setAttribute('viewBox', viewBox || DEFAULT_CIRCUIT_VIEWBOX || svgEl.getAttribute('viewBox'));
  if (CIRCUIT_REF_EXTRA) CIRCUIT_REF_EXTRA(id, loadTerminal, ammeter);
  if (xyOn) buildXYRuler();
}

function goToQuestion(n) { // 1-based, for URL/jump compatibility
  cur = Math.max(0, Math.min(QUESTIONS.length - 1, n - 1));
  document.getElementById('summaryPanel').style.display = 'none';
  document.getElementById('qPanel').style.display = 'flex';
  renderQuestion();
  scrollToQuestionTop();
}

function resetQuiz() {
  // A URL that already carries ?q=N is a deliberate deep-link — debugging
  // one specific question, or a link someone shared pointing at it — so
  // RESET_EXTRA (almost always `() => shuffle(QUESTIONS)`, reordering the
  // whole array) is skipped in that case, leaving QUESTIONS in its own
  // original fixed order: ?q=N then reliably means "the Nth question as
  // written," the same thing every load, rather than whatever a random
  // shuffle happened to put in that position. A plain load/Restart with no
  // ?q= in the URL still shuffles normally. Every other RESET_EXTRA use
  // (a per-question reset, a mode-specific setup) is unaffected — this
  // only changes behaviour for pages whose RESET_EXTRA reorders QUESTIONS.
  const fixedOrderRequested = new URLSearchParams(location.search).has('q');
  if (RESET_EXTRA && !fixedOrderRequested) RESET_EXTRA();
  Q = QUESTIONS.map(data => {
    if (isTruth(data)) {
      // 'truth' questions may offer an input-count toggle (see
      // data.inputCounts) — if so, options() takes the current count as an
      // argument instead of being called plain, since the rows themselves
      // depend on it. Checked BEFORE the generic `data.options()` call
      // below, since calling it plain here would pass undefined as `n`.
      const n = data.inputCounts ? data.defaultInputCount() : undefined;
      const opts = data.inputCounts ? data.options(n) : data.options();
      const cor = opts.map(row => row.z);
      return { ans: false, cor, opts, clicks: opts.map(() => 0), n };
    }
    const opts = data.options();
    if (isBits(data)) {
      const cor = opts.map(row => [3, 2, 1, 0].map(shift => (row.value >> shift) & 1));
      return { ans: false, cor, opts, clicks: opts.map(() => [0, 0, 0, 0]) };
    }
    if (isSwitches(data)) {
      const cor = opts; // data.options() returns the correct bit array directly for this kind — no per-row shape needed, there's only ever one switch bank
      return { ans: false, cor, switches: cor.map(() => 0) }; // every switch starts OFF — the student sets them, they aren't pre-filled like a 'bits'/'truth' blank cell
    }
    if (isFill(data)) {
      // `col` is normally a single slot index, but may also be an array of
      // slot indices — for a pool item that's the correct fill for several
      // slots at once (e.g. one reusable "N" chip correct in 3 different
      // layers), rather than needing a separate near-duplicate option per
      // slot just to give each one its own scalar `col`.
      const cor = data.slotIds.map((_, slotIdx) => opts.findIndex(o => Array.isArray(o.col) ? o.col.includes(slotIdx) : o.col === slotIdx));
      return { sel: null, ans: false, cor, opts, slotPlaced: cor.map(() => null) };
    }
    if (isMatch(data)) {
      if (data.reusablePool) {
        const cols = data.columns();
        return { sel: null, ans: false, opts, assign: cols.map(() => null) };
      }
      const cor = opts.map(o => o.col);
      const corLabel = [];
      opts.forEach(o => { corLabel[o.col] = o.label; });
      return { sel: null, ans: false, cor, corLabel, opts, place: opts.map(() => null) };
    }
    if (isMulti(data)) {
      const cor = opts.map((o, i) => o.type === 'correct' ? i : -1).filter(i => i >= 0);
      return { sel: [], ans: false, cor, opts };
    }
    return { sel: null, ans: false, cor: opts.findIndex(o => o.type === 'correct'), opts };
  });
  cur = 0;
  document.getElementById('summaryPanel').style.display = 'none';
  document.getElementById('qPanel').style.display = 'flex';
  renderQuestion();
}

function showSummary() {
  document.getElementById('qPanel').style.display = 'none';
  document.getElementById('summaryPanel').style.display = 'block';
  if (SUMMARY_CIRCUIT_REF) { swapLeftPanel('circuit'); showCircuitRef(SUMMARY_CIRCUIT_REF.id, SUMMARY_CIRCUIT_REF.label, SUMMARY_CIRCUIT_REF.viewBox); }
  else swapLeftPanel('none');
  const items = QUESTIONS.map((data, i) => {
    const st = Q[i];
    const ans = selectedLabel(data, st);
    const ok = isAnswerCorrect(data, st);
    const colour = ok ? 'var(--colour-ui-correct)' : '#ff3366';
    const mark = ok ? '✓' : '✗';
    return `<div class="summary-item">
      <div class="summary-item-head"><span class="summary-qnum">Q${i + 1}</span><span class="summary-question">${data.text(st)}</span></div>
      <div class="summary-answer" style="color:${colour}">You answered: ${ans} &nbsp; ${mark}</div>
      <div class="working-box visible">${st.ans ? workingHtml(data, st) : ''}</div>
    </div>`;
  }).join('');
  document.getElementById('summaryContent').innerHTML = items;
  QUESTIONS.forEach((_, i) => { const d = document.getElementById('dot-' + i); if (d) d.className = 'progress-dot done'; });
  document.getElementById('progressLabel').textContent = 'Complete';
  if (SUMMARY_EXTRA) SUMMARY_EXTRA();
}

// ── zoom modal — fully defensive; pages without a #diagramModal simply
// never have anything call these (no onclick="openModal()" exists there).
function openModal() {
  // Diagrams now zoom in place (inplace-zoom.js, attached below), so the
  // pop-up is no longer opened. Kept so pages' onclick="openModal()" is harmless.
  if (IPZ_ACTIVE) return;
  const src = document.getElementById(CIRCUIT_SVG_ID), dst = document.getElementById('modalSvg');
  if (!src || !dst) return;
  dst.innerHTML = src.innerHTML; dst.setAttribute('viewBox', src.getAttribute('viewBox'));
  // Pages whose reference circuit swaps per question (CIRCUIT_SVG_ID ===
  // 'circuitRefSvg') also sync the modal's own title from circuitRefLabel;
  // pages with a single static circuit (and their own #modalVoltLabel-style
  // title, updated elsewhere) simply don't have a #modalTitle to find.
  const modalTitle = document.getElementById('modalTitle'), refLabel = document.getElementById('circuitRefLabel');
  if (modalTitle && refLabel) modalTitle.textContent = refLabel.textContent;
  document.getElementById('diagramModal').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeModal() {
  const modal = document.getElementById('diagramModal');
  if (!modal) return;
  modal.classList.remove('open');
  const dst = document.getElementById('modalSvg');
  if (dst) dst.innerHTML = '';
  document.body.style.overflow = '';
}
function handleModalClick(e) { if (e.target.closest('.modal-close')) return; closeModal(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

// ── in-place zoom — replaces the pop-up on every circuit panel that used to
// open it (onclick="openModal()"). Loads assets/inplace-zoom.js from beside
// this file, then attaches after the page's own inline script has set
// CIRCUIT_SVG_ID. Tap zooms 2× there, tap again zooms out, +/−/⟲ buttons,
// drag to pan, wheel/pinch to zoom while zoomed.
let IPZ_ACTIVE = false;
(function () {
  const me = document.currentScript && document.currentScript.src;
  function attachAll() {
    document.querySelectorAll('.circuit-panel[onclick*="openModal"]').forEach(panel => {
      const byId = document.getElementById(CIRCUIT_SVG_ID);
      const svg = (byId && panel.contains(byId)) ? byId
        : [...panel.querySelectorAll('svg[viewBox]')].find(el => !el.closest('.zoom-hint'));
      if (!svg) return;
      InPlaceZoom.attach(svg, { tapToZoom: true });
      panel.removeAttribute('title');
      panel.style.cursor = 'default';
      IPZ_ACTIVE = true;
    });
  }
  function load() {
    if (!document.querySelector('.circuit-panel[onclick*="openModal"]')) return;
    if (window.InPlaceZoom) return attachAll();   // already on the page (inlined in college copies)
    if (!me) return;                             // inlined engine without it: keep the pop-up
    const sc = document.createElement('script');
    sc.src = me.replace(/quiz-engine\.js(\?.*)?$/, 'inplace-zoom.js');
    sc.onload = attachAll;
    document.head.appendChild(sc);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();

// ── print worksheet — fully defensive, opt-in like the zoom modal above:
// pages without a #printWorksheet element simply never call this (no
// "Print Worksheet" button exists there). #printWorksheet MUST be a
// DIRECT CHILD of <body> (a sibling of the page's header/.quiz-wrap, not
// nested inside either) — quiz-common.css's own @media print rule hides
// every OTHER direct child of <body> and shows only this one, so a page
// that nests it inside .quiz-wrap would have it hidden along with
// everything else in that container.
//
// Builds one flat, all-questions-at-once view from the SAME QUESTIONS[]
// data the interactive quiz already has: the circuit (if this page has
// one) as it CURRENTLY stands — whichever Example/Randomise values are
// active, since it just clones #circuitSvg's live innerHTML the same way
// openModal() does — then every question's text + (for the ordinary
// single/multi-select kind only — see below) a set of BLANK ruled lines,
// one per option the question actually has, for the student to work the
// answer out on paper — this is deliberately NOT a multiple-choice
// printout (the on-screen quiz already is one; the point of a printed
// worksheet is practising the calculation itself) — then a separate
// answer-key section with each question's correctExplain()+working(),
// styled to start on a fresh printed page (.print-answers has
// page-break-before:always).
//
// Only single/multi-select questions get blank lines — match/bits/truth/
// fill/switches/shapeGrid kinds don't have a natural "blank lines" shape
// (a drag-and-match board, a bit-click grid, a wired switch bank...), so
// for those this only prints the question text in the worksheet section;
// the answer key section still covers every kind, since
// correctExplain()/working() are exactly the same functions the
// interactive "Correct!" state already calls.
//
// The answer key borrows fillCorrectSelection() (see its own comment) to
// put each question's REAL st into "correctly answered" shape before
// calling correctExplain()/working() — then restores st's original
// fields straight after, so a student's own in-progress interactive
// answers on screen are never disturbed by printing.
// Blank "answer area" for one question on the printed worksheet. Choice
// questions print their options with tick boxes; table/placement kinds print
// the empty grid or the term list, so the paper version can actually be
// attempted. A page whose options are long calculation lines can set
// PRINT_BLANK_LINES = true to get ruled lines instead (working-out space).
let PRINT_BLANK_LINES = false;
function printAnswerArea(data, st) {
  const mark = '<span class="print-box"></span>';
  // a question answered on the diagram itself (no visible options) prints its own blanks
  if (data.printAnswer) return data.printAnswer(st);
  if (isBits(data)) {
    const head = document.querySelector('#qBits thead');
    let h = '<table class="print-table">' + (head ? head.outerHTML : '<thead><tr><th>Value</th><th colspan="4">Bits</th></tr></thead>') + '<tbody>';
    st.opts.forEach(row => { h += `<tr><td>${row.value}</td>${'<td class="print-cell"></td>'.repeat(4)}</tr>`; });
    return h + '</tbody></table>';
  }
  if (isTruth(data)) {
    const labels = data.inputCounts ? data.inputLabels(st.n) : data.inputLabels();
    const trailing = data.trailingLabels ? data.trailingLabels() : [];
    let h = '<table class="print-table"><thead><tr>' + labels.map(l => `<th>${l}</th>`).join('') + `<th>${data.outputLabel()}</th>` + trailing.map(l => `<th>${l}</th>`).join('') + '</tr></thead><tbody>';
    st.opts.forEach(row => {
      h += '<tr>' + row.inputs.map(v => `<td>${v}</td>`).join('') + '<td class="print-cell"></td>' + (row.trailing || []).map(v => `<td>${v === null ? '' : v}</td>`).join('') + '</tr>';
    });
    return h + '</tbody></table>';
  }
  if (isMatch(data) && data.order) {
    // ordering question: 18+ slot columns would run off the page, so print the steps as a list,
    // each with an empty box to write its step number in
    const given = (data.prefilled || []).map((label, n) => `<span class="print-slot"><span class="print-box" style="min-width:1.8em;height:1.4em">${n + 1}</span> ${label}</span>`).join('');
    return `<div class="print-slots">${given}${st.opts.map(o => `<span class="print-slot"><span class="print-box" style="min-width:1.8em;height:1.4em"></span> ${o.label}</span>`).join('')}</div>`;
  }
  if (isMatch(data)) {
    const cols = data.columns();
    const chip = o => o.shapeId ? `<svg viewBox="${data.shapeViewBox || SHAPE_VIEWBOX}" class="print-shape"><use href="#${o.shapeId}"/></svg>` : o.label;
    const colHead = c => typeof c === 'string' ? c : `<svg viewBox="${data.shapeViewBox || SHAPE_VIEWBOX}" class="print-shape"><use href="#${c.shapeId}"/></svg>`;
    return `<div class="print-pool">${st.opts.map(o => `<span class="print-term">${chip(o)}</span>`).join('')}</div>` +
      `<table class="print-table print-match"><thead><tr>${cols.map(c => `<th>${colHead(c)}</th>`).join('')}</tr></thead><tbody><tr>${cols.map(() => '<td class="print-cell print-tall"></td>').join('')}</tr></tbody></table>`;
  }
  if (isFill(data)) {
    return `<div class="print-pool">${st.opts.map(o => `<span class="print-term">${o.poolHtml}</span>`).join('')}</div>` +
      `<div class="print-slots">${data.slotIds.map((_, s) => `<span class="print-slot">Slot ${s + 1}: <span class="print-blank-inline"></span></span>`).join('')}</div>`;
  }
  if (isSwitches(data)) {
    return `<div class="print-slots">${data.switchLabels().map(l => `<span class="print-slot">${l}: <span class="print-box"></span> 0 <span class="print-box"></span> 1</span>`).join('')}</div>`;
  }
  if (!st.opts) return '';
  if (PRINT_BLANK_LINES) return '<div class="print-options">' + st.opts.map(() => '<div class="print-blank-line"></div>').join('') + '</div>';
  const grid = data.leftPanel === 'shapeGrid';
  const label = (o, i) => o.shapeId
    ? `<svg viewBox="${data.shapeViewBox || SHAPE_VIEWBOX}" class="print-shape"><use href="#${o.shapeId}"/></svg>`
    : o.label;
  return '<div class="print-options print-choices">' + st.opts.map((o, i) =>
    `<div class="print-choice">${mark}<b>${grid ? i + 1 : LETTERS[i]}.</b> ${label(o, i)}</div>`).join('') + '</div>';
}

// Adds the "Print Worksheet" button and the #printWorksheet host to any page
// that doesn't already carry its own — called from initQuizNav() so every
// engine page gets printing without per-page markup. A page with its own
// .print-worksheet-btn / #printWorksheet / printWorksheetNow() keeps them.
function installPrintWorksheet() {
  if (typeof QUESTIONS === 'undefined' || document.querySelector('.print-worksheet-btn')) return;
  const check = document.getElementById('qCheck');
  if (!check || !check.parentNode) return;
  const btn = document.createElement('button');
  btn.className = 'btn print-worksheet-btn';
  btn.textContent = '🖨 Print Worksheet';
  // Images in the worksheet (printFigure) are data: URLs that decode asynchronously; Chromium's
  // print preview snapshots the page immediately, so wait for them before opening the dialog
  // (Firefox waits on its own, which is why this only showed up in Chromium).
  btn.addEventListener('click', () => {
    buildPrintWorksheet();
    const host = document.getElementById('printWorksheet');
    const imgs = host ? [...host.querySelectorAll('img')] : [];
    if (!imgs.length) { qeTriggerPrint(); return; }
    Promise.all(imgs.map(im => (im.decode ? im.decode() : Promise.resolve()).catch(() => {}))).then(qeTriggerPrint);
  });
  check.parentNode.appendChild(btn);
  if (!document.getElementById('printWorksheet')) {
    const host = document.createElement('div');
    host.id = 'printWorksheet';
    host.className = 'print-only';
    document.body.appendChild(host);
  }
}

// The question's readings table, as shown on screen between the question and its options.
function printReadings(data, st) {
  const rows = typeof data.readings === 'function' ? data.readings(st) : data.readings;
  if (!rows) return '';
  return `<table class="print-readings"><caption>${data.readingsTitle || 'Readings'}</caption>${rows.map(([k, v, n]) =>
    `<tr><td>${k}</td><td class="val">${v}</td>${n ? `<td>(${n})</td>` : ''}</tr>`).join('')}</table>`;
}

// Does this drawing hold [data-tag] values, either itself or in a drawing it <use>s?
function hasTags(el) {
  return !!el.querySelector('[data-tag]') || [...el.querySelectorAll('use')].some(u => {
    const t = document.getElementById((u.getAttribute('href') || '').slice(1));
    return !!t && hasTags(t);
  });
}

// The question's drawing. One with [data-tag] values is copied rather than <use>d: every <use> of it
// would show the tags of whichever question is on screen, so each copy gets its own question's tags
// (never tagsAfter, which are answers). A tagged drawing nested inside another is copied in as well.
function printCircuitContent(data) {
  const src = document.getElementById(data.circuitId);
  if (!src || !hasTags(src)) return `<use href="#${data.circuitId}"/>`;
  const copyOf = el => {
    const copy = el.cloneNode(true);
    copy.querySelectorAll('use').forEach(u => {
      const t = document.getElementById((u.getAttribute('href') || '').slice(1));
      if (!t || !hasTags(t)) return;
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      [...u.attributes].forEach(at => { if (!/^(xlink:)?href$|^(x|y|width|height)$/.test(at.name)) g.setAttribute(at.name, at.value); });
      const x = u.getAttribute('x') || 0, y = u.getAttribute('y') || 0;
      if (+x || +y) g.setAttribute('transform', `${u.getAttribute('transform') || ''} translate(${x},${y})`.trim());
      g.appendChild(copyOf(t));
      u.replaceWith(g);
    });
    return copy;
  };
  const copy = copyOf(src), tags = data.tags || {};
  copy.querySelectorAll('[data-tag]').forEach(el => {
    el.textContent = tags[el.dataset.tag] || '';
    el.style.fill = '';
    el.dataset.printTag = el.dataset.tag;   // renamed, or the page's showTags() would refill the copy from the on-screen question
    el.removeAttribute('data-tag');
  });
  [copy, ...copy.querySelectorAll('[id]')].forEach(el => el.removeAttribute('id'));
  return copy.outerHTML;
}

function buildPrintWorksheet() {
  const host = document.getElementById('printWorksheet');
  if (!host) return;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let html = '';

  const h1 = document.querySelector('header h1'), sub = document.querySelector('header p');
  if (h1) html += `<h1>${esc(h1.textContent)}</h1>`;
  if (sub) html += `<div class="print-subtitle">${esc(sub.textContent)}</div>`;

  // One shared reference circuit (printed once, above the questions) when the
  // page keeps a single static circuit; per-question circuits (circuitId
  // swapped by showCircuitRef) are printed under their own question instead.
  // The panel may be hidden while this runs (e.g. Q1 has no circuit), so the
  // check is on the questions' configuration, not on what is on screen now.
  const perQuestion = QUESTIONS.some(d => d.circuitId);
  const circuitSvg = document.getElementById(CIRCUIT_SVG_ID) || document.querySelector('.circuit-panel svg');
  const usesCircuit = QUESTIONS.some(d => d.leftPanel === 'circuit' || d.circuitId);
  if (circuitSvg && usesCircuit && !perQuestion) {
    const label = document.querySelector('.panel-label');
    html += `<div class="print-circuit">
      ${label ? `<div class="print-circuit-label">${esc(label.textContent)}</div>` : ''}
      <svg viewBox="${circuitSvg.dataset.baseViewBox || circuitSvg.getAttribute('viewBox')}" xmlns="http://www.w3.org/2000/svg">${circuitSvg.innerHTML}</svg>
    </div>`;
  }

  html += '<div class="print-questions">';
  QUESTIONS.forEach((data, i) => {
    const st = Q[i];
    html += `<div class="print-question"><span class="print-qnum">Q${i + 1}.</span> <span class="print-qtext">${data.text(st)}</span>`;
    if (data.circuitId && circuitSvg) {
      const vb = data.circuitViewBox || DEFAULT_CIRCUIT_VIEWBOX || circuitSvg.dataset.baseViewBox || circuitSvg.getAttribute('viewBox');
      html += `<div class="print-circuit"><svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">${printCircuitContent(data)}</svg></div>`;
    }
    html += printReadings(data, st);
    if (data.printFigure) html += `<div class="print-circuit">${data.printFigure(st)}</div>`;
    html += printAnswerArea(data, st);
    html += '</div>';
  });
  html += '</div>';

  html += '<div class="print-answers"><h2>Worked Solutions &amp; Answers</h2>';
  QUESTIONS.forEach((data, i) => {
    const st = Q[i];
    const snapshot = { sel: st.sel, clicks: st.clicks, slotPlaced: st.slotPlaced, switches: st.switches, assign: st.assign, place: st.place };
    fillCorrectSelection(i);
    html += `<div class="print-answer"><span class="print-qnum">Q${i + 1}.</span> <span class="print-correct">${data.correctExplain(st)}</span>${data.printAnswerFigure ? `<div class="print-circuit">${data.printAnswerFigure(st)}</div>` : ''}<div class="print-working">${workingHtml(data, st)}</div></div>`;
    Object.assign(st, snapshot);
  });
  html += '</div>';

  host.innerHTML = html;
}
window.buildPrintWorksheet = buildPrintWorksheet;

// Call this INSTEAD of a bare window.print() after buildPrintWorksheet() —
// same helper/same reasoning as waveform-builder.js's own qeTriggerPrint()
// sibling (kept duplicated rather than shared, since a page using
// quiz-engine.js never also loads waveform-builder.js or vice versa — see
// that file's own header comment): Android's Chromium-based mobile
// browsers (confirmed by testing across Chrome AND Arc Search) have no
// reliable window.print() support at all, unlike iOS Safari. Since
// there's no way to detect whether it actually did anything, this always
// shows a short toast alongside it as a fallback instruction.
function qeTriggerPrint() {
  window.print();
  const toast = document.createElement('div');
  toast.textContent = "Worksheet ready. If a Print dialog didn't just open, use your browser's own menu (Share → Print, or ⋮ → Print).";
  toast.style.cssText = 'position:fixed;left:50%;bottom:1.2rem;transform:translateX(-50%);max-width:90vw;background:#1e293b;color:#fff;padding:.7rem 1.1rem;border-radius:8px;font-size:.8rem;z-index:9999;box-shadow:0 4px 16px rgba(0,0,0,.3);';
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 6000);
}
window.qeTriggerPrint = qeTriggerPrint;

function goBack(e) { e.preventDefault(); history.back(); }

function jump(n, answered) {
  if (n < 1 || n > QUESTIONS.length) { console.warn('jump: no question', n); return; }
  // Default every question before the target to correctly-answered, so
  // progress dots and back-navigation see a consistent, completed history.
  for (let i = 0; i < n - 1; i++) { fillCorrectSelection(i); Q[i].ans = true; }
  goToQuestion(n);
  if (answered) { fillCorrectSelection(cur); checkAnswer(); }
}
window.jump = jump;

function jumpToSummary() {
  QUESTIONS.forEach((_, i) => {
    if (Q[i].ans) return;
    fillCorrectSelection(i);
    Q[i].ans = true;
  });
  showSummary();
}
window.jumpToSummary = jumpToSummary;

/* ─── DEV: xy ruler overlay — defensive; pages without #xyRuler/CIRCUIT_SVG_ID
   simply never call setXY(1) themselves (nothing wires it to a control).
   Rebuilt on every call (no build-once cache) rather than cached after the
   first build — pages whose reference circuit swaps viewBox per question
   (see showCircuitRef's own `if (xyOn) buildXYRuler()`) need a fresh ruler
   each time or it drifts out of alignment; a cache would only ever be a
   micro-optimisation for a rarely-used dev-only overlay, not worth the
   staleness risk. Offset-aware (vb.x/vb.y) so it works identically whether
   CIRCUIT_SVG_ID's viewBox starts at 0,0 or not. ── */
let xyOn = false;
function buildXYRuler() {
  const g = document.getElementById('xyRuler');
  const svgEl = document.getElementById(CIRCUIT_SVG_ID);
  if (!g || !svgEl) return;
  const vb = svgEl.viewBox.baseVal;
  const offX = vb.x, offY = vb.y, W = vb.width, H = vb.height;
  const hy = offY + H - 10, vx = offX + 10, col = '#ff00ff';
  let svg = `<line x1="${offX}" y1="${hy}" x2="${offX + W}" y2="${hy}" stroke="${col}" stroke-width="1" opacity="0.6"/>`;
  for (let x = 0; x <= W; x += 10) {
    const gx = offX + x, major = (Math.round(gx) % 50 === 0), len = major ? 10 : 5;
    svg += `<line x1="${gx}" y1="${hy - len}" x2="${gx}" y2="${hy}" stroke="${col}" stroke-width="1" opacity="0.6"/>`;
    if (major) svg += `<text x="${gx}" y="${hy - 13}" fill="${col}" font-size="8" text-anchor="middle">${Math.round(gx)}</text>`;
  }
  svg += `<line x1="${vx}" y1="${offY}" x2="${vx}" y2="${offY + H}" stroke="${col}" stroke-width="1" opacity="0.6"/>`;
  for (let y = 0; y <= H; y += 10) {
    const gy = offY + y, major = (Math.round(gy) % 50 === 0), len = major ? 10 : 5;
    svg += `<line x1="${vx}" y1="${gy}" x2="${vx + len}" y2="${gy}" stroke="${col}" stroke-width="1" opacity="0.6"/>`;
    if (major) svg += `<text x="${vx + 13}" y="${gy + 3}" fill="${col}" font-size="8" text-anchor="start">${Math.round(gy)}</text>`;
  }
  g.innerHTML = svg;
}
function setXY(on) {
  xyOn = on;
  const g = document.getElementById('xyRuler');
  if (!g) return;
  if (on) buildXYRuler();
  g.setAttribute('display', on ? 'inline' : 'none');
}
window.setXY = setXY;

// ── Bootstrap helpers — call explicitly from each page's own inline script,
// AFTER its own QUESTIONS[] (and any page-specific setup, e.g.
// bjt_knowledge_basics.html's setMode()) has run. Split into two calls
// (rather than one auto-running initQuiz()) because some pages need their
// own setup to happen BETWEEN "build the progress dots" and "do the first
// render" — see this file's own header comment for the exact call shape
// each page needs. ──
function initQuizNav() {
  buildProgressDots();
  installPrintWorksheet();
  // Only show the back link if there's actually somewhere to go back to —
  // history.length is 1 when this page was opened directly (new tab,
  // bookmark, double-click) rather than reached by clicking a link from a
  // menu page.
  if (history.length > 1) {
    const menuLink = document.getElementById('menuLink');
    if (menuLink) menuLink.style.display = '';
  }
}
function initQuizFromURL() {
  const p = new URLSearchParams(location.search);
  if (p.has('q')) { if (p.get('q') === 's') jumpToSummary(); else jump(+p.get('q'), p.has('ans')); }
  if (p.has('xy')) setXY(+p.get('xy') === 1);
}
