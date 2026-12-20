    // ════════════════════════════════════════════════════════════════════
    // WEEKS 1 & 2 — zener-referenced series regulator (tools/workshops/ueeec0028/w12.js)
    // ════════════════════════════════════════════════════════════════════
    const WK = {{WEEK}};                                                  // 1: decade-box load; 2: RL 1 kΩ + faults
    const C1 = 1000e-6, R1 = 560, R2 = 10000, RL2 = 100, RLW2 = 1000, BETA = 80, RMETER = 1e7;
    const izD1 = zenerI(14.915, 5);                                       // D1: 15.0 V at 17 mA
    const SETTINGS = WK === 1 ? [Infinity, 2400, 1000, 500, 300, 200, 100, 50, 0]
      : ['none', 'r1open', 'd1open', 'd1short', 'q1open', 'q1ce', 'rlopen', 'c1open'];
    const FAULT_NAME = { none: 'No fault', r1open: 'R1 open', d1open: 'D1 open', d1short: 'D1 shorted', q1open: 'Q1 open', q1ce: 'Q1 C–E shorted', rlopen: 'RL open', c1open: 'C1 dried out' };
    let key = WK === 1 ? 2400 : 'none', hidden = false;

    // the regulator with C1 at vc volts. Week 1: key = R_L1 (decade box); Week 2: key = the fault
    function stage(vc, k) {
      const fault = WK === 2 ? k : 'none';
      const RL = WK === 1 ? (isFinite(k) ? k + RL2 : Infinity) : (fault === 'rlopen' ? Infinity : RLW2);
      const gL = isFinite(RL) ? 1 / RL : 0, gR2 = WK === 1 ? 1 / R2 : 0, G = gL + gR2 + 1 / RMETER;
      const o = { vo: 0, vb: 0, ir1: 0, iz: 0, ie: 0, il: 0, ir2: 0, iin: 0 };
      if (vc < 0.01) return o;
      const zenerNode = () => bisect(vb => (vc - vb) / R1 - izD1(vb), 0, vc);   // base held by R1 and D1 alone
      if (fault === 'r1open') return o;
      if (fault === 'd1short') { o.ir1 = vc / R1; o.iz = o.ir1; o.iin = o.ir1; return o; }
      if (fault === 'q1open') { o.vb = zenerNode(); o.ir1 = (vc - o.vb) / R1; o.iz = o.ir1; o.iin = o.ir1; return o; }
      if (fault === 'q1ce') {
        o.vb = zenerNode(); o.ir1 = (vc - o.vb) / R1; o.iz = o.ir1;
        o.vo = vc; o.il = vc * gL; o.ir2 = vc * gR2; o.ie = o.il + o.ir2; o.iin = o.ie + o.ir1; return o;
      }
      const iz = fault === 'd1open' ? () => 0 : izD1;
      const resid = vo => { const ie = vo * G, vb = vo + vbeOf(ie); return (vc - vb) / R1 - iz(vb) - ie / (BETA + 1); };
      const vo = resid(0) <= 0 ? 0 : bisect(resid, 0, Math.max(0, vc - 0.3));
      o.vo = vo; o.ie = vo * G; o.vb = vo + vbeOf(o.ie); o.ir1 = (vc - o.vb) / R1; o.iz = iz(o.vb);
      o.il = vo * gL; o.ir2 = vo * gR2; o.iin = o.ir1 + o.ie * BETA / (BETA + 1);
      return o;
    }
    const CACHE = new Map();
    function simulate(k) {
      if (CACHE.has(k)) return CACHE.get(k);
      const C = k === 'c1open' ? 1e-6 : C1;
      const cyc = moduleCycle(C, v => stage(v, k).iin);
      const N = cyc.vc.length, A = {};
      ['vo', 'vb', 'ir1', 'iz', 'ie', 'il', 'ir2', 'iin'].forEach(n => A[n] = new Float64Array(N));
      for (let j = 0; j < N; j++) { const o = stage(cyc.vc[j], k); for (const n in A) A[n][j] = o[n]; }
      const so = stats(A.vo);
      const s = { ...cyc, ...A, k, voDC: so.avg, voRMS: so.rms, voRpp: so.pp, voMax: so.max, voMin: so.min,
        vbDC: stats(A.vb).avg, ilDC: stats(A.il).avg, ir1DC: stats(A.ir1).avg, izDC: stats(A.iz).avg, ieDC: stats(A.ie).avg, iinDC: stats(A.iin).avg };
      s.izMin = stats(A.iz).min;
      CACHE.set(k, s);
      return s;
    }
    let S = simulate(key);
    const tpVolts = (s, n) => n === 1 ? s.vcDC : n === 2 ? s.vbDC : s.voDC;

    // ═══════════════════ THE BREADBOARD ═══════════════════
    // Module RED → + rail (col 1), BLACK → 0 V rail. Q1 (TIP31C, B C E) lies across the centre channel, legs in row e at
    // cols 13/14/15. C (14) → + rail. R1 row c 9 → 13 (col 9 → + rail). D1 row d: anode 10 (→ 0 V rail), cathode 13 (base).
    // E (15) hops to the output strip, col 16 (upper and lower halves joined, onto the output rail).
    // Week 1: R2 10 kΩ row d 16 → 19 (19 → 0 V). Load: output rail col 2 → M2 → decade box → col 17 (j); R_L2 row h 17 → 21;
    // col 21 → 0 V rail. Week 2: M2 → col 17 (j); R_L 1 kΩ row h 17 → 21.
    const M = {};
    function buildBoard() {
      drawBreadboard(bb);
      const W = el('g', {}, bb);
      const mod = psModule(15, 190, '1000 µF');
      M.redPath = `M ${mod.red.x},${mod.red.y} C ${mod.red.x + 30},${mod.red.y} ${X(1) - 30},${ROW.tp} ${pt(1, 'tp')}`;
      M.blkPath = `M ${mod.blk.x},${mod.blk.y} C ${mod.blk.x + 30},${mod.blk.y} ${X(1) - 30},${ROW.tn} ${pt(1, 'tn')}`;
      lead(M.redPath, RED, W, 6); lead(M.blkPath, BLK, W, 6); tip(X(1), ROW.tp, W); tip(X(1), ROW.tn, W);
      jumper(9, 'a', 9, 'tp', RED, W);
      resistor(W, 9, 13, 'd', bands('5 6 1 gold'));                      // 560 Ω: green blue brown gold
      jumper(10, 'a', 10, 'tn', BLK, W);
      glassDiode(W, 10, 13, 'c', 13, '#d98c3a', '#8a5520', '15V');        // D1: cathode band towards the base
      jumper(14, 'a', 14, 'tp', RED, W);                                  // Q1 collector → unregulated +
      hop(15, 16, 'b', RED, W);                                           // Q1 emitter → output strip
      to220(W, [13, 14, 15], 'e', 'TIP31C', ['B', 'C', 'E'], 'down');
      jumper(16, 'e', 16, 'f', RED, W);
      jumper(16, 'j', 16, 'bp', RED, W);
      if (WK === 1) { resistor(W, 16, 19, 'd', bands('1 0 3 gold')); jumper(19, 'a', 19, 'tn', BLK, W); }   // R2 10 kΩ
      edgeLink(W);
      if (WK === 1) cementResistor(W, 17, 21, 'h', '5W 100ΩJ');
      else resistor(W, 17, 21, 'h', bands('1 0 2 gold'));                 // R_L 1 kΩ: brown black red gold
      jumper(21, 'j', 21, 'bn', BLK, W);
      partLabel(W, X(11), 'd', 'R1 560 Ω'); partLabel(W, X(11.5), 'c', 'D1 15 V', -15);
      partLabel(W, X(13) - 30, 'e', 'Q1', CY - ROW.e + 5, 'end');
      if (WK === 1) { partLabel(W, X(17.5), 'd', 'R2 10 kΩ'); partLabel(W, X(19), 'h', 'RL2 100 Ω', 29); }
      else partLabel(W, X(19), 'h', 'RL 1 kΩ');

      // ── meters (and the decade box) below the board ──
      const L = el('g', {}, bb);
      const m2 = meter(200, 880, 'M2', 'DC mA', 'A', 'top');
      M.M2 = m2.lcd;
      lead(`M ${m2.red.x},${m2.red.y} C ${m2.red.x},850 ${X(2)},850 ${pt(2, 'bp')}`, RED, L, 4); tip(X(2), ROW.bp, L);
      let toLoad;
      if (WK === 1) {
        const D = decadeBox(380, 880); M.dials = D.setDials;
        lead(`M ${m2.com.x},${m2.com.y} C ${m2.com.x},862 ${D.t1.x},862 ${D.t1.x},${D.t1.y}`, BLK, L, 4);
        M.dLead = el('g', {}, bb);
        lead(`M ${D.t2.x},${D.t2.y} C ${D.t2.x},800 ${X(17)},790 ${pt(17, 'j')}`, BLK, M.dLead, 4); tip(X(17), ROW.j, M.dLead);
        M.dLoose = el('g', {}, bb);
        lead(`M ${D.t2.x},${D.t2.y} C ${D.t2.x},860 ${D.t2.x + 10},862 ${D.t2.x + 30},866`, BLK, M.dLoose, 4);
        el('text', { x: D.t2.x + 36, y: 870, 'font-size': 12, style: 'fill: var(--colour-label)' }, M.dLoose, 'unplugged');
        toLoad = [[`M ${m2.com.x},${m2.com.y} C ${m2.com.x},862 ${D.t1.x},862 ${D.t1.x},${D.t1.y}`], [`M ${D.t2.x},${D.t2.y} C ${D.t2.x},800 ${X(17)},790 ${pt(17, 'j')}`]];
        const m3 = meter(620, 880, 'M3', 'AC V', 'V', 'top'); M.M3 = m3.lcd;
        lead(`M ${m3.red.x},${m3.red.y} C ${m3.red.x},850 ${X(13)},850 ${pt(13, 'bp')}`, RED, L, 4); tip(X(13), ROW.bp, L);
        lead(`M ${m3.com.x},${m3.com.y} C ${m3.com.x},850 ${X(14)},850 ${pt(14, 'bn')}`, BLK, L, 4); tip(X(14), ROW.bn, L);
        const m1 = meter(810, 880, 'M1', 'DC V', 'V', 'top'); M.M1 = m1.lcd;
        lead(`M ${m1.red.x},${m1.red.y} C ${m1.red.x},850 ${X(19)},850 ${pt(19, 'bp')}`, RED, L, 4); tip(X(19), ROW.bp, L);
        lead(`M ${m1.com.x},${m1.com.y} C ${m1.com.x},850 ${X(20)},850 ${pt(20, 'bn')}`, BLK, L, 4); tip(X(20), ROW.bn, L);
        el('text', { x: m3.red.x - 20, y: 1046, 'font-size': 12, style: 'fill: var(--colour-label)' }, bb, 'M3 on AC: the ripple only');
      } else {
        const p = `M ${m2.com.x},${m2.com.y} C ${m2.com.x},830 ${X(17)},800 ${pt(17, 'j')}`;
        lead(p, BLK, L, 4); tip(X(17), ROW.j, L);
        toLoad = [[p]];
        // a voltmeter on each test point, COM on 0 V: TP1 (C1 +, top rail col 7) and TP2 (Q1's base, col 13 row a) above the
        // board between the scopes; TP3 (the output rail) below it, where Week 1's M1 sits
        const v1 = meter(405, 22, 'TP1 · C1', 'DC V', 'V', 'bottom'), v2 = meter(600, 22, 'TP2 · base', 'DC V', 'V', 'bottom');
        lead(`M ${v1.red.x},${v1.red.y} C ${v1.red.x},${v1.red.y + 60} ${X(7)},${ROW.tp - 60} ${pt(7, 'tp')}`, RED, L, 4); tip(X(7), ROW.tp, L);
        lead(`M ${v1.com.x},${v1.com.y} C ${v1.com.x},${v1.com.y + 60} ${X(11)},${ROW.tn - 70} ${pt(11, 'tn')}`, BLK, L, 4); tip(X(11), ROW.tn, L);
        lead(`M ${v2.red.x},${v2.red.y} C ${v2.red.x},${v2.red.y + 90} ${X(13)},${ROW.a - 90} ${pt(13, 'a')}`, RED, L, 4); tip(X(13), ROW.a, L);
        lead(`M ${v2.com.x},${v2.com.y} C ${v2.com.x},${v2.com.y + 60} ${X(15)},${ROW.tn - 60} ${pt(15, 'tn')}`, BLK, L, 4); tip(X(15), ROW.tn, L);
        const v3 = meter(810, 880, 'TP3 · output', 'DC V', 'V', 'top');
        lead(`M ${v3.red.x},${v3.red.y} C ${v3.red.x},850 ${X(19)},850 ${pt(19, 'bp')}`, RED, L, 4); tip(X(19), ROW.bp, L);
        lead(`M ${v3.com.x},${v3.com.y} C ${v3.com.x},850 ${X(20)},850 ${pt(20, 'bn')}`, BLK, L, 4); tip(X(20), ROW.bn, L);
        M.TP = [v1.lcd, v2.lcd, v3.lcd];
      }

      // ── scope probes: CH1 on the unregulated rail (C1), CH2 on the output ──
      const SG = el('g', {}, bb);
      miniScope(SG, 230, 22, 0, X(8), ROW.tp, 0);
      miniScope(SG, WK === 2 ? 820 : 640, 22, 1, X(16), ROW.a, 60);

      // ── conventional current ──
      const sw = [`M ${pt(14, 'tp')} L ${pt(14, 'a')} L ${pt(14, 'e')} L ${X(14.5)},${ROW.e + 40} L ${pt(15, 'e')} L ${pt(15, 'b')}`];
      addFlow('in', [[M.redPath, RED], [`M ${pt(1, 'tp')} L ${pt(14, 'tp')}`, RED]]);
      addFlow('r1', [[`M ${pt(9, 'tp')} L ${pt(9, 'a')} L ${pt(9, 'd')} L ${pt(13, 'd')}`]], 0.01);
      addFlow('zener', [[`M ${pt(13, 'd')} L ${pt(13, 'c')} L ${pt(10, 'c')} L ${pt(10, 'a')} L ${pt(10, 'tn')}`]], 0.01);
      addFlow('base', [[`M ${pt(13, 'd')} L ${pt(13, 'e')}`]], 0.01);
      addFlow('ce', [sw, [`M ${pt(15, 'b')} Q ${(X(15) + X(16)) / 2},${ROW.b - 22} ${pt(16, 'b')}`]]);
      addFlow('out', [[`M ${pt(16, 'b')} L ${pt(16, 'e')} L ${pt(16, 'f')} L ${pt(16, 'j')} L ${pt(16, 'bp')}`]]);   // the load's share: R2 (Week 1) leaves at 16b
      addFlow('load', [[`M ${pt(16, 'bp')} L ${pt(2, 'bp')}`, RED], [`M ${pt(2, 'bp')} C ${X(2)},850 ${m2.red.x},850 ${m2.red.x},${m2.red.y}`], ...toLoad,
        [`M ${pt(17, 'j')} L ${pt(17, 'h')} L ${pt(21, 'h')} L ${pt(21, 'j')} L ${pt(21, 'bn')}`], [`M ${pt(21, 'bn')} L ${pt(22, 'bn')}`, NEG], [edgePathUp()]]);
      if (WK === 1) addFlow('r2', [[`M ${pt(16, 'b')} L ${pt(16, 'd')} L ${pt(19, 'd')} L ${pt(19, 'a')} L ${pt(19, 'tn')}`]], 0.01);
      addFlow('ret', [[`M ${pt(22, 'tn')} L ${pt(1, 'tn')}`, NEG], [`M ${pt(1, 'tn')} C ${X(1) - 30},${ROW.tn} ${mod.blk.x + 30},${mod.blk.y} ${mod.blk.x},${mod.blk.y}`, NEG]]);
    }

    // ═══════════════════ CIRCUIT DIAGRAM ═══════════════════
    function faultMark(x, y, s) {
      if (WK !== 2 || hidden || key === 'none') return;
      el('circle', { cx: x, cy: y, r: 13, fill: 'none', style: 'stroke: var(--colour-red)', 'stroke-width': 3 }, sch);
      txt(x, y - 18, 'ckt-value', s, 'middle', { style: 'fill: var(--colour-red)' });
    }
    function drawSchematic() {
      sch.replaceChildren();
      const T = 40, B = 480, YR = T + (B - T) * 0.52, YZ = T + (B - T) * 0.76, YM = (T + B) / 2;                // R1 row, zener centre, middle of the right-hand columns
      const XC = schModule(T, B, 'C1', '1000 µF');
      const QX = 400, xo = WK === 1 ? 480 : 470;
      wire(`${XC},${T} ${QX - 34},${T}`); wire(`${XC},${B} ${xo},${B}`);
      dot(290, T); wire(`290,${T} 290,${YR} 300,${YR}`); hres(340, YR); wire(`380,${YR} ${QX},${YR}`);
      txt(340, YR - 20, 'ckt-r-label', 'R1'); txt(340, YR + 34, 'ckt-value', '560 Ω');
      npnFlat(QX, T); wire(`${QX},${T + 31} ${QX},${YR}`); dot(QX, YR);
      txt(QX, -2, 'ckt-bjt-label', 'Q1');
      wire(`${QX},${YR} ${QX},${YZ - 25}`); shape('zener-up', QX, YZ); wire(`${QX},${YZ + 25} ${QX},${B}`); dot(QX, B);
      txt(QX - 20, YZ, 'ckt-diode-label', 'D1', 'end'); txt(QX - 20, YZ + 18, 'ckt-value', '15 V', 'end');
      wire(`${QX + 34},${T} ${xo},${T}`);
      // scope probes: CH1 on C1 (the unregulated supply), CH2 on the output
      chLabel(XC - 10, T + 28, 0, 'end', '', { box: true, at: [XC, T] }); if (WK === 1) chLabel(xo + 12, T - 14, 1, 'start', '', { box: true, at: [xo, T] });
      else chLabel(510, T + 28, 1, 'middle', '', { box: true, at: [510, T] });   // Week 2: between TP3 and M2, so TP3's ring stays clear
      if (WK === 1) {
        wire(`${xo},${T} ${xo},${YM - 40}`); vres(xo, YM - 40); wire(`${xo},${YM + 40} ${xo},${B}`); dot(xo, T); dot(xo, B);
        txt(xo - 22, YM - 5, 'ckt-r-label', 'R2', 'end'); txt(xo - 22, YM + 15, 'ckt-value', '10 kΩ', 'end');
        const xm1 = 550, xm2 = 630, xr = 700;
        wire(`${xo},${T} ${xm2 - 20},${T}`); wire(`${xm2 + 20},${T} ${xr},${T}`); wire(`${xo},${B} ${xr},${B}`);
        wire(`${xm1},${T} ${xm1},${YM - 20}`); wire(`${xm1},${YM + 20} ${xm1},${B}`); dot(xm1, T); dot(xm1, B);
        meterSym(xm1, YM, 'V', 'M1', xm1 + 26, YM + 5); meterSym(xm2, T, 'A', 'M2', xm2, T - 28, 'middle');
        schLoad(xr, T, B, key);
        tag(40, B + 40, `<span class="v">C1</span> = ${n2(S.vcDC)} V`, 'left', 160);
        tag(210, B + 40, `<span class="v">M1</span> = ${n2(S.voDC)} V`, 'left', 160);
        tag(380, B + 40, `<span class="i">M2</span> = ${mA(S.ilDC)} mA`, 'left', 170);
        tag(560, B + 40, `<span class="v">M3</span> = ${n2(S.voRMS)} V AC`, 'left', 180);
      } else {
        const xm2 = 565, xr = 630;
        wire(`${xo},${T} ${xm2 - 20},${T}`); wire(`${xm2 + 20},${T} ${xr},${T} ${xr},${YM - 40}`); vres(xr, YM - 40); wire(`${xr},${YM + 40} ${xr},${B} ${xo},${B}`);
        meterSym(xm2, T, 'A', 'M2', xm2, T + 44, 'middle');                // name below: TP3's label is above
        txt(xr + 22, YM - 5, 'ckt-r-label', 'RL', 'start'); txt(xr + 22, YM + 15, 'ckt-value', '1 kΩ', 'start');
        // test points, each with its own voltmeter on the board
        [[1, 270, T, 'start', -6, -12], [2, QX, YR, 'start', 12, -8], [3, xo, T, 'start', 6, -10]].forEach(([n, x, y, an, dx, dy]) => {
          el('circle', { cx: x, cy: y, r: 8, fill: 'none', style: 'stroke: var(--colour-voltage-label)', 'stroke-width': 2.5 }, sch);
          txt(x + dx, y + dy, 'ckt-tp', 'TP' + n, an);
        });
        const fm = { r1open: [340, YR, 'open'], d1open: [QX, YZ, 'open'], d1short: [QX, YZ, 'short'], q1open: [QX, T + 5, 'open'], q1ce: [QX, T + 5, 'C–E short'], rlopen: [xr, YM, 'open'], c1open: [XC, (T + B) / 2, 'dried out'] }[key];
        if (fm) faultMark(...fm);
        [1, 2, 3].forEach(n => tag(20 + (n - 1) * 165, B + 40, `<span class="v">TP${n}</span> = ${n2(tpVolts(S, n))} V`, 'left', 155));
        tag(515, B + 40, `<span class="i">M2</span> = ${mA(S.ilDC)} mA`, 'left', 165);
      }
      fitSch();
    }

    // ═══════════════════ SCOPE ═══════════════════
    let cpl = 'dc';
    function setScopeChans() {
      const ac = cpl === 'ac', base = ac ? { vdiv: 0.5, zero: 4, mark: 'avg' } : { vdiv: 5, zero: 8, mark: '0' };
      SCOPE.chans = [
        { name: 'CH1', short: 'C1', col: CH_COL[0][0], lc: CH_COL[0][1], label: 'C1 (unregulated)', ...base, vtext: `${base.vdiv} V/div ${cpl.toUpperCase()}`, f: t => at(S.vc, t) - (ac ? S.vcDC : 0) },
        { name: 'CH2', short: 'output', col: CH_COL[1][0], lc: CH_COL[1][1], label: 'output', ...base, vtext: `${base.vdiv} V/div ${cpl.toUpperCase()}`, f: t => at(S.vo, t) - (ac ? S.voDC : 0) }
      ];
      SCOPE.minis.forEach(m => m.ch = SCOPE.chans[m.k]);                 // each mini keeps its own channel
    }
    function scopeText() {
      const s = S;
      let h = `<span class="ch1">CH1</span> C1: ${n2(s.vcMax)} V at the top, ${s.vcRpp < 0.02 ? 'steady: nothing is drawing from C1' : `falling to ${n2(s.vcMin)} V before the next half cycle tops it up: ${n2(s.vcRpp)} V p-p ripple at 100 Hz`}<br>`;
      h += `<span class="ch2">CH2</span> output: ${s.voMax < 0.05 ? '0 V' : s.voRpp < 0.01 ? `steady at ${n2(s.voDC)} V` : `${n2(s.voMax)} V to ${n2(s.voMin)} V, ${n2(s.voRpp)} V p-p (${(s.voRpp / Math.max(s.vcRpp, 1e-9) * 100).toFixed(s.voRpp / s.vcRpp < 0.1 ? 1 : 0)} % of C1's ripple)`}<br>`;
      h += `<span class="warn">${cpl === 'dc' ? 'DC coupling shows the whole voltage from 0 V. Switch to AC (0.5 V/div) to zoom in on the ripple and compare C1 with the output.'
        : 'AC coupling removes the steady DC part, so each trace is centred on its own average and only the ripple is left, ten times magnified.'}</span>`;
      document.getElementById('scopeRead').innerHTML = h;
    }

    // ═══════════════════ READINGS TABLE ═══════════════════
    const visited = new Set();
    function drawTable() {
      let h;
      if (WK === 1) {
        h = '<tr><th>R<sub>L1</sub></th><th>R<sub>L</sub> total</th><th>C1 (V DC)</th><th>Q1 base (V)</th><th>M1 (V DC)</th><th>M2 (mA)</th><th>M3 (V AC)</th></tr>';
        SETTINGS.forEach(r => {
          const s = visited.has(r) ? simulate(r) : null, c = v => s ? `<td>${v(s)}</td>` : '<td>–</td>';
          h += `<tr${r === key ? ' class="now"' : ''}><td>${isFinite(r) ? r + ' Ω' : 'no load'}</td><td>${isFinite(r) ? (r + RL2) + ' Ω' : '–'}</td>`
            + c(s => n2(s.vcDC)) + c(s => n2(s.vbDC)) + c(s => n2(s.voDC)) + c(s => mA(s.ilDC)) + c(s => n2(s.voRMS)) + '</tr>';
        });
      } else {
        h = '<tr><th>Fault</th><th>TP1 C1 (V)</th><th>TP2 base (V)</th><th>TP3 output (V)</th><th>M2 (mA)</th><th>Output ripple (V AC)</th></tr>';
        SETTINGS.forEach(f => {
          const s = visited.has(f) ? simulate(f) : null, c = v => s ? `<td>${v(s)}</td>` : '<td>–</td>';
          h += `<tr${f === key && !hidden ? ' class="now"' : ''}><td>${FAULT_NAME[f]}</td>` + c(s => n2(s.vcDC)) + c(s => n2(s.vbDC)) + c(s => n2(s.voDC)) + c(s => mA(s.ilDC)) + c(s => n2(s.voRMS)) + '</tr>';
        });
      }
      document.getElementById('readTable').innerHTML = h;
    }
    document.getElementById('fillBtn').addEventListener('click', () => { SETTINGS.forEach(k => visited.add(k)); drawTable(); });

    // ═══════════════════ WORKED CALCULATIONS ═══════════════════
    function normalSteps(s, RL, rlTxt, startN = 1) {
      const vin = r2(s.vcDC), vce = r2(vin - 14.4), irl = isFinite(RL) ? 14.4 / RL : 0, ir1 = (vin - 15) / R1;
      let n = startN, h = '';
      h += step(n++, `${V('V<sub>in(unreg)</sub>')} = C1's average (CH1, or ${WK === 1 ? 'M1 across RED and BLACK' : 'the TP1 meter'}) = ${res(n2(vin) + ' V')}`, 'simulator');
      h += step(n++, `${V('V<sub>B(Q1)</sub>')} = ${V('V<sub>D1</sub>')} = ${res('15 V')}`, `simulator: ${n2(s.vbDC)} V`);
      h += step(n++, `${V('V<sub>out</sub>')} = ${V('V<sub>B(Q1)</sub>')} − 0.6 V = 15 V − 0.6 V = ${res('14.4 V')}`, `meter: ${WK === 1 ? 'M1' : 'TP3'} = ${n2(s.voDC)} V`);
      h += isFinite(RL) ? step(n++, `${I('I<sub>RL</sub>')} = ${frac(V('V<sub>out</sub>'), R('R<sub>L</sub>'))} = ${frac('14.4 V', RL + ' Ω')} = ${res(mA(irl) + ' mA')}${rlTxt}`, `meter: M2 = ${mA(s.ilDC)} mA`)
        : step(n++, `No load: ${I('I<sub>RL</sub>')} = 0 (M2 = ${mA(s.ilDC)} mA)`);
      if (WK === 1) h += step(n++, `${I('I<sub>R2</sub>')} = ${frac('14.4 V', '10 kΩ')} = ${res('1.44 mA')}, so Q1's emitter carries ${I('I<sub>RL</sub>')} + ${I('I<sub>R2</sub>')} = ${res(mA(irl + 0.00144) + ' mA')}`, `simulator: ${mA(s.ieDC)} mA`);
      h += step(n++, `${V('V<sub>CE(Q1)</sub>')} = ${V('V<sub>in</sub>')} − ${V('V<sub>out</sub>')} = ${n2(vin)} V − 14.4 V = ${res(n2(vce) + ' V')}`, `simulator: ${n2(s.vcDC - s.voDC)} V`);
      h += step(n++, `${Pw('P<sub>Q1</sub>')} = ${V('V<sub>CE(Q1)</sub>')} × ${I('I<sub>RL</sub>')} = ${n2(vce)} V × ${mA(irl)} mA = ${res((vce * irl * 1000).toFixed(0) + ' mW')}`);
      h += step(n++, `${I('I<sub>R1</sub>')} = ${frac(V('V<sub>in</sub>') + ' − ' + V('V<sub>D1</sub>'), R('R1'))} = ${frac(n2(vin) + ' V − 15 V', '560 Ω')} = ${res(mA(ir1) + ' mA')}; with base current ignored, ${I('I<sub>D1</sub>')} = ${I('I<sub>R1</sub>')} = ${res(mA(ir1) + ' mA')}`, `simulator: I<sub>D1</sub> = ${mA(s.izDC)} mA`);
      return { h, n };
    }
    function loadRegStep(n) {
      const nl = simulate(Infinity);
      if (!isFinite(key)) return step(n, `Load regulation needs two readings: M1 with no load (${n2(nl.voDC)} V, this one) and M1 with a load. Choose a decade-box setting to see it worked out.`);
      const vnl = r2(nl.voDC), vfl = r2(S.voDC), lr = ((vnl - vfl) / vfl * 100).toFixed(1);
      return step(n, `Load regulation, from no load to this load: ${frac(V('V<sub>NL</sub>') + ' − ' + V('V<sub>FL</sub>'), V('V<sub>FL</sub>'))} × 100 = ${frac(n2(vnl) + ' V − ' + n2(vfl) + ' V', n2(vfl) + ' V')} × 100 = ${res(lr + ' %')}`, 'M1 readings');
    }
    const FAULT_WHY = {
      r1open: `<b>R1 open.</b> Nothing feeds Q1's base or D1, so the base sits at 0 V and Q1 is off: no output, no load current. C1 has nothing drawing from it, so it sits at its peak with no ripple. Clue: TP2 at 0 V with TP1 healthy points at the base feed (R1), not at D1.`,
      d1open: `<b>D1 open.</b> Nothing holds the base at 15 V. R1 pushes base current into Q1 until R1 drops just enough to supply I<sub>B</sub>, so the base rises to within a few volts of C1. The output is high and unregulated, and C1's ripple comes straight through (compare CH1 and CH2 on AC).`,
      d1short: `<b>D1 shorted.</b> The base is held at 0 V, so Q1 is off and the output is 0 V. Same output as R1 open, but TP1 tells them apart: R1 now has all of C1's voltage across it (I<sub>R1</sub> ≈ ${mA(simulate('d1short').ir1DC)} mA, about ${(simulate('d1short').ir1DC ** 2 * R1).toFixed(1)} W), so C1 shows ripple and R1 runs hot.`,
      q1open: `<b>Q1 open.</b> The reference is fine (TP2 still 15 V) but nothing passes current to the output: TP3 0 V, M2 0. A good TP2 with a dead TP3 points at Q1 (or the wiring between them).`,
      q1ce: `<b>Q1 collector–emitter shorted.</b> C1 connects straight to the output: TP3 = TP1, with the ripple on it. The giveaway is TP2 (15 V) <i>below</i> TP3: the base–emitter junction is reverse biased, which never happens in a working emitter follower.`,
      rlopen: `<b>RL open.</b> M2 reads 0. The output reads a little high (${n2(simulate('rlopen').voDC)} V): with almost no emitter current, Q1's V<sub>BE</sub> is smaller than 0.6 V. Check the load (and its connections) with the power off, out of circuit.`,
      c1open: `<b>C1 dried out.</b> The module now gives raw 100 Hz full-wave pulses (CH1). Whenever a pulse falls below about 15 V, D1 stops conducting and the output follows it down, so CH2 has deep dips. The DC meters read lower than normal and the output ripple is huge: look at the scope, not just the meters.`
    };
    function drawWorking() {
      const s = S;
      let h = '';
      if (WK === 1) {
        const RL = isFinite(key) ? key + RL2 : Infinity, rlTxt = isFinite(key) ? ` (R<sub>L</sub> = ${key} Ω + 100 Ω = ${RL} Ω)` : '';
        const w = normalSteps(s, RL, rlTxt);
        h += w.h + loadRegStep(w.n);
        h += note(`D1 sets Q1's base at 15 V and Q1 (an <b>emitter follower</b>) copies it, 0.6 V lower, at the output. Q1 supplies the load current, so D1 only has to supply Q1's small base current: that is why a 15 V zener fed through 560 Ω can run a 140 mA load.
          The cost: I<sub>B</sub> = I<sub>E</sub> ÷ β comes out of R1's current, so D1 gets less as the load rises (at this load D1 carries ${mA(s.izDC)} mA, down from ${mA(simulate(Infinity).izDC)} mA with no load). This is <b>open loop</b>: nothing measures the output, so V<sub>BE</sub> creeping up with current pulls the output down a little. Step through the decade box and watch M1.`);
      } else {
        const ns = simulate('none'), w = normalSteps(ns, RLW2, ' (R<sub>L</sub> = 1 kΩ)');
        h += `<h4>What it should read (no fault)</h4>` + w.h;
        if (key !== 'none') {
          h += `<h4>${hidden ? 'This mystery fault' : FAULT_NAME[key]}: what the meters read</h4>`;
          h += step('TP1', `C1 = ${res(n2(s.vcDC) + ' V')} (should be ${n2(ns.vcDC)} V)`) + step('TP2', `Q1 base = ${res(n2(s.vbDC) + ' V')} (should be ${n2(ns.vbDC)} V)`)
            + step('TP3', `output = ${res(n2(s.voDC) + ' V')} (should be ${n2(ns.voDC)} V)`) + step('M2', `${res(mA(s.ilDC) + ' mA')} (should be ${mA(ns.ilDC)} mA)`)
            + step('CH2', `output ripple ${res(n2(s.voRpp) + ' V p-p')} (should be ${n2(ns.voRpp)} V p-p)`);
          h += hidden ? note('Compare each reading with what it should be, work out which part explains them all, then pick it from the list under the fault buttons.') : note(FAULT_WHY[key]);
        }
      }
      document.getElementById('working').innerHTML = h;
    }

    // ═══════════════════ INTRO ═══════════════════
    document.getElementById('intro').innerHTML = WK === 1
      ? `<p><b>A zener-referenced series regulator</b> (Figure 1). The unregulated P/S module (a W04 bridge and C1) feeds Q1's collector. R1 and the 15 V zener D1 hold Q1's base at 15 V, and Q1, an emitter follower, gives about 14.4 V at its emitter. R2 (10 kΩ) keeps a small load on the output. <b>M1</b> reads the output and <b>M2</b> the load current through R<sub>L1</sub> (the decade box) and R<sub>L2</sub> (100 Ω).</p>
         <p>Start with the decade box on <b>2.4 kΩ</b>, as the sheet asks, then step it down to 0 Ω. M1 falls only slightly while M2 rises tenfold: compare this with the unregulated module on its own. On AC, the scope shows how little of C1's ripple (CH1) gets through to the output (CH2).</p>`
      : `<p><b>Fault-finding the series regulator</b> (Figure 1): the same regulator as Week 1 with a fixed 1 kΩ load and <b>M2</b> in series with it. A voltmeter sits on each test point, with its COM lead on 0 V: <b>TP1</b> (C1, the unregulated supply), <b>TP2</b> (Q1's base, the reference) and <b>TP3</b> (the output).</p>
         <p>Learn the healthy readings first, then put in a fault and see which readings change. <b>Mystery fault</b> hides which part has failed: measure, decide, then check your answer. Every fault you visit is added to the readings table.</p>`;

    // ═══════════════════ CONTROLS ═══════════════════
    let setSeg, setScopeSeg;
    function refresh() {
      S = simulate(key);
      if (!hidden) visited.add(key);
      if (WK === 1) {
        setSeg(key); M.dials(key);
        M.dLead.style.display = isFinite(key) ? '' : 'none'; M.dLoose.style.display = isFinite(key) ? 'none' : '';
        M.M1.textContent = n2(S.voDC); M.M2.textContent = mA(S.ilDC); M.M3.textContent = n2(S.voRMS);
      } else {
        setSeg(hidden ? '' : key);
        M.TP.forEach((t, k) => t.textContent = n2(tpVolts(S, k + 1))); M.M2.textContent = mA(S.ilDC);
        document.getElementById('mysteryRow').hidden = !hidden;
      }
      setScopeChans(); scopeSetup(); scopeText(); drawSchematic(); drawWorking(); drawTable();
    }
    if (WK === 1) setSeg = segButtons('segLoad', SETTINGS.map(r => [r, isFinite(r) ? (r >= 1000 ? r / 1000 + ' kΩ' : r + ' Ω') : 'No load']), r => { key = r; refresh(); });
    else {
      setSeg = segButtons('segFault', SETTINGS.map(f => [f, FAULT_NAME[f]]), f => { key = f; hidden = false; document.getElementById('guessResult').innerHTML = ''; refresh(); });
      const sel = document.getElementById('guess');
      SETTINGS.filter(f => f !== 'none').forEach(f => { const o = document.createElement('option'); o.value = f; o.textContent = FAULT_NAME[f]; sel.appendChild(o); });
      document.getElementById('mysteryBtn').addEventListener('click', () => {
        const pool = SETTINGS.filter(f => f !== 'none' && f !== key);
        key = pool[Math.floor(Math.random() * pool.length)]; hidden = true; sel.value = '';
        document.getElementById('guessResult').innerHTML = ''; refresh();
      });
      document.getElementById('checkBtn').addEventListener('click', () => {
        const g = sel.value, out = document.getElementById('guessResult');
        if (!g) { out.innerHTML = 'Pick a fault from the list first.'; return; }
        if (g === key) { out.innerHTML = `<span class="ok">Correct: ${FAULT_NAME[key]}.</span> ${FAULT_WHY[key]}`; hidden = false; refresh(); }
        else out.innerHTML = `<span class="no">Not ${FAULT_NAME[g]}.</span> With that fault the readings would be different. Check each test point against its healthy value again.`;
      });
      document.getElementById('revealBtn').addEventListener('click', () => {
        document.getElementById('guessResult').innerHTML = `It was <b>${FAULT_NAME[key]}</b>. ${FAULT_WHY[key]}`; hidden = false; refresh();
      });
    }
    setScopeSeg = segButtons('segScope', [['dc', 'DC · 5 V/div'], ['ac', 'AC · 0.5 V/div']], c => { cpl = c; setScopeSeg(c); setScopeChans(); scopeSetup(); scopeText(); });
    setScopeSeg('dc');

    // ═══════════════════ START ═══════════════════
    setScopeChans();
    buildBoard();
    buildScope();
    ANIM.show = t => ({ in: at(S.iin, t), r1: at(S.ir1, t), zener: at(S.iz, t), base: at(S.ie, t) / (BETA + 1), ce: at(S.ie, t), out: at(S.il, t), load: at(S.il, t), r2: at(S.ir2, t), ret: at(S.iin, t) });
    refresh();
    startAnim();
