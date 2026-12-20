    // ════════════════════════════════════════════════════════════════════
    // WEEK 6 — PWM buck converter: PWM block, Q2 BC548 driver, Q1 TIP32C switch (tools/workshops/ueeec0028/w06.js)
    // ════════════════════════════════════════════════════════════════════
    const VSUP = 10, FSW = 50e3, TSW = 1 / FSW, NST = 400, DTS = TSW / NST;
    const L1 = 8.2e-3, C1 = 100e-6, R1 = 1000, R2 = 1000, R3 = 100, R4 = 10000, RV1 = 20000, RMETER = 1e7, IQ = 0.5e-3;
    const izD1 = zenerI(3.82, 15);                                        // D1 3V9: 3.9 V at about 5 mA
    const vfS = i => i > 0 ? 1.3 * VT * Math.log1p(i / 3e-6) : 0;          // 1N5819 Schottky: about 0.25 V at 5 mA
    const LOADS = [10000, 1000, 470, 220];
    const RL_BANDS = { 10000: '1 0 3 gold', 1000: '1 0 2 gold', 470: '4 7 1 gold', 220: '2 2 1 gold' };
    let rl = 1000, wiper = 50;

    // the PWM block: assumed to compare pin 5 with an internal ramp running from 0 V to V_DD, so D = V_ctrl ÷ V_DD
    function supplyPart(D) {
      // V_DD node: R1 feeds D1, RV1, the block (0.5 mA) and, while pin 4 is high, Q2's base through R2
      const ib2 = v => Math.max(0, (v - 0.1 - 0.75) / R2);
      const vdd = bisect(v => (VSUP - v) / R1 - izD1(v) - v / RV1 - IQ - D * ib2(v), 0, VSUP);
      return { vdd, ir1: (VSUP - vdd) / R1, ib2: ib2(vdd) };
    }
    const IB1 = (VSUP - 0.85 - 0.1) / R3;                                 // Q1's base current while Q2 is on (Q1 V_EB 0.85 V, Q2 0.1 V)

    // one switching cycle from (iL, vo); rec = arrays to fill (or null)
    function cycle(iL, vo, D, RL, rec) {
      const G = 1 / RL + 1 / RMETER;
      for (let k = 0; k < NST; k++) {
        const on = (k + 0.5) / NST < D;
        let vsw, mode;
        if (on) { vsw = VSUP - 0.1 - 1.0 * iL; mode = 1; }                  // Q1 saturated: about 0.1 V + 1 Ω
        else {
          const vf = vfS(Math.max(iL, 1e-9));
          if (iL - (vo + vf) / R4 > 0) { vsw = -vf; mode = 2; }            // D2 carries L1's current
          else { vsw = vo - iL * R4; mode = 0; }                            // nothing conducting: L1's last current dies away in R4
        }
        const iR4 = (vsw - vo) / R4;
        iL += (vsw - vo) / L1 * DTS;
        if (mode !== 1 && iL < 0) iL = 0;
        const ic = iL + iR4 - vo * G;
        vo += ic / C1 * DTS;
        if (rec) {
          rec.vsw[k] = vsw; rec.iL[k] = iL; rec.vo[k] = vo; rec.on[k] = on ? 1 : 0; rec.ic[k] = ic;
          rec.iq1[k] = on ? iL + iR4 : 0; rec.id2[k] = mode === 2 ? iL + iR4 : 0;
        }
      }
      return [iL, vo];
    }
    // the steady state: find the (iL, vo) that one cycle brings back to itself (Newton on the cycle map)
    function steady(D, RL) {
      let x = [D * VSUP / RL, D * VSUP];
      for (let it = 0; it < 40; it++) {
        const f0 = cycle(x[0], x[1], D, RL), F = [f0[0] - x[0], f0[1] - x[1]];
        if (Math.abs(F[0]) < 1e-10 && Math.abs(F[1]) < 1e-9) break;
        const ei = 1e-6, ev = 1e-4;
        const fi = cycle(x[0] + ei, x[1], D, RL), fv = cycle(x[0], x[1] + ev, D, RL);
        const a = (fi[0] - f0[0]) / ei - 1, b = (fv[0] - f0[0]) / ev, c = (fi[1] - f0[1]) / ei, d = (fv[1] - f0[1]) / ev - 1;
        const det = a * d - b * c;
        if (!det) break;
        let di = (-F[0] * d + F[1] * b) / det, dv = (-F[1] * a + F[0] * c) / det;
        const lim = Math.max(0.5, Math.abs(x[1]) * 0.3); if (Math.abs(dv) > lim) { di *= lim / Math.abs(dv); dv = Math.sign(dv) * lim; }
        x = [Math.max(0, x[0] + di), Math.max(0, x[1] + dv)];
      }
      for (let k = 0; k < 20; k++) x = cycle(x[0], x[1], D, RL);          // polish
      return x;
    }
    const CACHE = new Map();
    function simulate(r, w) {
      const ck = r + '|' + w;
      if (CACHE.has(ck)) return CACHE.get(ck);
      const D = w / 100, sp = supplyPart(D);
      const rec = {}; ['vsw', 'iL', 'vo', 'ic', 'iq1', 'id2'].forEach(n => rec[n] = new Float64Array(NST)); rec.on = new Uint8Array(NST);
      const x = steady(D, r); cycle(x[0], x[1], D, r, rec);
      const sv = stats(rec.vo), si = stats(rec.iL), q1 = stats(rec.iq1).avg;
      const s = { rec, D, w, r, ...sp, vctrl: sp.vdd * D, voDC: sv.avg, voRpp: sv.pp, iLDC: si.avg, iLmax: si.max, iLmin: si.min,
        ilDC: sv.avg / r, iq1DC: q1, ib1DC: D * IB1, swDC: stats(rec.vsw).avg };
      s.dcm = D > 0 && D < 1 && si.min < 1e-5;
      s.iinDC = s.ir1 + q1 + s.ib1DC;
      s.pout = s.voDC * s.ilDC; s.pin = VSUP * s.iinDC; s.eff = s.pin > 0 ? s.pout / s.pin * 100 : 0;
      CACHE.set(ck, s);
      return s;
    }
    let S = simulate(rl, wiper);
    const rat = (arr, t) => atP(arr, t, TSW);

    // ═══════════════════ THE BREADBOARD ═══════════════════
    // DC supply + → M3 → top + rail (10 V); − → top − rail. Both − rails joined at col 22.
    // R1 1k row g 2 → 6 (col 2 bridged to the top, 2a → + rail); D1 3V9 row h anode 3 (→ 0 V), cathode 6: col 6 = V_DD.
    // RV1 20k legs row d 4 / 5 / 6 (4 → 0 V, 6 crosses to V_DD); the wiper (col 5) hops on row b to col 11 = pin 5.
    // PWM block as a DIP-8, pin 1 at col 8: pin 2 V_DD (col 9 lower, hop 6i → 9i), pin 7 common (col 9 upper → 0 V),
    // pin 5 control (col 11 upper), pin 4 out (col 11 lower). R2 1k row j 11 → 14; Q2 BC548 row h C 13, B 14, E 15 (→ 0 V).
    // Q2's collector crosses on col 13; R3 100 Ω row c 13 → 17. Q1 TIP32C legs row e B 17, C 18, E 19 (→ + rail).
    // D2 1N5819 row b anode 15 (→ 0 V), cathode 18. L1 row c 18 → 21, R4 10k row d 18 → 21: col 21 = Vout, crossing to the
    // lower half: C1 100 µF row h (+ 21, − 20 → 0 V), RL row i 16 → 21 (16 → 0 V), 21j → output rail for M1.
    const M = {};
    function buildBoard() {
      drawBreadboard(bb, '+10 V', 'output');
      const W = el('g', {}, bb), L = el('g', {}, bb);
      const ps = dcSupply(15, 250, '10.0V');
      const m3 = meter(10, 22, 'M3', 'DC mA', 'A', 'bottom'); M.M3 = m3.lcd;     // top left, above the supply
      const redToM3 = `M ${ps.red.x},${ps.red.y} C ${ps.red.x + 24},${ps.red.y - 30} ${m3.red.x},${m3.red.y + 110} ${m3.red.x},${m3.red.y}`;
      const m3ToRail = `M ${m3.com.x},${m3.com.y} C ${m3.com.x},${m3.com.y + 60} ${X(1) - 30},${ROW.tp} ${pt(1, 'tp')}`;
      lead(redToM3, RED, L, 5); lead(m3ToRail, RED, L, 5); tip(X(1), ROW.tp, L);
      M.blkPath = `M ${ps.blk.x},${ps.blk.y} C ${ps.blk.x + 30},${ps.blk.y} ${X(1) - 30},${ROW.tn} ${pt(1, 'tn')}`;
      lead(M.blkPath, BLK, W, 6); tip(X(1), ROW.tn, W);

      // R1, D1, RV1: the PWM block's supply and control voltage
      jumper(2, 'a', 2, 'tp', RED, W); jumper(2, 'e', 2, 'f', RED, W);
      resistor(W, 2, 6, 'g', bands('1 0 2 gold'));                        // R1 1k
      glassDiode(W, 3, 6, 'h', 6, '#d98c3a', '#8a5520', '3V9');
      jumper(3, 'j', 3, 'bn', BLK, W);
      jumper(6, 'e', 6, 'f', ORG, W);
      hop(6, 9, 'i', ORG, W);                                             // V_DD → pin 2
      jumper(4, 'a', 4, 'tn', BLK, W);
      M.pot = trimpot(W, [4, 5, 6], 'd', '');
      hop(5, 11, 'b', YEL, W);                                            // wiper → pin 5
      jumper(9, 'a', 9, 'tn', BLK, W);                                    // pin 7 common
      dip8(W, 8, 'PWM', { 2: 'VDD', 4: 'out', 5: 'ctrl', 7: 'com' });
      // driver and switch
      resistor(W, 11, 14, 'j', bands('1 0 2 gold'));                      // R2 1k
      to92(W, [13, 14, 15], 'h', 'BC548', ['C', 'B', 'E']);
      jumper(15, 'j', 15, 'bn', BLK, W);
      jumper(13, 'e', 13, 'f', GRN, W);
      resistor(W, 13, 17, 'c', bands('1 0 1 gold'));                      // R3 100 Ω
      jumper(19, 'a', 19, 'tp', RED, W);
      to220(W, [17, 18, 19], 'e', 'TIP32C', ['B', 'C', 'E'], 'down');
      jumper(15, 'a', 15, 'tn', BLK, W);
      plasticDiode(W, 15, 18, 'b', 18, '5819');
      inductor(W, 18, 21, 'c', 'L1 8.2 mH');
      resistor(W, 18, 21, 'd', bands('1 0 3 gold'));                      // R4 10k
      jumper(21, 'e', 21, 'f', RED, W);
      ecapTop(W, 21, 20, 'i', 'C1', 18); jumper(20, 'j', 20, 'bn', BLK, W);
      M.rl = el('g', {}, bb);
      jumper(16, 'j', 16, 'bn', BLK, W);
      jumper(21, 'j', 21, 'bp', RED, W);
      edgeLink(W);
      const lab = (s, x, y, an = 'middle') => el('text', { x, y, 'text-anchor': an, 'font-size': 11, 'font-weight': 'bold', fill: '#6d5f3c', stroke: '#f4f1ea', 'stroke-width': 3, 'paint-order': 'stroke' }, W, s);
      lab('R1 1k', X(4), ROW.g + 25); lab('D1 3V9', X(4.5), ROW.h + 25); lab('RV1 20k', X(5), ROW.e + 24);
      lab('R2 1k', X(12.5), ROW.j + 25); lab('R3 100', X(15), ROW.c + 25); lab('R4 10k', X(19.5), ROW.d + 25); lab('Q2', X(12.3), ROW.h - 40, 'end');
      lab('D2', X(16.5), ROW.b - 15); partLabel(W, X(17) - 30, 'e', 'Q1', CY - ROW.e + 5, 'end');

      // meters: M2 on the control voltage (pin 5), M1 on the output rail
      const m2 = meter(287, 22, 'M2', 'DC V', 'V', 'bottom'); M.M2 = m2.lcd;     // above the board, between the scopes
      lead(`M ${m2.red.x},${m2.red.y} C ${m2.red.x},${m2.red.y + 70} ${X(11)},${ROW.a - 90} ${pt(11, 'a')}`, RED, L, 4); tip(X(11), ROW.a, L);
      lead(`M ${m2.com.x},${m2.com.y} C ${m2.com.x},${m2.com.y + 60} ${X(13)},${ROW.tn - 70} ${pt(13, 'tn')}`, BLK, L, 4); tip(X(13), ROW.tn, L);
      const m1 = meter(840, 22, 'M1', 'DC V', 'V', 'bottom'); M.M1 = m1.lcd;     // top right: red on the output strip (21a); top row (M3, M2, CH2, M1) spread evenly 10 → 990
      lead(`M ${m1.red.x},${m1.red.y} C ${m1.red.x},${m1.red.y + 110} ${X(21)},${ROW.a - 120} ${pt(21, 'a')}`, RED, L, 4); tip(X(21), ROW.a, L);
      lead(`M ${m1.com.x},${m1.com.y} C ${m1.com.x},${m1.com.y + 50} ${X(20)},${ROW.tn - 60} ${pt(20, 'tn')}`, BLK, L, 4); tip(X(20), ROW.tn, L);
      M.gBb = makeGauge(bb, (X(20) + X(21)) / 2, 950, 1.5, 15);             // C1 charge gauge, below the board under C1
      M.gL = makeCoilGauge(bb, 785, 950, 1.5, 15);                          // L1 energy gauge (trial), between CH1 and C1's gauge

      const SG = el('g', {}, bb);
      miniScope(SG, X(11) - 75, 880, 0, X(11), ROW.h, 0);                // CH1 below the board, under its probe
      miniScope(SG, 563, 22, 1, X(18), ROW.a, 40);

      // ── conventional current ──
      addFlow('in', [[redToM3, RED], [m3ToRail, RED], [`M ${pt(1, 'tp')} L ${pt(19, 'tp')}`, RED]], 0.02);
      addFlow('r1', [[`M ${pt(2, 'tp')} L ${pt(2, 'a')} L ${pt(2, 'e')} L ${pt(2, 'f')} L ${pt(2, 'g')} L ${pt(6, 'g')}`]], 0.005);
      addFlow('zener', [[`M ${pt(6, 'g')} L ${pt(6, 'h')} L ${pt(3, 'h')} L ${pt(3, 'j')} L ${pt(3, 'bn')}`]], 0.005);
      addFlow('pot', [[`M ${pt(6, 'g')} L ${pt(6, 'f')} L ${pt(6, 'e')} L ${pt(6, 'd')} ${potTrack(6, 4, 5, 'd')} L ${pt(4, 'a')} L ${pt(4, 'tn')}`]], 0.001);
      // the PWM block: V_DD into pin 2; its own supply current out of pin 7 (common) to 0 V; Q2's base drive out of pin 4
      addFlow('vdd', [[`M ${pt(6, 'g')} L ${pt(6, 'i')} Q ${X(7.5)},${ROW.i - 22} ${pt(9, 'i')} L ${pt(9, 'f')}`]], 0.001);
      addFlow('pq', [[`M ${pt(9, 'f')} L ${pt(9, 'e')} L ${pt(9, 'a')} L ${pt(9, 'tn')}`]], 0.001);
      addFlow('pdrive', [[`M ${pt(9, 'f')} L ${X(9)},${ROW.f - 16} L ${X(11)},${ROW.f - 16} L ${pt(11, 'f')} L ${pt(11, 'j')} L ${pt(14, 'j')} L ${pt(14, 'h')}`]], 0.003);
      addFlow('drive', [[`M ${pt(19, 'tp')} L ${pt(19, 'a')} L ${pt(19, 'e')} L ${X(18)},${ROW.e + 18} L ${pt(17, 'e')} L ${pt(17, 'c')} L ${pt(13, 'c')} L ${pt(13, 'e')} L ${pt(13, 'f')} L ${pt(13, 'h')} L ${X(14) - 20},${ROW.h - 18} L ${X(14) + 20},${ROW.h - 18} L ${pt(15, 'h')} L ${pt(15, 'j')} L ${pt(15, 'bn')}`]], 0.03);
      addFlow('on', [[`M ${pt(19, 'e')} L ${X(18.5)},${ROW.e + 18} L ${pt(18, 'e')} L ${pt(18, 'c')}`]], 0.005);
      addFlow('diode', [[`M ${pt(15, 'tn')} L ${pt(15, 'a')} L ${pt(15, 'b')} L ${pt(18, 'b')} L ${pt(18, 'c')}`]], 0.005);
      addFlow('coil', [[`M ${pt(18, 'c')} L ${pt(21, 'c')} L ${pt(21, 'e')} L ${pt(21, 'f')} L ${pt(21, 'h')}`]], 0.005);
      addFlow('r4', [[`M ${pt(18, 'c')} L ${pt(18, 'd')} L ${pt(21, 'd')}`]], 0.005);   // R4 across L1: reverses when D2 conducts
      addFlow('cap', [[`M ${pt(21, 'h')} L ${pt(21, 'i')} L ${pt(20, 'i')} L ${pt(20, 'j')} L ${pt(20, 'bn')}`]], 0.002);
      addFlow('load', [[`M ${pt(21, 'h')} L ${pt(16, 'h')} L ${pt(16, 'j')} L ${pt(16, 'bn')}`], [`M ${pt(16, 'bn')} L ${pt(22, 'bn')}`, NEG], [edgePathUp()]], 0.005);
      addFlow('ret', [[`M ${pt(22, 'tn')} L ${pt(1, 'tn')}`, NEG], [`M ${pt(1, 'tn')} C ${X(1) - 30},${ROW.tn} ${ps.blk.x + 30},${ps.blk.y} ${ps.blk.x},${ps.blk.y}`, NEG]], 0.02);
    }
    function drawRL() {
      M.rl.replaceChildren();
      resistor(M.rl, 16, 21, 'h', bands(RL_BANDS[rl]));
      el('text', { x: X(18.5), y: ROW.h + 25, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 'bold', fill: '#6d5f3c', stroke: '#f4f1ea', 'stroke-width': 3, 'paint-order': 'stroke' }, M.rl, 'RL ' + ohms(rl));
    }
    function setPot() {                                                   // the trimpot's slot follows the wiper
      const a = (-135 + 270 * wiper / 100) * Math.PI / 180, p = M.pot;
      p.knob.setAttribute('x2', (p.cx + Math.sin(a) * p.r).toFixed(1)); p.knob.setAttribute('y2', (p.cy - Math.cos(a) * p.r).toFixed(1));
    }

    // ═══════════════════ CIRCUIT DIAGRAM ═══════════════════
    function drawSchematic() {
      sch.replaceChildren();
      const T = 40, B = 760, k = (B - T) / 360, Y = y => T + (y - T) * k;   // laid out on a 40…400 grid, stretched to fill the panel
      const QX = 574, XS = 680, XO = 830, xm1 = 900, xr = 970, vd = Y(200), pr = Y(280);   // V_DD line; the PWM row (pins 5 and 4, R2, Q2's base)
      // supply, M3, the +10 V line
      term(0, T); txt(0, T - 16, 'ckt-block', '+10 V', 'start'); term(0, B); txt(0, B + 24, 'ckt-block', '0 V', 'start');
      wire(`0,${T} 40,${T}`); meterSym(60, T, 'A', 'M3', 60, T + 40, 'middle'); wire(`80,${T} ${QX - 34},${T}`);
      wire(`0,${B} ${xr},${B}`);
      // R1, D1 → V_DD
      const r1 = Y(110), d1 = Y(330);
      dot(120, T); wire(`120,${T} 120,${r1 - 40}`); vres(120, r1 - 40); wire(`120,${r1 + 40} 120,${d1 - 25}`); shape('zener-up', 120, d1); wire(`120,${d1 + 25} 120,${B}`); dot(120, B); dot(120, vd);
      txt(102, r1 - 4, 'ckt-r-label', 'R1', 'end'); txt(102, r1 + 14, 'ckt-value', '1 kΩ', 'end');
      txt(102, d1 - 4, 'ckt-diode-label', 'D1', 'end'); txt(102, d1 + 14, 'ckt-value', '3.9 V', 'end');
      // RV1 with its wiper to pin 5, and M2 on the wiper
      wire(`120,${vd} 300,${vd} 300,${pr - 40}`); dot(180, vd);
      wire(`180,${vd} 180,${pr - 40}`); vres(180, pr - 40); wire(`180,${pr + 40} 180,${B}`); dot(180, B);
      txt(162, pr - 10, 'ckt-r-label', 'RV1', 'end'); txt(162, pr + 8, 'ckt-value', '20 kΩ', 'end');
      el('polygon', { points: `194,${pr} 206,${pr - 7} 206,${pr + 7}`, style: `fill: ${ser}` }, sch); wire(`206,${pr} 250,${pr}`);
      const m2 = Y(370);
      dot(222, pr); wire(`222,${pr} 222,${m2 - 20}`); meterSym(222, m2, 'V', 'M2', 248, m2 + 34, 'start'); wire(`222,${m2 + 20} 222,${B}`); dot(222, B);
      // the PWM block
      el('rect', { x: 250, y: pr - 40, width: 110, height: 100, rx: 3, style: 'fill: var(--colour-component-fill); stroke: var(--colour-text)', 'stroke-width': 2 }, sch);
      txt(305, pr + 16, 'ckt-value', 'PWM');
      txt(300, pr - 24, 'ckt-pin', '2'); txt(258, pr + 4, 'ckt-pin', '5', 'start'); txt(352, pr + 4, 'ckt-pin', '4', 'end'); txt(300, pr + 54, 'ckt-pin', '7');
      txt(308, pr - 50, 'ckt-pin', '+VDD', 'start'); txt(308, pr + 76, 'ckt-pin', 'Common', 'start');
      wire(`300,${pr + 60} 300,${B}`); dot(300, B);
      // R2 → Q2 (BC548); Q2 pulls Q1's base down through R3
      wire(`360,${pr} 440,${pr}`); hres(480, pr); wire(`520,${pr} ${QX - 17},${pr}`);   // a long pin-4 wire: CH1's label sits above it
      txt(480, pr - 18, 'ckt-r-label', 'R2'); txt(480, pr + 26, 'ckt-value', '1 kΩ');
      shape('bjt-npn-shape', QX, pr);
      txt(QX + 34, pr + 20, 'ckt-bjt-label', 'Q2', 'start'); txt(QX + 34, pr + 38, 'ckt-value', 'BC548', 'start');
      wire(`${QX + 14},${pr + 34} ${QX + 14},${B}`); dot(QX + 14, B);
      const r3 = Y(170), jog = Y(100);
      wire(`${QX + 14},${pr - 34} ${QX + 14},${r3 + 40}`); vres(QX + 14, r3 - 40); wire(`${QX + 14},${r3 - 40} ${QX + 14},${jog} ${QX},${jog} ${QX},${T + 31}`);
      txt(QX - 4, r3 - 4, 'ckt-r-label', 'R3', 'end'); txt(QX - 4, r3 + 14, 'ckt-value', '100 Ω', 'end');
      shape('bjt-pnp-shape', QX, T + 14, 'rotate(-90)');                   // emitter left (+10 V), collector right
      txt(QX, -2, 'ckt-bjt-label', 'Q1 TIP32C');
      // switch node: L1 to Vout with R4 across it, D2 to 0 V
      const y4 = Y(110), d2 = Y(290), c1 = Y(250), ym1 = Y(210), yrl = Y(200);
      wire(`${QX + 34},${T} ${XS},${T}`); dot(XS, T);
      wire(`${XS},${T} ${XS + 10},${T}`); shape('inductor-shape', XS + 60, T); wire(`${XS + 110},${T} ${xr},${T}`);
      txt(XS + 60, T - 18, 'ckt-l-label', 'L1 8.2 mH');
      wire(`${XS},${T} ${XS},${y4} ${XS + 20},${y4}`); hres(XS + 60, y4); wire(`${XS + 100},${y4} ${XO},${y4}`); dot(XS, y4); dot(XO, y4);
      txt(XS + 60, y4 + 30, 'ckt-r-label', 'R4 10 kΩ');
      wire(`${XS},${y4} ${XS},${d2 - 25}`); shape('diode-up', XS, d2); wire(`${XS},${d2 + 25} ${XS},${B}`); dot(XS, B);
      txt(XS + 18, d2 - 3, 'ckt-diode-label', 'D2', 'start'); txt(XS + 18, d2 + 15, 'ckt-value', '1N5819', 'start');
      dot(XO, T); wire(`${XO},${T} ${XO},${c1 - 4}`); ecap(XO, c1); wire(`${XO},${c1 + 8} ${XO},${B}`); dot(XO, B);
      txt(XO + 18, c1 + 20, 'ckt-cap-label', 'C1', 'start'); txt(XO + 18, c1 + 38, 'ckt-value', '100 µF', 'start');
      dot(xm1, T); wire(`${xm1},${T} ${xm1},${ym1 - 20}`); meterSym(xm1, ym1, 'V', 'M1', xm1 - 4, ym1 + 48, 'end'); wire(`${xm1},${ym1 + 20} ${xm1},${B}`); dot(xm1, B);
      wire(`${xr},${T} ${xr},${yrl - 40}`); vres(xr, yrl - 40); wire(`${xr},${yrl + 40} ${xr},${B}`);
      txt(xr + 22, yrl - 4, 'ckt-r-label', 'RL', 'start'); txt(xr + 22, yrl + 14, 'ckt-value', ohms(rl), 'start');
      txt(xm1 + 10, T - 14, 'ckt-block', 'Vout', 'start');
      // scope probes: CH1 on pin 4, CH2 on Q1's collector (dots); CH3 is L1's current, so its label has no dot
      chLabel(402, pr - 14, 0, 'middle', '', { box: true, at: [372, pr] }); chLabel(XS - 14, T - 16, 1, 'end', '', { box: true, at: [XS, T] }); chLabel(XS + 60, T + 30, 2, 'middle', '', { box: true });
      tag(0, B + 40, `<span class="v">M2</span> = ${n2(S.vctrl)} V`, 'left', 170);
      tag(180, B + 40, `Duty = ${(S.D * 100).toFixed(0)} %`, 'left', 160);
      tag(350, B + 40, `<span class="v">M1</span> = ${n2(S.voDC)} V`, 'left', 170);
      tag(530, B + 40, `<span class="i">M3</span> = ${mA(S.iinDC)} mA`, 'left', 180);
      fitSch();
    }

    // ═══════════════════ SCOPE ═══════════════════
    const nice = (x, list) => list.find(v => x <= v) || list[list.length - 1];
    function setScopeChans() {
      const s = S, i3 = nice(Math.max(s.iLmax, 0.002) / 2.6, [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1]);
      SCOPE.chans = [
        { name: 'CH1', short: 'pin 4', col: CH_COL[0][0], lc: CH_COL[0][1], label: 'PWM out, pin 4', vdiv: 2, zero: 2.5, mark: '0', vtext: '2 V/div DC', f: t => rat(s.rec.on, t) > 0.5 ? s.vdd - 0.1 : 0 },
        { name: 'CH2', short: 'Q1 collector', col: CH_COL[1][0], lc: CH_COL[1][1], label: 'Q1 collector', vdiv: 5, zero: 5.5, mark: '0', vtext: '5 V/div DC', f: t => rat(s.rec.vsw, t) },
        { name: 'CH3', short: 'L1 current', col: CH_COL[2][0], lc: CH_COL[2][1], label: 'L1 current (probe)', vdiv: i3, zero: 8, mark: '0', vtext: (i3 * 1000) + ' mA/div', f: t => rat(s.rec.iL, t) }
      ];
      SCOPE.minis.forEach(m => m.ch = SCOPE.chans[m.k]);                 // each mini keeps its own channel
    }
    function scopeText() {
      const s = S, ton = s.D * TSW * 1e6;
      let h = `<span class="ch1">CH1</span> pin 4: high (about ${n1(s.vdd - 0.1)} V) for ${n1(ton)} µs of every ${Math.round(TSW * 1e6)} µs: a duty cycle of ${(s.D * 100).toFixed(0)} %<br>`;
      h += `<span class="ch2">CH2</span> Q1's collector: ${s.D > 0 ? `close to 10 V while pin 4 is high (Q2 and Q1 on)` : 'Q1 never turns on'}${s.D < 1 ? (s.dcm ? `, about −0.25 V while D2 carries L1's current, then it eases up to Vout (${n2(s.voDC)} V) once L1's current has run out` : ', about −0.25 V while it’s off (D2 carrying L1’s current)') : ''}. Average ${n2(s.swDC)} V<br>`;
      h += `<span class="ch3">CH3</span> L1 current: ${mA(s.iLmin)} to ${mA(s.iLmax)} mA, average ${mA(s.iLDC)} mA${s.dcm ? ' (it falls to zero each cycle: discontinuous)' : ' (it never reaches zero: continuous)'}. Vout ripple only ${(s.voRpp * 1000).toFixed(s.voRpp < 0.001 ? 2 : 1)} mV p-p<br>`;
      h += `<span class="warn">Slow motion: one PWM cycle (${Math.round(TSW * 1e6)} µs at an assumed 50 kHz) takes 2 s. The PWM block keeps the frequency fixed and changes only how long pin 4 stays high in each cycle.</span>`;
      document.getElementById('scopeRead').innerHTML = h;
    }

    // ═══════════════════ READINGS TABLE ═══════════════════
    const WIPERS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    const visited = new Set();
    function drawTable() {
      let h = `<tr><th>RV1 wiper</th><th>M2 V<sub>ctrl</sub> (V)</th><th>Duty (%)</th><th>D × 10 V</th><th>M1 Vout (V)</th><th>M3 in (mA)</th><th>I<sub>RL</sub> (mA)</th><th>η (%)</th></tr>`;
      WIPERS.forEach(w => {
        const s = visited.has(rl + '|' + w) ? simulate(rl, w) : null, cell = v => s ? `<td>${v(s)}</td>` : '<td>–</td>';
        h += `<tr${w === wiper ? ' class="now"' : ''}><td>${w} %</td>` + cell(s => n2(s.vctrl)) + cell(s => (s.D * 100).toFixed(0)) + cell(s => n2(s.D * VSUP)) + cell(s => n2(s.voDC))
          + cell(s => mA(s.iinDC)) + cell(s => mA(s.ilDC)) + cell(s => s.eff.toFixed(1)) + '</tr>';
      });
      document.getElementById('readTable').innerHTML = h;
    }
    document.getElementById('fillBtn').addEventListener('click', () => { WIPERS.forEach(w => visited.add(rl + '|' + w)); drawTable(); });

    // ═══════════════════ WORKED CALCULATIONS ═══════════════════
    function drawWorking() {
      const s = S, D = s.D, vo = D * VSUP, irl = vo / rl, ib = (VSUP - 0.6) / R3, pout = vo * irl, iin = s.iinDC, pin = VSUP * iin;
      let h = '', n = 1;
      h += step(n++, `${V('V<sub>DD</sub>')} = ${V('V<sub>D1</sub>')} = ${res('3.9 V')}: the PWM block's supply (pin 2)`, `simulator: ${n2(s.vdd)} V`);
      h += step(n++, `${I('I<sub>R1</sub>')} = ${frac('10 V − 3.9 V', '1 kΩ')} = ${res('6.1 mA')}, shared by D1, RV1 and the PWM block`, `simulator: ${mA(s.ir1)} mA`);
      h += step(n++, `${V('V<sub>ctrl</sub>')} (pin 5) = wiper position × ${V('V<sub>DD</sub>')} = ${wiper} % × 3.9 V = ${res(n2(D * 3.9) + ' V')}`, `meter: M2 = ${n2(s.vctrl)} V`);
      h += step(n++, `D = ${frac(V('V<sub>ctrl</sub>'), V('V<sub>DD</sub>'))} = ${frac(n2(D * 3.9) + ' V', '3.9 V')} = ${res((D * 100).toFixed(0) + ' %')}; T = ${frac('1', 'f')} = ${frac('1', '50 kHz')} = 20 µs, so pin 4 is high for D × T = ${res(n1(D * 20) + ' µs')}`, 'CH1');
      h += step(n++, `Buck: ${V('V<sub>out</sub>')} = D × ${V('V<sub>in</sub>')} = ${(D * 100).toFixed(0)} % × 10 V = ${res(n2(vo) + ' V')}`, `meter: M1 = ${n2(s.voDC)} V${D > 0 && D < 1 ? (s.dcm ? '; L1 runs dry each cycle, so the output sits above D × V<sub>in</sub>' : '; a little lower, because Q1 and D2 each drop a few tenths of a volt') : ''}`);
      h += step(n++, `${I('I<sub>RL</sub>')} = ${frac(V('V<sub>out</sub>'), R('R<sub>L</sub>'))} = ${frac(n2(vo) + ' V', ohms(rl))} = ${res(mA(irl) + ' mA')}`, `simulator: ${mA(s.ilDC)} mA`);
      h += step(n++, `Q1's base current while Q2 is on: ${I('I<sub>B(Q1)</sub>')} = ${frac('10 V − 0.6 V', R('R3'))} = ${frac('9.4 V', '100 Ω')} = ${res('94 mA')}, for D of the time: ${res(mA(D * ib) + ' mA')} on average`, `simulator: ${mA(s.ib1DC)} mA`);
      if (D > 0) {
        h += step(n++, `${Pw('P<sub>out</sub>')} = ${V('V<sub>out</sub>')} × ${I('I<sub>RL</sub>')} = ${n2(vo)} V × ${mA(irl)} mA = ${res((pout * 1000).toFixed(1) + ' mW')}; ${Pw('P<sub>in</sub>')} = 10 V × ${I('I<sub>in</sub>')} = 10 V × ${mA(iin)} mA = ${res((pin * 1000).toFixed(0) + ' mW')}`, 'M1, M3');
        h += step(n++, `η = ${frac(Pw('P<sub>out</sub>'), Pw('P<sub>in</sub>'))} × 100 = ${frac((pout * 1000).toFixed(1) + ' mW', (pin * 1000).toFixed(0) + ' mW')} × 100 = ${res((pout / pin * 100).toFixed(1) + ' %')}`, `simulator: ${s.eff.toFixed(1)} %`);
      }
      h += note(`<b>How it switches:</b> while pin 4 is high, Q2 turns on and pulls Q1's base down through R3, so Q1 (a PNP, emitter on +10 V) turns hard on and connects L1 to the supply. While pin 4 is low, Q2 and Q1 are off and L1 keeps its current flowing round through D2 (CH2 drops just below 0 V). L1 and C1 average the pulses: Vout follows the duty cycle, so RV1 sets the output.
        R4 across L1 is a damper. At light loads (try 10 kΩ) L1's current runs out before the next pulse, and Q1's collector would ring; R4 soaks that up, so CH2 eases up to Vout instead.`);
      h += note(`<b>Why the efficiency is so low:</b> R3 lets about 94 mA flow out of Q1's base whenever Q1 is on, far more than a few-milliamp load needs, and R1 burns about 6 mA all the time. This circuit is built to show PWM control clearly, not to save power. Compare M3 with the load current at different settings.`);
      h += note(`Assumed (not on the drawing): the PWM block runs at 50 kHz with a ramp from 0 V to V<sub>DD</sub> (so D = V<sub>ctrl</sub> ÷ V<sub>DD</sub>) and draws 0.5 mA; Q1 drops about 0.1 V when on. The other loads (10 kΩ, 470 Ω, 220 Ω) are additions. A real TIP32C with nothing pulling its base back up also turns off a little late, which this model ignores.`);
      document.getElementById('working').innerHTML = h;
    }

    document.getElementById('intro').innerHTML = `<p><b>A buck converter controlled by pulse-width modulation</b>. R1 and D1 give the PWM block a steady 3.9 V supply (pin 2). RV1 sets a control voltage on pin 5, and the block turns that into a fixed-frequency square wave on pin 4 whose high time (duty cycle) follows it. Q2 and Q1 switch the 10 V supply into L1, and D2, L1 and C1 turn the pulses into a steady, lower DC output.</p>
      <p>Turn <b>RV1</b> and watch the pulses on pin 4 (CH1) and Q1's collector (CH2) widen and narrow while M1 follows the duty cycle (M2 shows the control voltage). Then change R<sub>L</sub> (1 kΩ is the drawing's value) and see L1's current (CH3) go discontinuous at a light load.</p>`;

    // ═══════════════════ CONTROLS ═══════════════════
    let setSeg;
    function refresh() {
      S = simulate(rl, wiper); visited.add(rl + '|' + wiper);
      setSeg(rl); drawRL(); setPot();
      M.M1.textContent = n2(S.voDC); M.M2.textContent = n2(S.vctrl); M.M3.textContent = mA(S.iinDC);
      document.getElementById('rvVal').textContent = `${wiper} % · V_ctrl ${n2(S.vctrl)} V · D ${(S.D * 100).toFixed(0)} %`;
      setScopeChans(); scopeSetup(); scopeText(); drawSchematic(); drawWorking(); drawTable();
    }
    setSeg = segButtons('segLoad', LOADS.map(r => [r, (r >= 1000 ? r / 1000 + ' kΩ' : r + ' Ω') + (r === 1000 ? ' (drawn)' : '')]), r => { rl = r; refresh(); });
    const rv = document.getElementById('rv1');
    rv.value = wiper;
    rv.addEventListener('input', () => { wiper = +rv.value; refresh(); });

    SCOPE.tdiv = 5e-6; SCOPE.tlabel = '5 µs/div';
    ANIM.slow = 2 / TSW;
    ANIM.simT = 0;
    setScopeChans();
    buildBoard();
    buildScope();
    ANIM.show = t => {
      const s = S, on = rat(s.rec.on, t) > 0.5, iq1 = rat(s.rec.iq1, t), vo = rat(s.rec.vo, t), ic = rat(s.rec.ic, t);
      [M.gSch, M.gBb].forEach(g => g && g.set(vo / VSUP, ic > 0, (g === M.gBb ? 'C1 ' : '') + vo.toFixed(2) + ' V'));
      const iL = rat(s.rec.iL, t);
      M.gL.set(iL / Math.max(s.iLmax, 1e-6), iL < 5e-5 ? 'empty' : on ? 'storing' : 'releasing', 'L1 ' + (iL * 1000).toFixed(1) + ' mA');
      const ipot = s.vdd / RV1, ipin2 = IQ + (on ? s.ib2 : 0);
      return { in: s.ir1 + (on ? iq1 + IB1 : 0), r1: s.ir1, zener: s.ir1 - ipot - ipin2, pot: ipot, vdd: ipin2, pq: IQ, pdrive: on ? s.ib2 : 0, drive: on ? IB1 : 0, on: on ? iq1 : 0, diode: rat(s.rec.id2, t),
        coil: rat(s.rec.iL, t), r4: (rat(s.rec.vsw, t) - vo) / R4, cap: rat(s.rec.ic, t), load: s.ilDC, ret: s.ir1 + (on ? iq1 + IB1 : 0) };
    };
    refresh();
    startAnim();
