    // ════════════════════════════════════════════════════════════════════
    // CORE (shared by every UEEEC0028 workshop page; tools/workshops/ueeec0028/core.js)
    // ════════════════════════════════════════════════════════════════════

    // ═══════════════════ MODEL HELPERS ═══════════════════
    const VRMS = 15, VPK = VRMS * 1.414, F = 50, PER = 1 / F, RW = 1.5, VT = 0.025852;
    const vs = t => VPK * Math.sin(2 * Math.PI * F * t);                  // the 15 V AC supply
    // current through the W04's two conducting diodes + winding resistance with w volts across them (a table)
    const IS_W = 14.11e-9, NVT_W = 1.984 * VT, WSTEP = 0.002, WN = 15000, IDT = new Float64Array(WN);
    for (let k = 0; k < WN; k++) {
      const w = k * WSTEP; let lo = 0, hi = w / RW + 1e-9;
      for (let it = 0; it < 50; it++) { const m = (lo + hi) / 2; (2 * NVT_W * Math.log1p(m / IS_W) + m * RW > w) ? hi = m : lo = m; }
      IDT[k] = (lo + hi) / 2;
    }
    const iDw = w => { if (w <= 0) return 0; const p = w / WSTEP, k = Math.floor(p); return k >= WN - 1 ? IDT[WN - 1] : IDT[k] + (IDT[k + 1] - IDT[k]) * (p - k); };
    // a zener: soft knee at VZ0, slope resistance RZ
    const zenerI = (VZ0, RZ, KZ = 0.05) => v => KZ * Math.log1p(Math.exp((v - VZ0) / KZ)) / RZ;
    // a silicon B-E junction (or diode) carrying i: Is 1.2 pA gives 0.57 V at 5 mA, 0.65 V at 100 mA
    const vbeOf = (i, Is = 1.2e-12) => i > 0 ? VT * Math.log1p(i / Is) : 0;
    // root of a DEcreasing function between lo and hi
    function bisect(f, lo, hi, n = 48) { for (let k = 0; k < n; k++) { const m = (lo + hi) / 2; f(m) > 0 ? lo = m : hi = m; } return (lo + hi) / 2; }

    // The unregulated P/S module: 15 V AC → W04 → C (capacitor-input filter). iinOf(v) = what the circuit after it draws
    // from C at v volts. C is stepped (10 µs backward Euler) for `cycles` cycles and the last cycle is kept (NS samples).
    function moduleCycle(C, iinOf, NS = 2000, cycles = 40, VS = 0.005) {
      const VN = Math.ceil(32 / VS), TI = new Float64Array(VN);
      for (let k = 0; k < VN; k++) TI[k] = iinOf(k * VS);
      const iin = v => { const p = Math.max(0, v) / VS, k = Math.floor(p); return k >= VN - 1 ? TI[VN - 1] : TI[k] + (TI[k + 1] - TI[k]) * (p - k); };
      const dt = 10e-6, steps = Math.round(PER / dt), sub = steps / NS;
      const vc = new Float64Array(NS), id = new Float64Array(NS);
      let x = VPK - 1.5;
      for (let cyc = 0; cyc < cycles; cyc++) {
        for (let k = 1; k <= steps; k++) {
          const u = Math.abs(vs(k * dt)), prev = x;
          let lo = 0, hi = Math.max(prev, u) + 0.01;
          for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; (C * (m - prev) / dt + iin(m) - iDw(u - m) > 0) ? hi = m : lo = m; }
          x = (lo + hi) / 2;
          if (cyc === cycles - 1 && k % sub === 0) { vc[k / sub - 1] = x; id[k / sub - 1] = iDw(u - x); }
        }
      }
      const st = { vc, id, vcDC: 0, vcMax: -1e9, vcMin: 1e9 };
      for (let k = 0; k < NS; k++) { st.vcDC += vc[k] / NS; st.vcMax = Math.max(st.vcMax, vc[k]); st.vcMin = Math.min(st.vcMin, vc[k]); }
      let sq = 0; for (let k = 0; k < NS; k++) sq += (vc[k] - st.vcDC) ** 2;
      st.vcRMS = Math.sqrt(sq / NS); st.vcRpp = st.vcMax - st.vcMin;
      return st;
    }
    // statistics of a sampled waveform
    function stats(a) {
      let s = 0, mx = -1e9, mn = 1e9; for (const v of a) { s += v; mx = Math.max(mx, v); mn = Math.min(mn, v); }
      const avg = s / a.length; let q = 0; for (const v of a) q += (v - avg) ** 2;
      return { avg, max: mx, min: mn, pp: mx - mn, rms: Math.sqrt(q / a.length) };
    }
    // a sampled waveform of length `per` seconds, looked up at time t (wraps)
    const atP = (arr, t, per) => {
      const p = ((t % per) + per) % per / per * arr.length, k = Math.floor(p), f = p - k;
      return arr[k % arr.length] * (1 - f) + arr[(k + 1) % arr.length] * f;
    };
    const at = (arr, t) => atP(arr, t, PER);
    const n2 = x => (Math.abs(x) < 0.005 ? 0 : x).toFixed(2);
    const n1 = x => (Math.abs(x) < 0.05 ? 0 : x).toFixed(1);
    const mA = i => (Math.abs(i) < 5e-5 ? 0 : i * 1000).toFixed(1);
    const ohms = r => !isFinite(r) ? 'no load' : r >= 1000 ? (r / 1000) + ' kΩ' : r + ' Ω';

    // ═══════════════════ DRAWING HELPERS ═══════════════════
    const SVGNS = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs, parent, text) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; if (parent) parent.appendChild(e); return e; };
    const RED = '#d32f2f', BLK = '#2a2a2a', MUTED = '#8a826f', NEG = '#1e63d6', YEL = '#e0c046', GRN = '#2e9e4f', ORG = '#ef6c00', BLU = '#1e88e5';
    const BAND = { 0: '#111', 1: '#7b4a2a', 2: '#d32f2f', 3: '#ef6c00', 4: '#f2c418', 5: '#2e9e4f', 6: '#1e63d6', 7: '#8e44ad', 8: '#8a8a8a', 9: '#f4f4f4', gold: '#c9a227', silver: '#c0c4c8' };
    const bands = s => s.split(' ').map(k => BAND[k]);                    // '5 6 1 gold' → colours

    // ═══════════════════ THE BREADBOARD ═══════════════════
    const P = 36, COLS = 22;
    const X = c => 170 + c * P;
    const ROW = { tp: 260, tn: 296, a: 356, b: 392, c: 428, d: 464, e: 500, f: 572, g: 608, h: 644, i: 680, j: 716, bp: 776, bn: 812 };
    const CY = 536;
    const pt = (c, r) => `${X(c)},${ROW[r]}`;
    const railHole = c => (c - 1) % 6 !== 5;                              // the power rails skip every sixth column
    const bb = document.getElementById('bbSvg');
    const live = { flow: {} };

    function lead(d, colour, parent, w = 5) {
      el('path', { d, stroke: 'rgba(255,255,255,.45)', 'stroke-width': w + 3, fill: 'none', 'stroke-linecap': 'round' }, parent);
      return el('path', { d, stroke: colour, 'stroke-width': w, fill: 'none', 'stroke-linecap': 'round' }, parent);
    }
    const tip = (x, y, parent) => el('circle', { cx: x, cy: y, r: 5, fill: '#555' }, parent);
    const jumper = (c1, r1, c2, r2, colour, g) => {
      if ((/^[tb][pn]$/.test(r1) && !railHole(c1)) || (/^[tb][pn]$/.test(r2) && !railHole(c2))) console.warn('jumper into a missing rail hole', c1, r1, c2, r2);
      lead(`M ${pt(c1, r1)} L ${pt(c2, r2)}`, colour, g, 6); tip(X(c1), ROW[r1], g); tip(X(c2), ROW[r2], g);
    };
    // a short jumper that hops over a row between two holes in the same row (drawn as a little arch)
    const hop = (c1, c2, r, colour, g) => { lead(`M ${pt(c1, r)} Q ${(X(c1) + X(c2)) / 2},${ROW[r] - 22} ${pt(c2, r)}`, colour, g, 5); tip(X(c1), ROW[r], g); tip(X(c2), ROW[r], g); };
    // a part's name and value in the gap between its body and the next row of holes (dy 25 = below, −15 = above)
    const partLabel = (g, x, row, s, dy = 25, anchor = 'middle') => el('text', { x, y: ROW[row] + dy, 'text-anchor': anchor, 'font-size': 11, 'font-weight': 'bold', fill: '#6d5f3c', stroke: '#f4f1ea', 'stroke-width': 3, 'paint-order': 'stroke' }, g, s);
    const boardText = (x, s, g = bb) => el('text', { x, y: CY + 6, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 'bold', fill: '#6d5f3c', stroke: '#e2ddd0', 'stroke-width': 6, 'paint-order': 'stroke' }, g, s);

    function drawBreadboard(g, topLabel = 'unregulated', botLabel = 'output') {
      el('rect', { x: 180, y: 220, width: 810, height: 630, rx: 14, fill: '#f4f1ea', stroke: '#c9c2b2', 'stroke-width': 2 }, g);
      el('rect', { x: 188, y: CY - 18, width: 794, height: 36, fill: '#e2ddd0' }, g);
      [['tp', RED, -20], ['tn', NEG, 20], ['bp', RED, -20], ['bn', NEG, 20]].forEach(([r, c, off]) =>
        el('line', { x1: 192, y1: ROW[r] + off, x2: X(COLS) + 4, y2: ROW[r] + off, stroke: c, 'stroke-width': 3, opacity: .8 }, g));
      [['tp', '+', RED], ['tn', '−', NEG], ['bp', '+', RED], ['bn', '−', NEG]].forEach(([r, s, c]) =>
        el('text', { x: X(COLS) + 18, y: ROW[r] + 7, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 'bold', fill: c }, g, s));
      el('text', { x: 196, y: ROW.tp - 26, 'font-size': 12, fill: MUTED }, g, topLabel);
      el('text', { x: 196, y: ROW.bn + 36, 'font-size': 12, fill: MUTED }, g, botLabel);
      [1, 5, 10, 15, 20].forEach(c => el('text', { x: X(c), y: ROW.a - 18, 'text-anchor': 'middle', 'font-size': 13, fill: MUTED }, g, c));
      'abcdefghij'.split('').forEach(r => el('text', { x: 196, y: ROW[r] + 5, 'text-anchor': 'middle', 'font-size': 13, fill: MUTED }, g, r));
      for (let c = 1; c <= COLS; c++) {
        'abcdefghij'.split('').forEach(r => el('rect', { x: X(c) - 6, y: ROW[r] - 6, width: 12, height: 12, rx: 2, fill: '#3b3b3b' }, g));
        if (railHole(c)) ['tp', 'tn', 'bp', 'bn'].forEach(r => el('rect', { x: X(c) - 6, y: ROW[r] - 6, width: 12, height: 12, rx: 2, fill: '#3b3b3b' }, g));
      }
    }
    // the 0 V rails joined round the right-hand end (col 22)
    const edgePath = () => `M ${pt(22, 'tn')} C ${X(22) + 26},${ROW.tn} ${X(22) + 26},${ROW.tn + 30} ${X(22) + 26},${ROW.tn + 60} L ${X(22) + 26},${ROW.bn - 60} C ${X(22) + 26},${ROW.bn - 30} ${X(22) + 26},${ROW.bn} ${pt(22, 'bn')}`;
    const edgePathUp = () => `M ${pt(22, 'bn')} C ${X(22) + 26},${ROW.bn} ${X(22) + 26},${ROW.bn - 30} ${X(22) + 26},${ROW.bn - 60} L ${X(22) + 26},${ROW.tn + 60} C ${X(22) + 26},${ROW.tn + 30} ${X(22) + 26},${ROW.tn} ${pt(22, 'tn')}`;
    function edgeLink(g) { lead(edgePath(), BLK, g, 6); tip(X(22), ROW.tn, g); tip(X(22), ROW.bn, g); }

    // ── components ──
    // an axial resistor along a row, with colour bands
    function resistor(g, c1, c2, row, bandCols, body = '#e3c99a') {
      const y = ROW[row], cx = (X(c1) + X(c2)) / 2, w = Math.min(92, Math.abs(X(c2) - X(c1)) - 24);
      el('path', { d: `M ${X(c1)},${y} L ${X(c2)},${y}`, stroke: '#9e9e9e', 'stroke-width': 3 }, g);
      el('rect', { x: cx - w / 2, y: y - 13, width: w, height: 26, rx: 11, fill: body, stroke: '#a8874f', 'stroke-width': 1.5 }, g);
      const step = Math.min(13, (w - 24) / bandCols.length);
      bandCols.forEach((c, k) => el('rect', { x: cx - w / 2 + 10 + k * step + (k === bandCols.length - 1 ? Math.min(10, w / 10) : 0), y: y - 13, width: Math.min(7, step - 3), height: 26, fill: c }, g));
      tip(X(c1), y, g); tip(X(c2), y, g);
    }
    // a 5 W cement (ceramic-cased wirewound) resistor: shaded cream body, darker sealed ends, tinned leads, printed rating
    let cementDefs = false;
    function cementResistor(g, c1, c2, row, line1, line2 = 'SQP · WIREWOUND') {
      if (!cementDefs) {
        const defs = el('defs', {}, bb);
        const grad = el('linearGradient', { id: 'cementBody', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
        [['0', '#fbf9f2'], ['.45', '#eeeadd'], ['1', '#cfc8b4']].forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, grad));
        const lgrad = el('linearGradient', { id: 'tinnedLead', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
        [['0', '#e6e8ea'], ['.5', '#a9adb2'], ['1', '#7d8187']].forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, lgrad));
        cementDefs = true;
      }
      const y = ROW[row], x1 = X(c1), x2 = X(c2), cx = (x1 + x2) / 2;
      const bw = Math.min(104, x2 - x1 - 16), bh = 34, bx = cx - bw / 2, by = y - bh / 2;
      el('rect', { x: x1, y: y - 2, width: x2 - x1, height: 4, rx: 2, fill: 'url(#tinnedLead)' }, g);
      el('rect', { x: bx + 3, y: by + 4, width: bw, height: bh, rx: 2, fill: 'rgba(0,0,0,.18)' }, g);
      el('rect', { x: bx, y: by, width: bw, height: bh, rx: 2, fill: 'url(#cementBody)', stroke: '#b3ab95', 'stroke-width': 1 }, g);
      [bx, bx + bw - 7].forEach(ex => el('rect', { x: ex, y: by + 1, width: 7, height: bh - 2, fill: '#c8c0aa', opacity: .8 }, g));
      el('line', { x1: bx + 8, y1: by + 2.5, x2: bx + bw - 8, y2: by + 2.5, stroke: '#ffffff', 'stroke-width': 1.5, opacity: .8 }, g);
      const print = { 'text-anchor': 'middle', 'font-family': 'Arial, Helvetica, sans-serif', fill: '#4a4a4a' };
      el('text', { x: cx, y: y - 2, 'font-size': 11, 'font-weight': 'bold', ...print }, g, line1);
      el('text', { x: cx, y: y + 11, 'font-size': 8, letterSpacing: '1', ...print }, g, line2);
      tip(x1, y, g); tip(x2, y, g);
    }
    // a glass zener / signal diode along a row; the black band marks the cathode (at cathodeCol)
    function glassDiode(g, c1, c2, row, cathodeCol, body = '#d98c3a', edge = '#8a5520', label) {
      const y = ROW[row], x1 = X(c1), x2 = X(c2), cx = (x1 + x2) / 2, bandLeft = cathodeCol === Math.min(c1, c2);
      el('path', { d: `M ${x1},${y} L ${x2},${y}`, stroke: '#9e9e9e', 'stroke-width': 3 }, g);
      el('rect', { x: cx - 30, y: y - 10, width: 60, height: 20, rx: 6, fill: body, stroke: edge, 'stroke-width': 1 }, g);
      el('rect', { x: bandLeft ? cx - 26 : cx + 19, y: y - 10, width: 7, height: 20, fill: '#111' }, g);
      if (label) el('text', { x: cx + (bandLeft ? 5 : -5), y: y + 4, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 'bold', fill: '#3a2410' }, g, label);
      tip(x1, y, g); tip(x2, y, g);
    }
    // a black plastic diode (1N4004 / 1N5819) with a grey cathode band
    function plasticDiode(g, c1, c2, row, cathodeCol, label) {
      const y = ROW[row], x1 = X(c1), x2 = X(c2), cx = (x1 + x2) / 2, bandLeft = cathodeCol === Math.min(c1, c2);
      el('path', { d: `M ${x1},${y} L ${x2},${y}`, stroke: '#9e9e9e', 'stroke-width': 3 }, g);
      el('rect', { x: cx - 30, y: y - 12, width: 60, height: 24, rx: 5, fill: '#1c1c1c', stroke: '#000', 'stroke-width': 1 }, g);
      el('rect', { x: bandLeft ? cx - 25 : cx + 17, y: y - 12, width: 8, height: 24, fill: '#c8ccd2' }, g);
      if (label) el('text', { x: cx + (bandLeft ? 5 : -5), y: y + 4, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 'bold', fill: '#d8d8d8' }, g, label);
      tip(x1, y, g); tip(x2, y, g);
    }
    // an electrolytic capacitor seen from above: + leg at colP, − leg at colN (same row), stripe on the − side
    function ecapTop(g, colP, colN, row, label, r = 22) {
      const cx = (X(colP) + X(colN)) / 2, cy = ROW[row], s = colN > colP ? 1 : -1;
      el('circle', { cx, cy, r, fill: '#24418f', stroke: '#0f234f', 'stroke-width': 2 }, g);
      el('path', { d: `M ${cx + s * r * .45},${cy - r * .89} A ${r} ${r} 0 0 ${s > 0 ? 1 : 0} ${cx + s * r * .45},${cy + r * .89} Z`, fill: '#cfd6e6' }, g);
      el('text', { x: cx + s * r * .64, y: cy + 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 'bold', fill: '#24418f' }, g, '−');
      el('text', { x: cx - s * r * .27, y: cy + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 'bold', fill: '#e8ecf6' }, g, label);
      tip(X(colP), cy, g); tip(X(colN), cy, g);
    }
    // a ceramic disc capacitor between two holes of a row
    function discCap(g, c1, c2, row, label) {
      const y = ROW[row], cx = (X(c1) + X(c2)) / 2;
      el('path', { d: `M ${X(c1)},${y} L ${cx - 6},${y - 22} M ${X(c2)},${y} L ${cx + 6},${y - 22}`, stroke: '#9e9e9e', 'stroke-width': 3, fill: 'none' }, g);
      el('ellipse', { cx, cy: y - 30, rx: 22, ry: 15, fill: '#e2a43a', stroke: '#9c6a14', 'stroke-width': 1.5 }, g);
      el('text', { x: cx, y: y - 26, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 'bold', fill: '#4a2c00' }, g, label);
      tip(X(c1), y, g); tip(X(c2), y, g);
    }
    // an axial inductor: dark ferrite drum with copper windings, along a row
    function inductor(g, c1, c2, row, label) {
      const y = ROW[row], x1 = X(c1), x2 = X(c2), cx = (x1 + x2) / 2, w = Math.min(110, x2 - x1 - 30);
      el('path', { d: `M ${x1},${y} L ${x2},${y}`, stroke: '#b87333', 'stroke-width': 3 }, g);
      el('rect', { x: cx - w / 2 - 6, y: y - 19, width: 8, height: 38, rx: 2, fill: '#2b2b2b' }, g);
      el('rect', { x: cx + w / 2 - 2, y: y - 19, width: 8, height: 38, rx: 2, fill: '#2b2b2b' }, g);
      el('rect', { x: cx - w / 2 + 2, y: y - 15, width: w - 4, height: 30, rx: 4, fill: '#b87333', stroke: '#7a4a1e', 'stroke-width': 1 }, g);
      for (let x = cx - w / 2 + 6; x < cx + w / 2 - 4; x += 5) el('line', { x1: x, y1: y - 15, x2: x + 2, y2: y + 15, stroke: '#8a5526', 'stroke-width': 1.2 }, g);
      el('text', { x: cx, y: y + 5, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: '#fff', stroke: '#5a3410', 'stroke-width': 3, 'paint-order': 'stroke' }, g, label);
      tip(x1, y, g); tip(x2, y, g);
    }
    // a TO-220 lying flat: legs in row `row` at the given columns, body (and metal tab) towards dir ('down' or 'up')
    function to220(g, cols, row, name, pins, dir = 'down') {     // compact (like the TO-92): smaller body and tab, shorter legs
      const s = dir === 'down' ? 1 : -1, y = ROW[row], BH = 42, TH = 24, bx = X(cols[0]) - 14, bw = X(cols[cols.length - 1]) - X(cols[0]) + 28;
      cols.forEach(c => { el('path', { d: `M ${X(c)},${y} L ${X(c)},${y + s * 14}`, stroke: '#b0b0b0', 'stroke-width': 4 }, g); tip(X(c), y, g); });
      const by = s > 0 ? y + 11 : y - 11 - BH;
      el('rect', { x: bx, y: by, width: bw, height: BH, rx: 3, fill: '#1c1c1c', stroke: '#000' }, g);
      const ty = s > 0 ? by + BH : by - TH;
      el('rect', { x: bx, y: ty, width: bw, height: TH, rx: 3, fill: '#b7bcc4', stroke: '#7d838c' }, g);
      el('circle', { cx: bx + bw / 2, cy: ty + TH / 2, r: 6, fill: '#e2ddd0', stroke: '#7d838c' }, g);
      el('text', { x: bx + bw / 2, y: by + (s > 0 ? 31 : 24), 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: '#e8e8e8' }, g, name);
      pins.forEach((p, k) => el('text', { x: X(cols[k]), y: by + (s > 0 ? 12 : BH - 4), 'text-anchor': 'middle', 'font-size': 10, fill: '#c8ccd2' }, g, p));
    }
    // a TO-92 (flat face towards the viewer) standing in row `row`, legs at three adjacent columns
    function to92(g, cols, row, name, pins) {
      // compact: legs 18 high, leaning in to a body about two-thirds of the leg span (E/B/C over the leg tops)
      const y = ROW[row], cx = X(cols[1]), lean = .55, L = 18, w = (X(cols[2]) - X(cols[0])) * lean + 18, top = x => cx + (x - cx) * lean;
      cols.forEach(c => { el('path', { d: `M ${X(c)},${y} L ${top(X(c))},${y - L}`, stroke: '#b0b0b0', 'stroke-width': 3 }, g); tip(X(c), y, g); });
      el('path', { d: `M ${cx - w / 2},${y - L + 2} L ${cx + w / 2},${y - L + 2} L ${cx + w / 2},${y - L - 16} A ${w / 2} ${w / 2 * .55} 0 0 0 ${cx - w / 2},${y - L - 16} Z`, fill: '#1c1c1c', stroke: '#000' }, g);
      el('text', { x: cx, y: y - L - 13, 'text-anchor': 'middle', 'font-size': 9, 'font-weight': 'bold', fill: '#e8e8e8' }, g, name);
      pins.forEach((p, k) => el('text', { x: top(X(cols[k])), y: y - L - 1, 'text-anchor': 'middle', 'font-size': 8, fill: '#c8ccd2' }, g, p));
    }
    // a DIP-8 across the centre channel, pin 1 at column c0 (row f); pins 8…5 along row e. names[1..8] label the pins
    function dip8(g, c0, name, names = {}) {
      const x1 = X(c0) - 20, x2 = X(c0 + 3) + 20;
      for (let k = 0; k < 4; k++) {
        [[ROW.e, 8 - k], [ROW.f, 1 + k]].forEach(([y, n]) => {
          el('rect', { x: X(c0 + k) - 5, y: y < CY ? y : y - 8, width: 10, height: 8, fill: '#b0b0b0' }, g);
          tip(X(c0 + k), y, g);
        });
      }
      el('rect', { x: x1, y: ROW.e + 6, width: x2 - x1, height: ROW.f - ROW.e - 12, rx: 4, fill: '#1c1c1c', stroke: '#000' }, g);
      el('path', { d: `M ${x1},${CY - 9} A 9 9 0 0 1 ${x1},${CY + 9}`, fill: '#3a3a3a' }, g);
      el('circle', { cx: X(c0), cy: ROW.f - 18, r: 3, fill: '#555' }, g);
      el('text', { x: (x1 + x2) / 2 + 4, y: CY + 6, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 'bold', fill: '#e8e8e8' }, g, name);
      for (let k = 0; k < 4; k++) {
        const top = names[8 - k], bot = names[1 + k];
        if (top) el('text', { x: X(c0 + k), y: ROW.e + 18, 'text-anchor': 'middle', 'font-size': 9, fill: '#c8ccd2' }, g, top);
        if (bot) el('text', { x: X(c0 + k), y: ROW.f - 10, 'text-anchor': 'middle', 'font-size': 9, fill: '#c8ccd2' }, g, bot);
      }
    }
    // a blue cermet trimpot: three legs in a row (ends cols[0] and cols[2], wiper cols[1]), body above the row
    function trimpot(g, cols, row, label) {
      const y = ROW[row], cx = X(cols[1]), w = 44;
      cols.forEach(c => { el('path', { d: `M ${X(c)},${y} L ${cx + (X(c) - cx) * .5},${y - 14}`, stroke: '#b0b0b0', 'stroke-width': 3 }, g); tip(X(c), y, g); });   // outer legs lean in to the body
      el('rect', { x: cx - w / 2, y: y - 14 - w, width: w, height: w, rx: 4, fill: '#2f62b8', stroke: '#173a78', 'stroke-width': 1.5 }, g);
      el('circle', { cx, cy: y - 14 - w / 2, r: w * .3, fill: '#e8e8e8', stroke: '#9aa', 'stroke-width': 1 }, g);
      const knob = el('line', { x1: cx, y1: y - 14 - w / 2, x2: cx, y2: y - 14 - w / 2 - w * .26, stroke: '#333', 'stroke-width': 3, 'stroke-linecap': 'round' }, g);
      el('text', { x: cx, y: y - 18 - w - 6, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: '#173a78' }, g, label);
      return { knob, cx, cy: y - 14 - w / 2, r: w * .26 };
    }

    // a flow path through a trimpot's track: up one outer leg, round the body above the knob, down the other leg.
    // from / to are the outer leg columns, cx the middle one; returns path segments ("L …") to splice into a flow
    function potTrack(from, to, cx, row) {
      const y = ROW[row], s = Math.sign(X(to) - X(from)), m = X(cx);
      return `L ${m - s * 18},${y - 14} L ${m - s * 17},${y - 52} L ${m + s * 17},${y - 52} L ${m + s * 18},${y - 14} L ${pt(to, row)}`;
    }

    // a capacitor charge gauge (the shared charge-gauge-shape): set(level 0…1, charging?, volts text) moves the fill,
    // the charging / discharging word above it and the voltage below it
    // an inductor "energy" gauge, the capacitor gauge's shape in orange (CH3's colour) with a coil on top instead of a
    // terminal: an inductor stores CURRENT (½LI²), so set(level 0…1 = I ÷ I_peak, state, text) shows storing (current
    // rising, the supply driving it), releasing (current falling, the coil driving the circuit) or empty
    function makeCoilGauge(parent, x, y, k = 1, fs = 14) {
      const OR = '#e8710a', g = el('g', { transform: `translate(${x},${y}) scale(${k})` }, parent);
      el('path', { d: 'M -10,-29 a 3.4,3.4 0 0 1 6.8,0 a 3.4,3.4 0 0 1 6.8,0 a 3.4,3.4 0 0 1 6.8,0', fill: 'none', stroke: OR, 'stroke-width': 2, 'stroke-linecap': 'round' }, g);
      el('rect', { x: -14, y: -28, width: 28, height: 56, rx: 4, style: `fill: var(--colour-component-fill); stroke: ${OR}`, 'stroke-width': 1.5 }, g);
      const fill = el('rect', { x: -11.5, y: -25.5, width: 23, height: 51, rx: 2, opacity: .75, fill: OR }, g);
      const state = el('text', { x, y: y - 42 * k, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 'bold' }, parent, '');
      const val = el('text', { x, y: y + 34 * k + fs, 'text-anchor': 'middle', 'font-size': fs, fill: OR }, parent, '');
      return { set(level, st, text) {
        const gh = 51 * Math.max(0, Math.min(1, level));
        fill.setAttribute('y', (25.5 - gh).toFixed(1)); fill.setAttribute('height', gh.toFixed(1));
        state.textContent = st;
        state.style.fill = st === 'storing' ? 'var(--colour-current)' : st === 'releasing' ? 'var(--colour-red)' : 'var(--colour-label)';
        val.textContent = text;
      } };
    }
    function makeGauge(parent, x, y, k = 1, fs = 14) {
      const g = el('g', { transform: `translate(${x},${y}) scale(${k})` }, parent);
      el('use', { href: '#charge-gauge-shape' }, g);
      const fill = el('rect', { x: -11.5, y: -25.5, width: 23, height: 51, rx: 2, opacity: .75, style: 'fill: var(--colour-capacitor)' }, g);
      const state = el('text', { x, y: y - 42 * k, 'text-anchor': 'middle', 'font-size': fs, 'font-weight': 'bold' }, parent, '');
      const volts = el('text', { x, y: y + 34 * k + fs, 'text-anchor': 'middle', 'font-size': fs, style: 'fill: var(--colour-capacitor)' }, parent, '');
      return { set(level, chg, vtext) {
        const gh = 51 * Math.max(0, Math.min(1, level));
        fill.setAttribute('y', (25.5 - gh).toFixed(1)); fill.setAttribute('height', gh.toFixed(1));
        state.textContent = chg ? 'charging' : 'discharging';
        state.style.fill = chg ? 'var(--colour-current)' : 'var(--colour-red)';
        volts.textContent = vtext;
      } };
    }

    // a digital multimeter: coloured holster (green ammeter, red voltmeter), LCD, mode, and two jacks (red left, COM right)
    const METER_EDGE = { A: '#2e9e4f', V: '#d32f2f' };
    function meter(x, y, name, mode, kind, jacksAt = 'top', parent = bb) {
      const g = el('g', {}, parent), w = 150, h = 150, top = jacksAt === 'top', edge = METER_EDGE[kind];
      const off = top ? 40 : 0;
      el('rect', { x, y, width: w, height: h, rx: 14, fill: '#2b2f36', stroke: edge, 'stroke-width': 5 }, g);
      el('text', { x: x + w / 2, y: y + 24 + off, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 'bold', fill: edge }, g, name);
      el('rect', { x: x + 14, y: y + 34 + off, width: w - 28, height: 48, rx: 4, fill: '#c9d8b4' }, g);
      const t = el('text', { x: x + w - 22, y: y + 70 + off, 'text-anchor': 'end', 'font-size': 30, 'font-weight': 'bold', fill: '#1b1b1b' }, g, '');
      const modeT = el('text', { x: x + w / 2, y: top ? y + 143 : y + 102, 'text-anchor': 'middle', 'font-size': 15, fill: '#e8e8e8' }, g, mode);
      const jy = top ? y + 22 : y + h - 22;
      const jr = { x: x + 30, y: jy }, jc = { x: x + w - 30, y: jy };
      [[jr, '#c62828'], [jc, '#111']].forEach(([j, c]) => el('circle', { cx: j.x, cy: j.y, r: 10, fill: c, stroke: '#bbb', 'stroke-width': 2 }, g));
      el('text', { x: jr.x + 16, y: jr.y + 4, 'font-size': 11, fill: '#ccc' }, g, kind === 'A' ? 'mA' : 'VΩ');
      el('text', { x: jc.x - 16, y: jc.y + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#ccc' }, g, 'COM');
      return { lcd: t, mode: modeT, red: jr, com: jc, g };
    }

    // a decade box: two terminals, four dials and a read-out; setDials(r) updates it
    function decadeBox(x, y, title = 'RL1 decade box') {
      const g = el('g', {}, bb), w = 210, h = 150;
      el('rect', { x, y, width: w, height: h, rx: 10, fill: '#4a505a', stroke: '#9aa5b5', 'stroke-width': 3 }, g);
      el('text', { x: x + w / 2, y: y + 50, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 'bold', fill: '#f1f1f1' }, g, title);
      const dials = ['×1000', '×100', '×10', '×1'].map((s, k) => {
        const dx = x + 32 + k * 49, dy = y + 92;
        el('circle', { cx: dx, cy: dy, r: 17, fill: '#22262c', stroke: '#c8ccd2', 'stroke-width': 2 }, g);
        el('text', { x: dx, y: dy + 34, 'text-anchor': 'middle', 'font-size': 10, fill: '#c8ccd2' }, g, s);
        return el('text', { x: dx, y: dy + 6, 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 'bold', fill: '#ffd54f' }, g, '0');
      });
      const t1 = { x: x + 30, y: y + 22 }, t2 = { x: x + w - 30, y: y + 22 };
      [t1, t2].forEach(t => el('circle', { cx: t.x, cy: t.y, r: 10, fill: '#111', stroke: '#bbb', 'stroke-width': 2 }, g));
      const setDials = r => { const d = isFinite(r) ? String(Math.round(r)).padStart(4, '0').slice(-4) : '0000'; dials.forEach((t, k) => t.textContent = d[k]); };
      return { t1, t2, setDials };
    }

    // the unregulated P/S module (W04 + C1 on a little panel): YEL ~ terminals underneath, RED + and BLACK − on the right.
    // Below it the 15 V AC bench supply, its two terminals leading up to the YEL terminals.
    function psModule(x, y, capText) {
      const g = el('g', {}, bb), w = 150, h = 290;
      el('rect', { x, y, width: w, height: h, rx: 10, fill: '#33503e', stroke: '#86a58f', 'stroke-width': 3 }, g);
      el('text', { x: x + w / 2, y: y + 22, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: '#f1f1f1' }, g, 'Unregulated');
      el('text', { x: x + w / 2, y: y + 38, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: '#f1f1f1' }, g, 'P/S module');
      // printed legend: the W04 block and C1
      const lx = x + 22, ly = y + 140, ink = '#e8f0e8';
      el('rect', { x: lx, y: ly, width: 34, height: 80, fill: 'none', stroke: ink, 'stroke-width': 1.5 }, g);
      [ly + 20, ly + 60].forEach(yy => el('path', { d: `M ${lx + 6},${yy} c 3,-6 6,-6 8,0 s 5,6 8,0`, fill: 'none', stroke: ink, 'stroke-width': 1.5 }, g));
      el('text', { x: lx + 17, y: ly + 96, 'text-anchor': 'middle', 'font-size': 11, fill: ink }, g, 'W04');
      const cxp = x + 96;
      el('path', { d: `M ${lx + 34},${ly + 12} L ${cxp},${ly + 12} L ${cxp},${ly + 34} M ${cxp - 12},${ly + 34} L ${cxp + 12},${ly + 34} M ${cxp - 12},${ly + 42} Q ${cxp},${ly + 37} ${cxp + 12},${ly + 42} M ${cxp},${ly + 40} L ${cxp},${ly + 68} L ${lx + 34},${ly + 68}`, fill: 'none', stroke: ink, 'stroke-width': 1.5 }, g);
      el('text', { x: cxp - 16, y: ly + 31, 'text-anchor': 'end', 'font-size': 11, fill: ink }, g, '+');
      el('text', { x: cxp + 16, y: ly + 44, 'font-size': 11, fill: ink }, g, 'C1');
      el('text', { x: cxp + 16, y: ly + 58, 'font-size': 11, fill: ink }, g, capText);
      const red = { x: x + w - 22, y: ROW.tp }, blk = { x: x + w - 22, y: ROW.tn + 14 };
      el('circle', { cx: red.x, cy: red.y, r: 11, fill: '#c62828', stroke: '#bbb', 'stroke-width': 2 }, g);
      el('circle', { cx: blk.x, cy: blk.y, r: 11, fill: '#111', stroke: '#bbb', 'stroke-width': 2 }, g);
      el('text', { x: red.x - 16, y: red.y + 5, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 'bold', fill: '#ffb3b3' }, g, 'RED');
      el('text', { x: blk.x - 16, y: blk.y + 5, 'text-anchor': 'end', 'font-size': 11, 'font-weight': 'bold', fill: '#e8e8e8' }, g, 'BLACK');
      const ya = { x: x + 40, y: y + h - 22 }, yb = { x: x + 110, y: y + h - 22 };
      [ya, yb].forEach(t => el('circle', { cx: t.x, cy: t.y, r: 10, fill: YEL, stroke: '#bbb', 'stroke-width': 2 }, g));
      el('text', { x: x + 75, y: y + h - 18, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 'bold', fill: '#ffe57f' }, g, 'YEL ~');
      // the AC bench supply under it
      const ax = x, ay = y + h + 70, aw = 150, ah = 110;
      el('rect', { x: ax, y: ay, width: aw, height: ah, rx: 10, fill: '#5b6472', stroke: '#9aa5b5', 'stroke-width': 3 }, g);
      [0, 1, 2, 3].forEach(k => el('line', { x1: ax + 14, y1: ay + 52 + k * 9, x2: ax + 60, y2: ay + 52 + k * 9, stroke: '#3d4450', 'stroke-width': 4 }, g));
      el('text', { x: ax + 75, y: ay + 98, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 'bold', fill: '#e8e8e8' }, g, '15 V AC');
      const sa = { x: ax + 40, y: ay + 24 }, sb = { x: ax + 110, y: ay + 24 };
      [sa, sb].forEach(t => el('circle', { cx: t.x, cy: t.y, r: 10, fill: YEL, stroke: '#bbb', 'stroke-width': 2 }, g));
      lead(`M ${sa.x},${sa.y} C ${sa.x},${sa.y - 40} ${ya.x},${ya.y + 40} ${ya.x},${ya.y}`, ORG, g, 5);
      lead(`M ${sb.x},${sb.y} C ${sb.x},${sb.y - 40} ${yb.x},${yb.y + 40} ${yb.x},${yb.y}`, '#8e44ad', g, 5);
      lead(`M ${ax + 75},${ay + ah} C ${ax + 75},${ay + ah + 30} ${ax + 20},${ay + ah + 20} ${ax + 20},${ay + ah + 50}`, '#555', g, 7);
      el('text', { x: ax + 30, y: ay + ah + 48, 'font-size': 12, 'font-weight': 'bold', style: 'fill: var(--colour-text)' }, g, '240 V mains');
      return { red, blk };
    }
    // a DC bench supply with + and − terminals on the right
    function dcSupply(x, y, text) {
      const g = el('g', {}, bb), w = 150, h = 170;
      el('rect', { x, y, width: w, height: h, rx: 10, fill: '#5b6472', stroke: '#9aa5b5', 'stroke-width': 3 }, g);
      el('text', { x: x + 12, y: y + 24, 'font-size': 14, 'font-weight': 'bold', fill: '#f1f1f1' }, g, 'DC supply');
      el('rect', { x: x + 14, y: y + 96, width: 80, height: 34, rx: 4, fill: '#1b1b1b' }, g);
      el('text', { x: x + 88, y: y + 121, 'text-anchor': 'end', 'font-size': 22, 'font-weight': 'bold', fill: '#ff5a4a' }, g, text);
      const red = { x: x + w - 22, y: y + 40 }, blk = { x: x + w - 22, y: y + 76 };
      el('circle', { cx: red.x, cy: red.y, r: 11, fill: '#c62828', stroke: '#bbb', 'stroke-width': 2 }, g);
      el('circle', { cx: blk.x, cy: blk.y, r: 11, fill: '#111', stroke: '#bbb', 'stroke-width': 2 }, g);
      el('text', { x: red.x - 16, y: red.y + 5, 'text-anchor': 'end', 'font-size': 14, 'font-weight': 'bold', fill: '#ffb3b3' }, g, '+');
      el('text', { x: blk.x - 16, y: blk.y + 5, 'text-anchor': 'end', 'font-size': 14, 'font-weight': 'bold', fill: '#e8e8e8' }, g, '−');
      lead(`M ${x + 40},${y + h} C ${x + 40},${y + h + 30} ${x + 20},${y + h + 20} ${x + 20},${y + h + 50}`, '#555', g, 7);
      el('text', { x: x + 30, y: y + h + 48, 'font-size': 12, 'font-weight': 'bold', style: 'fill: var(--colour-text)' }, g, '240 V mains');
      return { red, blk };
    }

    // ── conventional current: dashes moved along the direction of flow; speed grows with √current ──
    const FLOWS = {};
    function addFlow(name, list, i0 = 0.05, parent = bb) {
      const g = el('g', { fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-dasharray': '2 16', 'pointer-events': 'none' }, parent);
      list.forEach(([d, c]) => el('path', { d, style: `stroke: ${c || 'var(--colour-current)'}` }, g));
      FLOWS[name] = { g, off: 0, i0 };
      return g;
    }
    const clearFlows = () => Object.keys(FLOWS).forEach(k => delete FLOWS[k]);

    // ═══════════════════ CIRCUIT DIAGRAM HELPERS ═══════════════════
    const sch = document.getElementById('schSvg');
    const ser = 'var(--colour-series)';
    const wire = pts => el('polyline', { points: pts, fill: 'none', style: `stroke: ${ser}`, 'stroke-width': 2 }, sch);
    const dot = (x, y) => el('circle', { cx: x, cy: y, r: 4.5, style: `fill: ${ser}` }, sch);
    const term = (x, y) => el('circle', { cx: x, cy: y, r: 5, style: `fill: var(--colour-panel); stroke: ${ser}`, 'stroke-width': 2 }, sch);
    const txt = (x, y, cls, s, anchor = 'middle', extra = {}) => el('text', { x, y, 'text-anchor': anchor, class: cls, ...extra }, sch, s);
    const tag = (x, y, html, anchor = 'center', w = 170) => {
      const fo = el('foreignObject', { x: anchor === 'center' ? x - w / 2 : x, y, width: w, height: 30 }, sch);
      fo.innerHTML = `<div xmlns="http://www.w3.org/1999/xhtml" style="text-align:${anchor === 'center' ? 'center' : 'left'};font-family:'Share Tech Mono',monospace;font-size:15px">${html}</div>`;
    };
    function ecap(x, y, flip = false) {                                   // electrolytic, + plate on top
      const g = el('g', { transform: `translate(${x},${y})` }, sch);
      el('rect', { x: -14, y: -4, width: 28, height: 10, style: 'fill: var(--colour-component-fill)' }, g);
      el('line', { x1: -14, y1: -4, x2: 14, y2: -4, style: 'stroke: var(--colour-capacitor)', 'stroke-width': 2.5 }, g);
      el('path', { d: 'M -14,8 Q 0,1 14,8', fill: 'none', style: 'stroke: var(--colour-capacitor)', 'stroke-width': 2.5 }, g);
      el('text', { x: flip ? 18 : -18, y: -9, 'text-anchor': flip ? 'start' : 'end', 'font-size': 14, 'font-weight': 'bold', style: 'fill: var(--colour-capacitor)' }, g, '+');
    }
    function ncap(x, y) {                                                 // non-polarised, vertical
      const g = el('g', { transform: `translate(${x},${y})` }, sch);
      el('line', { x1: -14, y1: -4, x2: 14, y2: -4, style: 'stroke: var(--colour-capacitor)', 'stroke-width': 2.5 }, g);
      el('line', { x1: -14, y1: 4, x2: 14, y2: 4, style: 'stroke: var(--colour-capacitor)', 'stroke-width': 2.5 }, g);
    }
    function meterSym(x, y, letter, name, lx, ly, anchor = 'start') {
      el('circle', { cx: x, cy: y, r: 20, style: `fill: var(--colour-component-fill); stroke: ${letter === 'A' ? 'var(--colour-current)' : 'var(--colour-red)'}`, 'stroke-width': 2 }, sch);
      txt(x, y + 6, 'ckt-value', letter, 'middle', { 'font-size': 17 });
      if (name) txt(lx, ly, 'ckt-pin', name, anchor, { style: `fill: ${letter === 'A' ? 'var(--colour-current)' : 'var(--colour-red)'}; font-size: 19px; font-weight: 800` });   // ammeter green, voltmeter red
    }
    // a scope channel's name on the diagram, in its trace colour (CH1 yellow, CH2 blue, CH3 orange)
    // scope channel label; opt (trial, Week 7): box = rounded outline in the channel colour (as the mini scopes),
    // at = [x, y] voltage-probe point (a dot); current channels get no marker, the label beside the part is enough
    function chLabel(x, y, k, anchor = 'middle', text, opt = {}) {
      const col = CH_COL[k][1];
      if (opt.at) {
        const [px, py] = opt.at;
        el('circle', { cx: px, cy: py, r: 7, style: `fill: ${col}; stroke: var(--colour-panel)`, 'stroke-width': 2 }, sch);
      }
      const t = txt(x, y, 'ckt-tp', text || 'CH' + (k + 1), anchor, { style: `fill: ${col}; font-size: 19px; font-weight: 800` });
      if (opt.box) {
        const b = t.getBBox();
        const r = el('rect', { x: b.x - 6, y: b.y - 2, width: b.width + 12, height: b.height + 4, rx: 7, style: `fill: var(--colour-panel); stroke: ${col}`, 'stroke-width': 2.5 }, sch);
        sch.insertBefore(r, t);
      }
      return t;
    }
    const vres = (x, y) => el('g', { transform: `translate(${x},${y})` }, sch).appendChild(el('use', { href: '#resistor-vertical' }));   // top at y, 80 long
    const hres = (x, y) => el('g', { transform: `translate(${x},${y})` }, sch).appendChild(el('use', { href: '#resistor-horizontal' })); // centre x, ±40
    const shape = (id, x, y, extra = '') => el('use', { href: '#' + id, transform: `translate(${x},${y}) ${extra}` }, sch);
    // an NPN on its side on the top line: collector at (x − 34, y), emitter at (x + 34, y), base lead down to (x, y + 31)
    const npnFlat = (x, y) => shape('bjt-npn-shape', x, y + 14, 'rotate(-90)');
    const pnpFlat = (x, y) => shape('bjt-pnp-shape', x, y + 14, 'rotate(90) scale(1,-1)');
    // the unregulated module block on the diagram: 15 V AC in, W04 block, C1, a dashed box. Returns the C1 x position.
    function schModule(T, B, capLabel = 'C1', capValue = '', boxed = true) {
      const XC = 230, m = (T + B) / 2, ya = m - 45, yb = m + 45;               // everything centred between the rails
      [[20, ya], [20, yb]].forEach(([x, y]) => el('circle', { cx: x, cy: y, r: 5, style: `fill: ${ser}` }, sch));
      wire(`20,${ya} 70,${ya}`); wire(`20,${yb} 70,${yb}`);
      txt(12, m, 'ckt-value', '15 V AC', 'middle', { transform: `rotate(-90 12 ${m})` });
      el('rect', { x: 70, y: m - 75, width: 70, height: 150, rx: 3, style: 'fill: var(--colour-component-fill); stroke: var(--colour-diode)', 'stroke-width': 2 }, sch);
      [ya, yb].forEach(y => el('path', { d: `M 80,${y} c 3,-6 6,-6 8,0 s 5,6 8,0`, fill: 'none', style: 'stroke: var(--colour-text)', 'stroke-width': 2 }, sch));
      txt(126, ya + 6, 'ckt-value', '+'); txt(126, yb + 6, 'ckt-value', '−');
      txt(105, m + 95, 'ckt-diode-label', 'W04');
      wire(`140,${ya} 155,${ya} 155,${T} ${XC},${T}`); wire(`140,${yb} 155,${yb} 155,${B} ${XC},${B}`);
      wire(`${XC},${T} ${XC},${B}`); dot(XC, T); dot(XC, B);
      ecap(XC, m + 5);
      txt(XC - 22, m + 15, 'ckt-cap-label', capLabel, 'end');
      if (capValue) txt(XC - 22, m + 33, 'ckt-value', capValue, 'end');
      if (boxed) {
        el('rect', { x: 36, y: T - 26, width: XC + 30 - 36, height: B - T + 52, rx: 4, fill: 'none', style: 'stroke: var(--colour-label)', 'stroke-width': 1.2, 'stroke-dasharray': '6 5' }, sch);
        txt((36 + XC + 30) / 2, T - 34, 'ckt-block', 'Unregulated P/S module');
        txt(XC + 26, T - 6, 'ckt-pin', 'RED', 'end'); txt(XC + 26, B + 18, 'ckt-pin', 'BLACK', 'end');
      }
      return XC;
    }
    // the decade box + R_L2 on the diagram, top at T, bottom at B, at x; rl = R_L1 now
    function schLoad(x, T, B, rl, withRL2 = true, name = 'RL1') {
      const c1 = withRL2 ? T + (B - T) * 0.29 : (T + B) / 2, c2 = T + (B - T) * 0.71;   // centres of the decade box and R_L2
      wire(`${x},${T} ${x},${c1 - 40}`); vres(x, c1 - 40);
      el('path', { d: `M ${x - 24},${c1 + 32} L ${x + 22},${c1 - 34}`, style: `stroke: ${ser}`, 'stroke-width': 2, fill: 'none' }, sch);
      el('path', { d: `M ${x + 22},${c1 - 34} l -11,3 m 11,-3 l -1,11`, style: `stroke: ${ser}`, 'stroke-width': 2, fill: 'none' }, sch);
      txt(x + 24, c1 - 8, 'ckt-r-label', name, 'start'); txt(x + 24, c1 + 10, 'ckt-value', isFinite(rl) ? ohms(rl) : 'open', 'start');
      if (withRL2) { wire(`${x},${c1 + 40} ${x},${c2 - 40}`); vres(x, c2 - 40); wire(`${x},${c2 + 40} ${x},${B}`); txt(x + 24, c2 - 4, 'ckt-r-label', 'RL2', 'start'); txt(x + 24, c2 + 14, 'ckt-value', '100 Ω', 'start'); }
      else wire(`${x},${c1 + 40} ${x},${B}`);
    }
    // fit the diagram's viewBox to what is drawn
    function fitSch(pad = 16) {
      const ctm = sch.getScreenCTM();
      if (!ctm || !sch.getBoundingClientRect().width) return;
      const inv = ctm.inverse(), range = document.createRange();
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      for (const n of sch.children) {
        let r;
        if (n.tagName === 'foreignObject') { range.selectNodeContents(n.firstElementChild); r = range.getBoundingClientRect(); }
        else r = n.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        [[r.left, r.top], [r.right, r.bottom]].forEach(([px, py]) => {
          const p = new DOMPoint(px, py).matrixTransform(inv);
          x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y);
        });
      }
      if (x1 < x2) sch.setAttribute('viewBox', `${(x1 - pad).toFixed(1)} ${(y1 - pad).toFixed(1)} ${(x2 - x1 + 2 * pad).toFixed(1)} ${(y2 - y1 + 2 * pad).toFixed(1)}`);
    }
    document.fonts.ready.then(() => fitSch());

    // ═══════════════════ OSCILLOSCOPE ═══════════════════
    // 10 × 8 divisions of 40 px. Each channel: { name, col (trace), lc (lead), label, vdiv, zero (division line of 0 V,
    // counted from the top), f(t) }. SCOPE.tdiv = seconds per division; t is circuit time.
    const scope = document.getElementById('scopeSvg');
    const SX = 66, SY = 20, DIV = 40;
    const SCOPE = { tdiv: 0.005, tlabel: '5 ms/div', chans: [], minis: [], beams: [], w0: null, mw0: null, nx: +scope.dataset.nx || 10 };   // nx: divisions across (20 on a full-width scope)
    const clampY = (y, top, h) => Math.max(top - 6, Math.min(top + h + 6, y));
    function buildScope() {
      scope.replaceChildren(); SCOPE.beams = [];
      const NX = SCOPE.nx;
      el('rect', { x: SX - 8, y: SY - 8, width: NX * DIV + 16, height: 8 * DIV + 16, rx: 10, fill: '#1d2430' }, scope);
      el('rect', { x: SX, y: SY, width: NX * DIV, height: 8 * DIV, fill: '#0c1a14' }, scope);
      for (let k = 1; k < NX; k++) el('line', { x1: SX + k * DIV, y1: SY, x2: SX + k * DIV, y2: SY + 8 * DIV, stroke: '#24493a', 'stroke-width': 1 }, scope);
      for (let k = 1; k < 8; k++) el('line', { x1: SX, y1: SY + k * DIV, x2: SX + NX * DIV, y2: SY + k * DIV, stroke: '#24493a', 'stroke-width': 1 }, scope);
      const side = SX + NX * DIV + 16;
      SCOPE.chans.forEach((ch, k) => {
        const b = { ch };
        b.mark = el('text', { x: SX - 10, y: 0, 'text-anchor': 'end', 'font-size': 13, 'font-weight': 'bold', fill: ch.col }, scope, '');
        el('text', { x: side, y: SY + 16 + k * 66, 'font-size': 15, 'font-weight': 'bold', fill: ch.col }, scope, ch.name);
        b.lab = el('text', { x: side, y: SY + 33 + k * 66, 'font-size': 12, style: 'fill: var(--colour-text)' }, scope, ch.label);
        b.side = el('text', { x: side, y: SY + 49 + k * 66, 'font-size': 12, style: 'fill: var(--colour-text)' }, scope, '');
        b.ghost = el('polyline', { points: '', fill: 'none', stroke: ch.col, 'stroke-width': 2, opacity: .25 }, scope);
        b.line = el('polyline', { points: '', fill: 'none', stroke: ch.col, 'stroke-width': k === 0 ? 4 : 2.5, 'stroke-linejoin': 'round' }, scope);
        b.dot = el('circle', { r: 4, fill: '#fff' }, scope);
        SCOPE.beams.push(b);
      });
      SCOPE.tText = el('text', { x: side, y: SY + 16 + SCOPE.chans.length * 66 + 10, 'font-size': 13, style: 'fill: var(--colour-text)' }, scope, SCOPE.tlabel);
      scopeSetup();
    }
    const yOfCh = (ch, v, top = SY, h = 8 * DIV) => top + h * ch.zero / 8 - v / ch.vdiv * h / 8;
    function scopePts(ch, w0, upTo, x0, w, top, h, n, sweep = SCOPE.nx * SCOPE.tdiv) {
      const a = [];
      for (let k = 0; k <= n; k++) { const t = k / n * sweep; if (t > upTo) break; a.push(`${(x0 + t / sweep * w).toFixed(1)},${clampY(yOfCh(ch, ch.f(w0 + t), top, h), top, h).toFixed(1)}`); }
      return a.join(' ');
    }
    function scopeSetup() {                                               // after a change of settings: labels and ghosts
      SCOPE.beams.forEach((b, k) => { if (SCOPE.chans[k]) b.ch = SCOPE.chans[k]; });   // pick up the new channel objects
      SCOPE.beams.forEach(b => {
        const ch = b.ch;
        b.mark.setAttribute('y', SY + ch.zero * DIV + 5); b.mark.textContent = (ch.mark || '0') + ' ▸';
        b.side.textContent = ch.vtext || `${ch.vdiv} V/div`; b.lab.textContent = ch.label;
      });
      if (SCOPE.tText) SCOPE.tText.textContent = SCOPE.tlabel;
      SCOPE.w0 = null; SCOPE.mw0 = null;
      SCOPE.minis.forEach(m => { m.cap.textContent = (m.ch.vtext || `${m.ch.vdiv} V/div`) + ' · ' + SCOPE.tlabel; });
    }
    function scopeDraw(t) {
      const NX = SCOPE.nx, sweep = NX * SCOPE.tdiv, w0 = Math.floor(t / sweep) * sweep, ts = t - w0;
      const newSweep = w0 !== SCOPE.w0; SCOPE.w0 = w0;
      SCOPE.beams.forEach(b => {
        if (newSweep) b.ghost.setAttribute('points', scopePts(b.ch, w0, sweep, SX, NX * DIV, SY, 8 * DIV, 40 * NX));
        b.line.setAttribute('points', scopePts(b.ch, w0, ts, SX, NX * DIV, SY, 8 * DIV, 40 * NX));
        b.dot.setAttribute('cx', SX + ts / sweep * NX * DIV); b.dot.setAttribute('cy', clampY(yOfCh(b.ch, b.ch.f(t)), SY, 8 * DIV));
      });
      // the mini scopes show the same sweep as the big one (the same number of divisions)
      SCOPE.minis.forEach(m => {
        if (newSweep) m.ghost.setAttribute('points', scopePts(m.ch, w0, sweep, m.sx, m.sw, m.sy, m.sh, 20 * NX));
        m.line.setAttribute('points', scopePts(m.ch, w0, ts, m.sx, m.sw, m.sy, m.sh, 20 * NX));
        m.dot.setAttribute('cx', m.sx + ts / sweep * m.sw); m.dot.setAttribute('cy', clampY(yOfCh(m.ch, m.ch.f(t), m.sy, m.sh), m.sy, m.sh));
      });
    }
    // a mini scope on the board, wired by its probe lead to (px, py); shows channel k
    // (above or below the board: the lead goes to whichever edge faces it). clamp: a current probe clipped round a part
    function miniScope(parent, mx, my, k, px, py, kick = 0, clamp = false) {
      const ch = SCOPE.chans[k], MW = 150, MH = 140, sx = mx + 10, sy = my + 28, sw = 130, sh = 92, cx = mx + MW / 2;
      const below = my > py, ey = below ? my : my + MH;
      lead(`M ${px},${py} C ${px + kick},${py + (below ? 60 : -60)} ${cx},${ey + (below ? -40 : 40)} ${cx},${ey}`, ch.lc, parent, 4);
      if (clamp) {                                                        // a clip-on current probe: jaws round the part
        el('rect', { x: px - 13, y: py - 26, width: 26, height: 52, rx: 9, fill: 'none', stroke: ch.lc, 'stroke-width': 5 }, parent);
        el('rect', { x: px - 13, y: py - 26, width: 26, height: 52, rx: 9, fill: 'none', stroke: '#1d2430', 'stroke-width': 1.5 }, parent);
      } else tip(px, py, parent);
      el('rect', { x: mx, y: my, width: MW, height: MH, rx: 10, fill: '#1d2430', stroke: ch.col, 'stroke-width': 3 }, parent);
      el('text', { x: cx, y: my + 19, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 'bold', fill: ch.col }, parent, ch.name + ' · ' + ch.short);
      el('rect', { x: sx, y: sy, width: sw, height: sh, fill: '#0c1a14' }, parent);
      for (let j = 1; j < SCOPE.nx; j++) el('line', { x1: sx + j * sw / SCOPE.nx, y1: sy, x2: sx + j * sw / SCOPE.nx, y2: sy + sh, stroke: '#24493a', 'stroke-width': 1 }, parent);
      for (let j = 1; j < 8; j++) el('line', { x1: sx, y1: sy + j * sh / 8, x2: sx + sw, y2: sy + j * sh / 8, stroke: '#24493a', 'stroke-width': 1 }, parent);
      const m = { ch, k, sx, sy, sw, sh };
      m.cap = el('text', { x: cx, y: my + MH - 6, 'text-anchor': 'middle', 'font-size': 10, fill: '#c8ccd2' }, parent, '');
      m.ghost = el('polyline', { points: '', fill: 'none', stroke: ch.col, 'stroke-width': 1.5, opacity: .25 }, parent);
      m.line = el('polyline', { points: '', fill: 'none', stroke: ch.col, 'stroke-width': 2, 'stroke-linejoin': 'round' }, parent);
      m.dot = el('circle', { r: 2.5, fill: '#fff' }, parent);
      SCOPE.minis.push(m);
      return m;
    }
    const CH_COL = [['#f5d453', '#d4a800'], ['#7fdcf2', '#1aa3c4'], ['#ffa94d', '#e8710a']];

    // ═══════════════════ WORKING HELPERS ═══════════════════
    const frac = (a, b) => `<span class="frac"><span>${a}</span><span>${b}</span></span>`;
    const step = (n, html, meterTxt) => `<div class="step"><span class="n">${n}</span>${html}${meterTxt ? ` <span class="sim">(${meterTxt})</span>` : ''}</div>`;
    const V = s => `<span class="v">${s}</span>`, I = s => `<span class="i">${s}</span>`, R = s => `<span class="r">${s}</span>`, Pw = s => `<span class="p">${s}</span>`, res = s => `<span class="res">${s}</span>`;
    const r2 = x => Math.round(x * 100) / 100;
    const note = s => `<div class="note">${s}</div>`;

    // ═══════════════════ CONTROLS ═══════════════════
    // fill a .mode-seg with buttons; onPick(value) when one is clicked; returns setActive(value)
    function segButtons(id, items, onPick) {
      const seg = document.getElementById(id);
      items.forEach(([val, text]) => {
        const b = document.createElement('button'); b.type = 'button'; b.innerHTML = text; b.dataset.v = String(val); seg.appendChild(b);
        b.addEventListener('click', () => onPick(val));
      });
      return val => seg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.v === String(val)));
    }

    // ═══════════════════ ANIMATION ═══════════════════
    // ANIM.slow = how many times slower than real time; ANIM.show(t) draws the instant t and returns { flowName: current }
    const ANIM = { slow: 100, simT: 0, playing: !matchMedia('(prefers-reduced-motion: reduce)').matches, last: null, show: () => ({}), minI: 1e-4 };
    const flowSpeed = (i, i0) => 70 * Math.sign(i) * Math.sqrt(Math.abs(i) / i0);
    function animTick(now) {
      if (ANIM.last === null) ANIM.last = now;
      const dt = Math.min(0.1, (now - ANIM.last) / 1000); ANIM.last = now;
      if (ANIM.playing) ANIM.simT += dt / ANIM.slow;
      const cur = ANIM.show(ANIM.simT) || {};
      scopeDraw(ANIM.simT);
      Object.entries(FLOWS).forEach(([k, f]) => {
        const i = cur[k] || 0, on = Math.abs(i) > (f.minI ?? ANIM.minI);
        f.g.style.display = on ? '' : 'none';
        if (on && ANIM.playing) f.off -= dt * flowSpeed(i, f.i0);
        f.g.setAttribute('stroke-dashoffset', f.off.toFixed(1));
      });
      requestAnimationFrame(animTick);
    }
    function startAnim() {
      // Layout: stacked, or circuit and breadboard side by side (remembered across the workshop pages)
      function setLayout(l, save = true) {
        document.body.classList.toggle('layout-side', l === 'side');
        document.querySelectorAll('#segLayout button').forEach(b => b.classList.toggle('active', b.dataset.layout === l));
        if (save) try { localStorage.setItem('workshop-layout', l); } catch (e) {}
        if (typeof fitSch === 'function') fitSch();
      }
      document.querySelectorAll('#segLayout button').forEach(b => b.addEventListener('click', () => setLayout(b.dataset.layout)));
      // until a layout is chosen, follow the screen: landscape → side by side, portrait → stacked
      let savedLayout = null; try { savedLayout = localStorage.getItem('workshop-layout'); } catch (e) {}
      const landscape = matchMedia('(orientation: landscape)');
      setLayout(savedLayout || (landscape.matches ? 'side' : 'stack'), false);
      landscape.addEventListener('change', () => { let s = null; try { s = localStorage.getItem('workshop-layout'); } catch (e) {} if (!s) setLayout(landscape.matches ? 'side' : 'stack', false); });
      const playBtn = document.getElementById('playBtn');
      if (playBtn) {
        playBtn.textContent = ANIM.playing ? 'Pause' : 'Play';
        playBtn.addEventListener('click', () => { ANIM.playing = !ANIM.playing; playBtn.textContent = ANIM.playing ? 'Pause' : 'Play'; });
      }
      requestAnimationFrame(animTick);
    }
