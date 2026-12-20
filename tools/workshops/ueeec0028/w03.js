    // ════════════════════════════════════════════════════════════════════
    // WEEK 3 — series regulator with a BJT error amplifier (tools/workshops/ueeec0028/w03.js)
    // Figure 1 has no values: every value here is ASSUMED (see the page's header comment).
    // ════════════════════════════════════════════════════════════════════
    const C1 = 1000e-6, C2 = 100e-6, C3 = 100e-6, R1 = 470, R2 = 470, R4 = 1000, R5 = 470, R6 = 2700, RV1 = 1000, R7 = 2700, R8 = 4700, RL2 = 100;
    const BETA = 80, IS2 = 2e-14, RMETER = 1e7;
    const izZD = zenerI(5.6, 3);                                          // ZD: 5.6 V (BZX79-C5V6-like)
    const RTOT = R6 + RV1 + R7;
    const SETTINGS = [Infinity, 2000, 1000, 500, 300, 200, 100, 50, 0];
    let rl1 = 500, wiper = 50;                                            // wiper: % of RV1 from its bottom (R7) end

    // the regulator with C1 at vc. C2 and C3 hold their nodes steady (ctx.vm = R1/R2 midpoint, ctx.vx = R4/R5 midpoint),
    // so within one cycle those two are constants set from the DC solution.
    function stage(vc, RL, kdiv, ctx) {
      const G = (isFinite(RL) ? 1 / RL : 0) + 1 / RTOT + 1 / RMETER;
      const o = { vo: 0, vb1: 0, vb2: 0, ve2: 0, ic2: 0, ie1: 0, il: 0, ir2: 0, ir5: 0, iin: 0, sat: false };
      if (vc < 0.01) return o;
      const ic2Of = v => IS2 * (Math.exp(Math.min(40, v / VT)) - 1);
      const ve2Of = vb2 => bisect(ve => (ctx.vx - ve) / R5 + ic2Of(vb2 - ve) - izZD(ve), 0, Math.max(ctx.vx, vb2), 40);
      const resid = vo => {
        const ie1 = vo * G, vb1 = vo + vbeOf(ie1), vb2 = vo * kdiv, ve2 = ve2Of(vb2);
        return (ctx.vm - vb1) / R2 - ie1 / (BETA + 1) - ic2Of(vb2 - ve2);
      };
      const top = Math.max(0, Math.min(vc, ctx.vm) - 0.9);
      o.vo = resid(0) <= 0 ? 0 : resid(top) > 0 ? top : bisect(resid, 0, top, 40);
      o.sat = resid(top) > 0;
      o.ie1 = o.vo * G; o.vb1 = o.vo + vbeOf(o.ie1); o.vb2 = o.vo * kdiv; o.ve2 = ve2Of(o.vb2);
      o.ic2 = ic2Of(o.vb2 - o.ve2); o.ir2 = (ctx.vm - o.vb1) / R2; o.ir5 = (ctx.vx - o.ve2) / R5;
      o.il = isFinite(RL) ? o.vo / RL : 0;
      o.iin = (vc - ctx.vm) / R1 + (vc - ctx.vx) / R4 + vc / R8 + o.ie1 * BETA / (BETA + 1);
      return o;
    }
    const kOf = w => (R7 + RV1 * w / 100) / RTOT;
    const CACHE = new Map();
    function simulate(r, w) {
      const ck = r + '|' + w;
      if (CACHE.has(ck)) return CACHE.get(ck);
      const RL = isFinite(r) ? r + RL2 : Infinity, k = kOf(w);
      let ctx = { vm: 19, vx: 12 }, cyc, A;
      for (let pass = 0; pass < 3; pass++) {                              // C2 / C3 node voltages from the DC solution
        cyc = moduleCycle(C1, v => stage(v, RL, k, ctx).iin, 1000, 30, 0.04);
        const o = stage(cyc.vcDC, RL, k, ctx);
        ctx = { vm: cyc.vcDC - R1 * Math.max(0, (cyc.vcDC - o.vb1) / (R1 + R2)), vx: (cyc.vcDC * R5 + o.ve2 * R4) / (R4 + R5) };
      }
      const N = cyc.vc.length; A = {};
      ['vo', 'vb1', 'vb2', 've2', 'ic2', 'ie1', 'il', 'ir2', 'ir5', 'iin'].forEach(n => A[n] = new Float64Array(N));
      let sat = false;
      for (let j = 0; j < N; j++) { const o = stage(cyc.vc[j], RL, k, ctx); for (const n in A) A[n][j] = o[n]; if (o.sat) sat = true; }
      const so = stats(A.vo);
      const s = { ...cyc, ...A, ctx, sat, r, w, RL, voDC: so.avg, voRMS: so.rms, voRpp: so.pp, voMax: so.max, voMin: so.min };
      ['vb1', 'vb2', 've2', 'ic2', 'ie1', 'il', 'ir2', 'ir5', 'iin'].forEach(n => s[n + 'DC'] = stats(A[n]).avg);
      // C2 / C3 voltages for the charge gauges: their DC value plus the small ripple their capacitor current makes
      // (the current's average is removed, so each ends the cycle where it started)
      const ripple = (vdc, i, C) => {
        const v = new Float64Array(N), avg = stats(i).avg, dt = PER / N; let x = 0;
        for (let j = 0; j < N; j++) { x += (i[j] - avg) * dt / C; v[j] = x; }
        const m = stats(v).avg; for (let j = 0; j < N; j++) v[j] += vdc - m;
        return v;
      };
      const i2 = new Float64Array(N), i3 = new Float64Array(N);
      for (let j = 0; j < N; j++) { i2[j] = (cyc.vc[j] - ctx.vm) / R1 - A.ir2[j]; i3[j] = (cyc.vc[j] - ctx.vx) / R4 - A.ir5[j]; }
      s.vC2 = ripple(ctx.vm, i2, C2); s.vC3 = ripple(ctx.vx, i3, C3); s.iC2 = i2; s.iC3 = i3;
      s.vFull = stats(cyc.vc).max;                                        // the gauges are full at C1's peak
      CACHE.set(ck, s);
      return s;
    }
    let S = simulate(rl1, wiper);

    // ═══════════════════ THE BREADBOARD ═══════════════════
    // Upper half: R8 row b 2 → 5 (2 → + rail, 5 → 0 V); R1 row c 2 → 7 (fed from col 2); C2 + col 7, − col 8 (row e, 8 → 0 V);
    // R2 row b 7 → 13; Q2 BC548 legs row d E 9, B 10, C 11 (flat face away), C → Q1 base (11e → 13d).
    // Q1 TIP31C across the channel, legs row e B 13, C 14 (→ + rail), E 15 → output strip col 16 (both halves, output rail).
    // Divider: R6 row c 16 → 19, RV1 legs row e (top 19, wiper 20, bottom 21), R7 row b 21 → 17 (17 → 0 V); wiper → Q2 base
    // by a flying lead (20a → 10a). Lower half: + brought down col 2; R4 row g 2 → 5; C3 + 5, − 4 (row i, 4 → 0 V);
    // R5 row h 5 → 9; ZD row i cathode 9, anode 7 (7 → 0 V); Q2's emitter comes down col 9. Load as Week 1.
    const M = {};
    function buildBoard() {
      drawBreadboard(bb);
      const W = el('g', {}, bb);
      const mod = psModule(15, 190, '1000 µF');
      M.redPath = `M ${mod.red.x},${mod.red.y} C ${mod.red.x + 30},${mod.red.y} ${X(1) - 30},${ROW.tp} ${pt(1, 'tp')}`;
      M.blkPath = `M ${mod.blk.x},${mod.blk.y} C ${mod.blk.x + 30},${mod.blk.y} ${X(1) - 30},${ROW.tn} ${pt(1, 'tn')}`;
      lead(M.redPath, RED, W, 6); lead(M.blkPath, BLK, W, 6); tip(X(1), ROW.tp, W); tip(X(1), ROW.tn, W);
      jumper(2, 'a', 2, 'tp', RED, W); jumper(5, 'a', 5, 'tn', BLK, W);
      resistor(W, 2, 5, 'b', bands('4 7 2 gold'));                        // R8 4k7
      resistor(W, 2, 7, 'c', bands('4 7 1 gold'));                        // R1 470, fed from col 2 (+)
      jumper(8, 'a', 8, 'tn', BLK, W);
      ecapTop(W, 7, 8, 'e', 'C2', 18);
      resistor(W, 7, 13, 'b', bands('4 7 1 gold'));                       // R2 470
      to92(W, [9, 10, 11], 'd', 'BC548', ['E', 'B', 'C']);
      jumper(11, 'e', 13, 'd', GRN, W);                                   // Q2 C → Q1 base
      jumper(9, 'e', 9, 'f', ORG, W);                                     // Q2 E → the zener (lower half)
      jumper(14, 'a', 14, 'tp', RED, W);
      jumper(15, 'b', 16, 'a', RED, W);
      to220(W, [13, 14, 15], 'e', 'TIP31C', ['B', 'C', 'E'], 'down');
      jumper(16, 'e', 16, 'f', RED, W); jumper(16, 'j', 16, 'bp', RED, W);
      resistor(W, 16, 19, 'c', bands('2 7 2 gold'));                      // R6 2k7
      M.pot = trimpot(W, [19, 20, 21], 'e', '');
      resistor(W, 21, 17, 'b', bands('2 7 2 gold'));                      // R7 2k7 (above R6: the divider current never doubles back over a part)
      jumper(17, 'a', 17, 'tn', BLK, W);
      lead(`M ${pt(20, 'a')} C ${X(19)},${ROW.a - 40} ${X(11)},${ROW.a - 40} ${pt(10, 'a')}`, BLU, W, 5); tip(X(20), ROW.a, W); tip(X(10), ROW.a, W);
      // lower half: the zener feed
      jumper(2, 'e', 2, 'f', RED, W);
      resistor(W, 2, 5, 'g', bands('1 0 2 gold'));                        // R4 1k
      ecapTop(W, 5, 4, 'i', 'C3', 18); jumper(4, 'j', 4, 'bn', BLK, W);
      resistor(W, 5, 9, 'h', bands('4 7 1 gold'));                        // R5 470
      glassDiode(W, 7, 9, 'i', 9, '#d98c3a', '#8a5520', '5V6'); jumper(7, 'j', 7, 'bn', BLK, W);
      edgeLink(W);
      cementResistor(W, 17, 21, 'h', '5W 100ΩJ');
      jumper(21, 'j', 21, 'bn', BLK, W);
      [['R8 4k7', 3.5, 'b', -15], ['R1 470', 4.5, 'c'], ['R2 470', 10, 'b', -15], ['R7 2k7', 19, 'b', -15], ['R6 2k7', 17.5, 'c'], ['R4 1k', 3.5, 'g'], ['R5 470', 7, 'h', -15], ['ZD 5V6', 8, 'i'], ['RL2 100 Ω', 19, 'h', 29]]
        .forEach(([s, c, r, dy]) => partLabel(W, X(c), r, s, dy));
      partLabel(W, X(20), 'e', 'RV1 1k', CY - ROW.e + 5, 'middle');         // in the channel, under the trimpot (like Q1)
      partLabel(W, X(13) - 30, 'e', 'Q1', CY - ROW.e + 5, 'end'); partLabel(W, X(11) + 14, 'c', 'Q2', 25, 'start');

      // meters and the decade box (as Week 1)
      const L = el('g', {}, bb);
      const m2 = meter(200, 880, 'M2', 'DC mA', 'A', 'top'); M.M2 = m2.lcd;
      lead(`M ${m2.red.x},${m2.red.y} C ${m2.red.x},850 ${X(2)},850 ${pt(2, 'bp')}`, RED, L, 4); tip(X(2), ROW.bp, L);
      const D = decadeBox(380, 880); M.dials = D.setDials;
      lead(`M ${m2.com.x},${m2.com.y} C ${m2.com.x},862 ${D.t1.x},862 ${D.t1.x},${D.t1.y}`, BLK, L, 4);
      M.dLead = el('g', {}, bb);
      lead(`M ${D.t2.x},${D.t2.y} C ${D.t2.x},800 ${X(17)},790 ${pt(17, 'j')}`, BLK, M.dLead, 4); tip(X(17), ROW.j, M.dLead);
      M.dLoose = el('g', {}, bb);
      lead(`M ${D.t2.x},${D.t2.y} C ${D.t2.x},860 ${D.t2.x + 10},862 ${D.t2.x + 30},866`, BLK, M.dLoose, 4);
      el('text', { x: D.t2.x + 36, y: 870, 'font-size': 12, style: 'fill: var(--colour-label)' }, M.dLoose, 'unplugged');
      const m3 = meter(620, 880, 'M3', 'AC V', 'V', 'top'); M.M3 = m3.lcd;
      lead(`M ${m3.red.x},${m3.red.y} C ${m3.red.x},850 ${X(13)},850 ${pt(13, 'bp')}`, RED, L, 4); tip(X(13), ROW.bp, L);
      lead(`M ${m3.com.x},${m3.com.y} C ${m3.com.x},850 ${X(14)},850 ${pt(14, 'bn')}`, BLK, L, 4); tip(X(14), ROW.bn, L);
      const m1 = meter(810, 880, 'M1', 'DC V', 'V', 'top'); M.M1 = m1.lcd;
      lead(`M ${m1.red.x},${m1.red.y} C ${m1.red.x},850 ${X(19)},850 ${pt(19, 'bp')}`, RED, L, 4); tip(X(19), ROW.bp, L);
      lead(`M ${m1.com.x},${m1.com.y} C ${m1.com.x},850 ${X(20)},850 ${pt(20, 'bn')}`, BLK, L, 4); tip(X(20), ROW.bn, L);

      // C2 and C3 charge gauges, top centre between the two mini scopes
      M.gC2Bb = makeGauge(bb, 465, 95, 1.3, 14); M.gC3Bb = makeGauge(bb, 565, 95, 1.3, 14);
      const SG = el('g', {}, bb);
      miniScope(SG, 230, 22, 0, X(4), ROW.tp, 0);
      miniScope(SG, 640, 22, 1, X(16), ROW.b, 60);

      addFlow('in', [[M.redPath, RED], [`M ${pt(1, 'tp')} L ${pt(14, 'tp')}`, RED]]);
      addFlow('ce', [[`M ${pt(14, 'tp')} L ${pt(14, 'a')} L ${pt(14, 'e')} L ${X(14.5)},${ROW.e + 40} L ${pt(15, 'e')} L ${pt(15, 'b')} L ${pt(16, 'a')} L ${pt(16, 'e')} L ${pt(16, 'f')} L ${pt(16, 'j')} L ${pt(16, 'bp')}`]]);
      // R1 → col 7, then R2 on to Q1's base strip (13); C2 (7 → 8 → 0 V) takes or gives the difference as C1's ripple rises and falls
      addFlow('feed', [[`M ${pt(2, 'tp')} L ${pt(2, 'a')} L ${pt(2, 'c')} L ${pt(7, 'c')}`]], 0.01);
      addFlow('r2', [[`M ${pt(7, 'c')} L ${pt(7, 'b')} L ${pt(13, 'b')} L ${pt(13, 'd')}`]], 0.01);
      addFlow('c2', [[`M ${pt(7, 'c')} L ${pt(7, 'e')} L ${pt(8, 'e')} L ${pt(8, 'a')} L ${pt(8, 'tn')}`]], 0.01);
      FLOWS.c2.minI = 1e-5;                                                  // ripple current: small, so keep it showing as it reverses
      addFlow('b1', [[`M ${pt(13, 'd')} L ${pt(13, 'e')}`]], 0.005);           // what's left after Q2 is Q1's base current
      addFlow('q2', [[`M ${pt(13, 'd')} L ${pt(11, 'e')} L ${pt(11, 'd')} L ${X(10) + 20},${ROW.d - 18} L ${X(10) - 20},${ROW.d - 18} L ${pt(9, 'd')} L ${pt(9, 'e')} L ${pt(9, 'f')} L ${pt(9, 'i')}`]], 0.005);
      addFlow('r8', [[`M ${pt(2, 'b')} L ${pt(5, 'b')} L ${pt(5, 'a')} L ${pt(5, 'tn')}`]], 0.01);   // R8 bleeder
      // R4 → col 5, then R5 to the zener (col 9); C3 (5 → 4 → 0 V) takes the ripple; ZD carries R5's current plus Q2's emitter current
      addFlow('zfeed', [[`M ${pt(2, 'tp')} L ${pt(2, 'a')} L ${pt(2, 'e')} L ${pt(2, 'f')} L ${pt(2, 'g')} L ${pt(5, 'g')} L ${pt(5, 'h')}`]], 0.01);
      addFlow('r5', [[`M ${pt(5, 'h')} L ${pt(9, 'h')} L ${pt(9, 'i')}`]], 0.01);
      addFlow('c3', [[`M ${pt(5, 'h')} L ${pt(5, 'i')} L ${pt(4, 'i')} L ${pt(4, 'j')} L ${pt(4, 'bn')}`]], 0.01);
      FLOWS.c3.minI = 1e-5;
      addFlow('zd', [[`M ${pt(9, 'i')} L ${pt(7, 'i')} L ${pt(7, 'j')} L ${pt(7, 'bn')}`]], 0.01);
      addFlow('div', [[`M ${pt(16, 'a')} L ${pt(16, 'c')} L ${pt(19, 'c')} L ${pt(19, 'e')} ${potTrack(19, 21, 20, 'e')} L ${pt(21, 'b')} L ${pt(17, 'b')} L ${pt(17, 'a')} L ${pt(17, 'tn')}`]], 0.01);
      addFlow('load', [[`M ${pt(16, 'bp')} L ${pt(2, 'bp')}`, RED], [`M ${pt(2, 'bp')} C ${X(2)},850 ${m2.red.x},850 ${m2.red.x},${m2.red.y}`],
        [`M ${m2.com.x},${m2.com.y} C ${m2.com.x},862 ${D.t1.x},862 ${D.t1.x},${D.t1.y}`], [`M ${D.t2.x},${D.t2.y} C ${D.t2.x},800 ${X(17)},790 ${pt(17, 'j')} L ${pt(17, 'h')} L ${pt(21, 'h')} L ${pt(21, 'j')} L ${pt(21, 'bn')}`],
        [`M ${pt(21, 'bn')} L ${pt(22, 'bn')}`, NEG], [edgePathUp()]]);
      addFlow('ret', [[`M ${pt(22, 'tn')} L ${pt(1, 'tn')}`, NEG], [`M ${pt(1, 'tn')} C ${X(1) - 30},${ROW.tn} ${mod.blk.x + 30},${mod.blk.y} ${mod.blk.x},${mod.blk.y}`, NEG]]);
    }
    function setPot() {                                                   // the trimpot's slot follows the wiper
      const a = (-135 + 270 * wiper / 100) * Math.PI / 180, p = M.pot;
      p.knob.setAttribute('x2', (p.cx + Math.sin(a) * p.r).toFixed(1)); p.knob.setAttribute('y2', (p.cy - Math.cos(a) * p.r).toFixed(1));
    }

    // ═══════════════════ CIRCUIT DIAGRAM ═══════════════════
    function drawSchematic() {
      sch.replaceChildren();
      const T = 40, B = 600, k = (B - T) / 330, Y = y => T + (y - T) * k;   // laid out on a 40…370 grid, stretched to fill the panel
      const MID = Y(150), QX = 590, XD = 690, xm1 = 770, xm2 = 850, xr = 920;
      const XC = schModule(T, B, 'C1', '1000 µF');
      wire(`${XC},${T} ${QX - 34},${T}`); wire(`${XC},${B} ${xr},${B}`);
      // R8 bleeder
      const r8 = Y(210);
      dot(280, T); wire(`280,${T} 280,${r8 - 40}`); vres(280, r8 - 40); wire(`280,${r8 + 40} 280,${B}`); dot(280, B);
      txt(298, r8 + 5, 'ckt-r-label', 'R8', 'start');
      // the mid line: R1, node (C2), R2 to Q1's base
      dot(320, T); wire(`320,${T} 320,${MID} 350,${MID}`); hres(390, MID); wire(`430,${MID} 470,${MID}`); hres(510, MID); wire(`550,${MID} ${QX},${MID}`);
      txt(390, MID - 22, 'ckt-r-label', 'R1'); txt(510, MID - 22, 'ckt-r-label', 'R2');
      const c2 = Y(250);
      dot(450, MID); wire(`450,${MID} 450,${c2 - 4}`); ecap(450, c2); wire(`450,${c2 + 8} 450,${B}`); dot(450, B); txt(470, c2 + 12, 'ckt-cap-label', 'C2', 'start');
      M.gC2Sch = makeGauge(sch, 407, c2 - 6, 0.8, 12);                     // C2 charge gauge, between R4 and C2
      npnFlat(QX, T); txt(QX, -2, 'ckt-bjt-label', 'Q1'); wire(`${QX},${T + 31} ${QX},${MID}`); dot(QX, MID);
      // Q2: collector up to Q1's base, base right (to RV1's wiper), emitter down to ZD
      const q = Y(210), N = Y(290), zd = Y(325);
      shape('bjt-npn-shape', QX + 14, q, 'scale(-1,1)'); wire(`${QX},${MID} ${QX},${q - 34}`); txt(QX - 30, q + 4, 'ckt-bjt-label', 'Q2', 'end');
      wire(`${QX},${q + 34} ${QX},${N}`); dot(QX, N); wire(`${QX},${N} ${QX},${zd - 25}`); shape('zener-up', QX, zd); wire(`${QX},${zd + 25} ${QX},${B}`); dot(QX, B);
      txt(QX - 20, zd + 10, 'ckt-diode-label', 'ZD', 'end');
      // R4 / C3 / R5: a smoothed feed for the zener
      const r4 = Y(215), c3 = Y(320);
      dot(350, MID); wire(`350,${MID} 350,${r4 - 40}`); vres(350, r4 - 40); wire(`350,${r4 + 40} 350,${N}`); dot(350, N);
      txt(368, r4 + 1, 'ckt-r-label', 'R4', 'start');
      wire(`350,${N} 350,${c3 - 4}`); ecap(350, c3); wire(`350,${c3 + 8} 350,${B}`); dot(350, B); txt(332, c3 + 12, 'ckt-cap-label', 'C3', 'end');
      M.gC3Sch = makeGauge(sch, 405, c3 + 6, 0.8, 12);                     // C3 charge gauge, right of C3
      wire(`350,${N} 470,${N}`); hres(510, N); wire(`550,${N} ${QX},${N}`); txt(510, N - 22, 'ckt-r-label', 'R5');
      // R6 / RV1 / R7 sample divider, wiper to Q2's base
      const r6 = Y(110), rv = Y(205), r7 = Y(300);
      wire(`${QX + 34},${T} ${xr},${T}`); dot(XD, T);
      wire(`${XD},${T} ${XD},${r6 - 40}`); vres(XD, r6 - 40); wire(`${XD},${r6 + 40} ${XD},${rv - 40}`); vres(XD, rv - 40);
      wire(`${XD},${rv + 40} ${XD},${r7 - 40}`); vres(XD, r7 - 40); wire(`${XD},${r7 + 40} ${XD},${B}`); dot(XD, B);
      txt(XD + 22, r6 + 5, 'ckt-r-label', 'R6', 'start'); txt(XD + 22, rv + 5, 'ckt-r-label', 'RV1', 'start'); txt(XD + 22, r7 + 5, 'ckt-r-label', 'R7', 'start');
      const wy = rv + 40 - 80 * wiper / 100;
      wire(`${QX + 31},${q} ${QX + 50},${q} ${QX + 50},${wy} ${XD - 18},${wy}`);
      el('path', { d: `M ${XD - 16},${wy} l -10,-5 l 0,10 z`, style: `fill: ${ser}` }, sch);
      // meters and load
      const ym = Y(145);
      wire(`${xm1},${T} ${xm1},${ym - 20}`); wire(`${xm1},${ym + 20} ${xm1},${B}`); dot(xm1, T); dot(xm1, B);
      meterSym(xm1, ym, 'V', 'M1', xm1 + 26, ym + 5);
      meterSym(xm2, T, 'A', 'M2', xm2, T - 28, 'middle');
      schLoad(xr, T, B, rl1);
      // scope probes: CH1 on C1, CH2 on the output
      chLabel(XC - 10, T + 28, 0, 'end', '', { box: true, at: [XC, T] }); chLabel(XD + 12, T - 14, 1, 'start', '', { box: true, at: [XD, T] });
      tag(60, B + 34, `<span class="v">C1</span> = ${n2(S.vcDC)} V`, 'left', 170);
      tag(250, B + 34, `<span class="v">M1</span> = ${n2(S.voDC)} V`, 'left', 170);
      tag(440, B + 34, `<span class="i">M2</span> = ${mA(S.ilDC)} mA`, 'left', 180);
      tag(640, B + 34, `<span class="v">M3</span> = ${n2(S.voRMS)} V AC`, 'left', 190);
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
      let h = `<span class="ch1">CH1</span> C1: ${n2(s.vcMax)} V at the top, falling to ${n2(s.vcMin)} V: ${n2(s.vcRpp)} V p-p ripple at 100 Hz<br>`;
      h += `<span class="ch2">CH2</span> output: ${s.voRpp < 0.01 ? `steady at ${n2(s.voDC)} V` : `${n2(s.voMax)} V to ${n2(s.voMin)} V, ${n2(s.voRpp)} V p-p`}${s.sat ? ' <b>(out of regulation: Q1 can’t be driven any higher)</b>' : ''}<br>`;
      h += `<span class="warn">${cpl === 'dc' ? 'DC coupling shows the whole voltage from 0 V. Switch to AC (0.5 V/div) to compare the ripple on C1 with the output.' : 'AC coupling removes the steady DC part, so each trace is centred on its own average and only the ripple is left.'}</span>`;
      document.getElementById('scopeRead').innerHTML = h;
    }

    // ═══════════════════ READINGS TABLE ═══════════════════
    const visited = new Set();
    function drawTable() {
      let h = `<tr><th>R<sub>L1</sub> (RV1 at ${wiper} %)</th><th>C1 (V DC)</th><th>Q2 base (V)</th><th>Q2 emitter (V)</th><th>Q1 base (V)</th><th>M1 (V DC)</th><th>M2 (mA)</th><th>M3 (V AC)</th></tr>`;
      SETTINGS.forEach(r => {
        const s = visited.has(r + '|' + wiper) ? simulate(r, wiper) : null, c = (v, bad) => s ? `<td${bad && s.sat ? ' class="out"' : ''}>${v(s)}</td>` : '<td>–</td>';
        h += `<tr${r === rl1 ? ' class="now"' : ''}><td>${isFinite(r) ? r + ' Ω' : 'no load'}</td>` + c(s => n2(s.vcDC)) + c(s => n2(s.vb2DC)) + c(s => n2(s.ve2DC)) + c(s => n2(s.vb1DC))
          + c(s => n2(s.voDC), 1) + c(s => mA(s.ilDC)) + c(s => n2(s.voRMS), 1) + '</tr>';
      });
      document.getElementById('readTable').innerHTML = h;
    }
    document.getElementById('fillBtn').addEventListener('click', () => { SETTINGS.forEach(r => visited.add(r + '|' + wiper)); drawTable(); });

    // ═══════════════════ WORKED CALCULATIONS ═══════════════════
    function drawWorking() {
      const s = S, vin = r2(s.vcDC), rb = R7 + RV1 * wiper / 100, rt = RTOT - rb, vout = 6.2 * (rt / rb + 1);
      const RL = s.RL, irl = isFinite(RL) ? vout / RL : 0, vce = vin - vout;
      const k = x => (x / 1000).toFixed(2) + ' kΩ';
      let h = '', n = 1;
      h += step(n++, `${V('V<sub>in(unreg)</sub>')} = C1's average (CH1) = ${res(n2(vin) + ' V')}`, 'simulator');
      h += step(n++, `${V('V<sub>B(Q2)</sub>')} = ${V('V<sub>ZD</sub>')} + 0.6 V = 5.6 V + 0.6 V = ${res('6.2 V')}: Q2's emitter is held by ZD, so its base must sit 0.6 V higher to conduct`, `simulator: ${n2(s.vb2DC)} V`);
      h += step(n++, `RV1 at ${wiper} %: the divider below the wiper is R7 + ${wiper} % of RV1 = ${res(k(rb))}; above it, R6 + the rest of RV1 = ${res(k(rt))}`);
      h += step(n++, `${V('V<sub>out</sub>')} = ${V('V<sub>B(Q2)</sub>')} × (${frac(R('R<sub>above</sub>'), R('R<sub>below</sub>'))} + 1) = 6.2 V × (${frac(k(rt), k(rb))} + 1) = ${res(n2(vout) + ' V')}`, `meter: M1 = ${n2(s.voDC)} V`);
      h += step(n++, `RV1's range: ${V('V<sub>out(min)</sub>')} = 6.2 V × (${frac('2.7 kΩ', '3.7 kΩ')} + 1) = ${res('10.72 V')} (wiper at the top); ${V('V<sub>out(max)</sub>')} = 6.2 V × (${frac('3.7 kΩ', '2.7 kΩ')} + 1) = ${res('14.70 V')} (wiper at the bottom)`);
      h += step(n++, `${V('V<sub>B(Q1)</sub>')} = ${V('V<sub>out</sub>')} + 0.6 V = ${res(n2(vout + 0.6) + ' V')}`, `simulator: ${n2(s.vb1DC)} V`);
      h += isFinite(RL) ? step(n++, `${I('I<sub>RL</sub>')} = ${frac(n2(vout) + ' V', RL + ' Ω')} = ${res(mA(irl) + ' mA')} (R<sub>L</sub> = ${rl1} Ω + 100 Ω)`, `meter: M2 = ${mA(s.ilDC)} mA`) : step(n++, `No load: ${I('I<sub>RL</sub>')} = 0`);
      h += step(n++, `${V('V<sub>CE(Q1)</sub>')} = ${n2(vin)} V − ${n2(vout)} V = ${res(n2(vce) + ' V')}; ${Pw('P<sub>Q1</sub>')} = ${V('V<sub>CE(Q1)</sub>')} × ${I('I<sub>RL</sub>')} = ${res((vce * irl * 1000).toFixed(0) + ' mW')}`);
      const nl = simulate(Infinity, wiper);
      if (isFinite(RL)) { const vnl = r2(nl.voDC), vfl = r2(s.voDC); h += step(n++, `Load regulation, no load to this load: ${frac(n2(vnl) + ' V − ' + n2(vfl) + ' V', n2(vfl) + ' V')} × 100 = ${res(((vnl - vfl) / vfl * 100).toFixed(2) + ' %')}`, 'M1 readings'); }
      h += note(`<b>How the loop works:</b> if the output falls (more load), the wiper voltage falls, Q2's base–emitter voltage shrinks and Q2 conducts less. Less of R2's current is diverted through Q2, so more goes into Q1's base and Q1 pushes the output back up. Q2 is the <b>error amplifier</b>: it compares a sample of the output with the zener.
        R1 and R2 with C2 (and R4 and R5 with C3) are smoothing filters, so very little of C1's ripple reaches Q1's base or the zener. R8 discharges C1 when the supply is turned off.
        Turn RV1 and watch M1 follow the formula; then step the decade box and compare the load regulation with Week 1.`);
      h += note(`<b>Values assumed for this simulation</b> (Figure 1 has none): R1, R2, R5 470 Ω; R4 1 kΩ; R6, R7 2.7 kΩ; RV1 1 kΩ; R8 4.7 kΩ; C2, C3 100 µF; ZD 5.6 V; Q1 TIP31C, Q2 BC548. Your board's values may differ: use the method, with your values.`);
      document.getElementById('working').innerHTML = h;
    }

    document.getElementById('intro').innerHTML = `<p><b>A series regulator with a BJT error amplifier</b> (Figure 1). Q1 passes the load current as before, but now <b>Q2</b> decides how hard Q1 is driven: Q2 compares a sample of the output (from R6, RV1 and R7) with the zener ZD, and steals base current from Q1 whenever the output is too high. <b>RV1</b> sets the output voltage.</p>
      <p>Turn RV1 and watch M1; then step the decade box and see how little M1 changes. Figure 1 shows no component values, so the values here are assumed (listed under the worked calculations).</p>`;

    // ═══════════════════ CONTROLS ═══════════════════
    let setSeg, setScopeSeg;
    function refresh() {
      S = simulate(rl1, wiper); visited.add(rl1 + '|' + wiper);
      setSeg(rl1); M.dials(rl1); setPot();
      M.dLead.style.display = isFinite(rl1) ? '' : 'none'; M.dLoose.style.display = isFinite(rl1) ? 'none' : '';
      M.M1.textContent = n2(S.voDC); M.M2.textContent = mA(S.ilDC); M.M3.textContent = n2(S.voRMS);
      document.getElementById('rvVal').textContent = `${wiper} % (V out ${n2(6.2 * (RTOT / (R7 + RV1 * wiper / 100)))} V by the formula)`;
      setScopeChans(); scopeSetup(); scopeText(); drawSchematic(); drawWorking(); drawTable();
    }
    setSeg = segButtons('segLoad', SETTINGS.map(r => [r, isFinite(r) ? (r >= 1000 ? r / 1000 + ' kΩ' : r + ' Ω') : 'No load']), r => { rl1 = r; refresh(); });
    const rv = document.getElementById('rv1');
    rv.value = wiper;
    rv.addEventListener('input', () => { wiper = +rv.value; refresh(); });
    setScopeSeg = segButtons('segScope', [['dc', 'DC · 5 V/div'], ['ac', 'AC · 0.5 V/div']], c => { cpl = c; setScopeSeg(c); setScopeChans(); scopeSetup(); scopeText(); });
    setScopeSeg('dc');

    setScopeChans();
    buildBoard();
    buildScope();
    ANIM.show = t => {
      [['C2', S.vC2, S.iC2, M.gC2Sch, M.gC2Bb], ['C3', S.vC3, S.iC3, M.gC3Sch, M.gC3Bb]].forEach(([n, v, i, ...gs]) => {
        const vv = at(v, t), chg = at(i, t) > 0;
        gs.forEach(g => g && g.set(vv / S.vFull, chg, `${n} ${vv.toFixed(2)} V`));
      });
      const vc = at(S.vc, t), ir1 = (vc - S.ctx.vm) / R1, ir4 = (vc - S.ctx.vx) / R4, ir2 = at(S.ir2, t), ir5 = at(S.ir5, t), ic2 = at(S.ic2, t);
      return { in: at(S.iin, t), ce: at(S.ie1, t), feed: ir1, r2: ir2, c2: ir1 - ir2, b1: ir2 - ic2, q2: ic2,
        zfeed: ir4, r5: ir5, c3: ir4 - ir5, zd: ir5 + ic2, r8: vc / R8, div: at(S.vo, t) / RTOT, load: at(S.il, t), ret: at(S.iin, t) };
    };
    refresh();
    startAnim();
