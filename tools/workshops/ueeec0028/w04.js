    // ════════════════════════════════════════════════════════════════════
    // WEEK 4 — series regulator with an op-amp error amplifier (tools/workshops/ueeec0028/w04.js)
    // ════════════════════════════════════════════════════════════════════
    const C1 = 1000e-6, R1 = 1000, R2 = 3300, R3 = 2200, BETA = 80, RMETER = 1e7, A_OL = 2e5, HEAD = 1.5, IQ = 0.0017;
    const izD1 = zenerI(6.23, 2);                                         // D1 6V2: 6.2 V at about 15 mA
    const SETTINGS = [4700, 1000, 470, 220, 100, Infinity];
    const RL_BANDS = { 4700: '4 7 2 gold', 1000: '1 0 2 gold', 470: '4 7 1 gold', 220: '2 2 1 gold', 100: '1 0 1 gold' };
    let key = 4700, tp = 5;
    const K = R3 / (R2 + R3);                                             // the sample the op amp sees: 0.4 of V out

    // the regulator with C1 at vc volts: V+ = the zener; the op amp drives Q1's base until V− = V+ (or it runs out of supply)
    function stage(vc, RL) {
      const G = (isFinite(RL) ? 1 / RL : 0) + 1 / (R2 + R3) + 1 / RMETER;
      const o = { vo: 0, vz: 0, vm: 0, vop: 0, ir1: 0, ie: 0, il: 0, iin: 0, lim: false };
      if (vc < 0.01) return o;
      o.vz = bisect(v => (vc - v) / R1 - izD1(v), 0, vc); o.ir1 = (vc - o.vz) / R1;
      const top = Math.max(0, vc - HEAD);
      const vop = vo => Math.max(0, Math.min(top, A_OL * (o.vz - K * vo)));
      const resid = vo => vop(vo) - vbeOf(vo * G) - vo;
      o.vo = resid(0) <= 0 ? 0 : bisect(resid, 0, Math.max(0, vc - 0.3));
      o.ie = o.vo * G; o.vop = o.vo + vbeOf(o.ie); o.vm = K * o.vo; o.lim = A_OL * (o.vz - K * o.vo) > top - 1e-3;
      o.il = isFinite(RL) ? o.vo / RL : 0; o.iin = o.ir1 + o.ie + IQ;   // Q1's collector current + its base current (through the 741) + the 741's own
      return o;
    }
    const CACHE = new Map();
    function simulate(r) {
      if (CACHE.has(r)) return CACHE.get(r);
      const cyc = moduleCycle(C1, v => stage(v, r).iin), N = cyc.vc.length, A = {};
      ['vo', 'vz', 'vm', 'vop', 'ir1', 'ie', 'il', 'iin'].forEach(n => A[n] = new Float64Array(N));
      let lim = false;
      for (let j = 0; j < N; j++) { const o = stage(cyc.vc[j], r); for (const n in A) A[n][j] = o[n]; if (o.lim) lim = true; }
      const so = stats(A.vo);
      const s = { ...cyc, ...A, r, lim, voDC: so.avg, voRMS: so.rms, voRpp: so.pp, voMax: so.max, voMin: so.min };
      ['vz', 'vm', 'vop', 'ir1', 'ie', 'il', 'iin'].forEach(n => s[n + 'DC'] = stats(A[n]).avg);
      CACHE.set(r, s);
      return s;
    }
    let S = simulate(key);
    const TPS = { 1: ['TP1 · C1 +', s => s.vcDC], 2: ['TP2 · D1 (+ in)', s => s.vzDC], 3: ['TP3 · − in', s => s.vmDC], 4: ['TP4 · op-amp out', s => s.vopDC], 5: ['TP5 · output', s => s.voDC] };

    // ═══════════════════ THE BREADBOARD ═══════════════════
    // R1 1 kΩ row d 2 → 6 (col 2 → + rail); D1 6V2 row c anode 3 (→ 0 V rail), cathode 6. Col 6 crosses the channel and a
    // wire on row j takes the reference to pin 3 (+). The 741 sits across the channel, pin 1 at col 8: pin 7 (V+, col 9)
    // → + rail; pin 6 (out, col 10) hops to Q1's base; pin 4 (col 11 lower) → 0 V; pin 2 (−, col 9 lower).
    // Q1 TIP31C legs row e: B 14, C 15 (→ + rail), E 16 (hops to the output strip, col 17). R2 3k3 row h 12 → 17 and a
    // wire on row g 12 → 9 (−); R3 2k2 row i 5 → 9 (col 5 → 0 V). RL row i 17 → 21 (col 21 → 0 V). The bottom + rail is unused.
    const M = {};
    function buildBoard() {
      drawBreadboard(bb, 'unregulated', '');
      const W = el('g', {}, bb);
      const mod = psModule(15, 190, '1000 µF');
      M.redPath = `M ${mod.red.x},${mod.red.y} C ${mod.red.x + 30},${mod.red.y} ${X(1) - 30},${ROW.tp} ${pt(1, 'tp')}`;
      M.blkPath = `M ${mod.blk.x},${mod.blk.y} C ${mod.blk.x + 30},${mod.blk.y} ${X(1) - 30},${ROW.tn} ${pt(1, 'tn')}`;
      lead(M.redPath, RED, W, 6); lead(M.blkPath, BLK, W, 6); tip(X(1), ROW.tp, W); tip(X(1), ROW.tn, W);
      jumper(2, 'a', 2, 'tp', RED, W);
      resistor(W, 2, 6, 'd', bands('1 0 2 gold'));                        // R1 1 kΩ
      jumper(3, 'a', 3, 'tn', BLK, W);
      glassDiode(W, 3, 6, 'c', 6, '#d98c3a', '#8a5520', '6V2');
      jumper(6, 'e', 6, 'f', ORG, W);
      jumper(6, 'j', 10, 'j', ORG, W);                                    // the reference → pin 3 (+)
      jumper(9, 'a', 9, 'tp', RED, W);                                    // pin 7 V+
      hop(10, 14, 'b', GRN, W);                                           // pin 6 out → Q1 base
      jumper(11, 'j', 11, 'bn', BLK, W);                                  // pin 4 → 0 V
      dip8(W, 8, '741', { 2: '−', 3: '+', 4: 'V−', 6: 'out', 7: 'V+' });
      jumper(15, 'a', 15, 'tp', RED, W);
      hop(16, 17, 'b', RED, W);
      to220(W, [14, 15, 16], 'e', 'TIP31C', ['B', 'C', 'E'], 'down');
      jumper(17, 'e', 17, 'f', RED, W);
      resistor(W, 12, 17, 'h', bands('3 3 2 gold'));                      // R2 3k3
      jumper(12, 'g', 9, 'g', BLU, W);                                    // → pin 2 (−)
      resistor(W, 5, 9, 'i', bands('2 2 2 gold'));                        // R3 2k2
      jumper(5, 'j', 5, 'bn', BLK, W);
      M.rl = el('g', {}, bb);
      jumper(21, 'j', 21, 'bn', BLK, W);
      edgeLink(W);
      partLabel(W, X(4.5), 'c', 'D1 6V2', -15); partLabel(W, X(4), 'd', 'R1 1 kΩ');
      partLabel(W, X(14.5), 'h', 'R2 3k3'); partLabel(W, X(7), 'i', 'R3 2k2');
      partLabel(W, X(14) - 30, 'e', 'Q1', CY - ROW.e + 5, 'end');

      // M1: a roving voltmeter, COM on 0 V
      const L = el('g', {}, bb);
      const m1 = meter(515, 22, 'M1', 'DC V', 'V', 'bottom'); M.M1 = m1.lcd; M.m1red = m1.red;     // above the board, between the scopes
      lead(`M ${m1.com.x},${m1.com.y} C ${m1.com.x},${m1.com.y + 60} ${X(11)},${ROW.tn - 70} ${pt(11, 'tn')}`, BLK, L, 4); tip(X(11), ROW.tn, L);
      M.probe = el('g', {}, bb);
      M.tpXY = { 1: [X(7), ROW.tp], 2: [X(6), ROW.a], 3: [X(12), ROW.f], 4: [X(14), ROW.a], 5: [X(17), ROW.a] };

      const SG = el('g', {}, bb);
      miniScope(SG, 230, 22, 0, X(8), ROW.tp, 0);
      miniScope(SG, 820, 22, 1, X(17), ROW.c, 60);

      addFlow('in', [[M.redPath, RED], [`M ${pt(1, 'tp')} L ${pt(15, 'tp')}`, RED]]);
      addFlow('ref', [[`M ${pt(2, 'tp')} L ${pt(2, 'a')} L ${pt(2, 'd')} L ${pt(6, 'd')} L ${pt(6, 'c')} L ${pt(3, 'c')} L ${pt(3, 'a')} L ${pt(3, 'tn')}`]], 0.01);
      addFlow('ce', [[`M ${pt(15, 'tp')} L ${pt(15, 'a')} L ${pt(15, 'e')} L ${X(15.5)},${ROW.e + 40} L ${pt(16, 'e')} L ${pt(16, 'b')} Q ${X(16.5)},${ROW.b - 22} ${pt(17, 'b')} L ${pt(17, 'e')} L ${pt(17, 'f')} L ${pt(17, 'h')}`]]);
      // the 741: in at pin 7 (V+); its own supply current out of pin 4 to 0 V, and Q1's base current out of pin 6
      addFlow('opsup', [[`M ${pt(9, 'tp')} L ${pt(9, 'a')} L ${pt(9, 'e')}`]], 0.002);
      addFlow('opq', [[`M ${pt(9, 'e')} L ${X(9)},${ROW.e + 16} L ${X(11)},${ROW.f - 16} L ${pt(11, 'f')} L ${pt(11, 'j')} L ${pt(11, 'bn')}`]], 0.002);
      addFlow('opout', [[`M ${pt(9, 'e')} L ${X(9)},${ROW.e + 16} L ${X(10)},${ROW.e + 16} L ${pt(10, 'e')} L ${pt(10, 'b')} Q ${X(12)},${ROW.b - 22} ${pt(14, 'b')} L ${pt(14, 'e')}`]], 0.0005);
      FLOWS.opout.minI = 1e-6;
      addFlow('div', [[`M ${pt(17, 'h')} L ${pt(12, 'h')} L ${pt(12, 'g')} L ${pt(9, 'g')} L ${pt(9, 'i')} L ${pt(5, 'i')} L ${pt(5, 'j')} L ${pt(5, 'bn')}`]], 0.01);
      addFlow('load', [[`M ${pt(17, 'h')} L ${pt(17, 'i')} L ${pt(21, 'i')} L ${pt(21, 'j')} L ${pt(21, 'bn')} L ${pt(22, 'bn')}`], [edgePathUp()]]);
      addFlow('ret', [[`M ${pt(22, 'tn')} L ${pt(1, 'tn')}`, NEG], [`M ${pt(1, 'tn')} C ${X(1) - 30},${ROW.tn} ${mod.blk.x + 30},${mod.blk.y} ${mod.blk.x},${mod.blk.y}`, NEG]]);
    }
    function drawRL() {
      M.rl.replaceChildren();
      if (isFinite(key)) { resistor(M.rl, 17, 21, 'i', bands(RL_BANDS[key])); partLabel(M.rl, X(19), 'i', 'RL ' + ohms(key)); }
      else el('text', { x: X(19), y: ROW.i + 5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: '#b23a3a' }, M.rl, 'RL removed');
    }
    function placeProbe() {
      M.probe.replaceChildren();
      const [x, y] = M.tpXY[tp], r = M.m1red;
      lead(`M ${r.x},${r.y} C ${r.x},${r.y + 70} ${x},${y - 90} ${x},${y}`, RED, M.probe, 4); tip(x, y, M.probe);
    }

    // ═══════════════════ CIRCUIT DIAGRAM ═══════════════════
    function drawSchematic() {
      sch.replaceChildren();
      const T = 40, B = 480, k = (B - T) / 290, Y = y => T + (y - T) * k;   // laid out on a 40…330 grid, stretched to fill the panel
      const QX = 490, xd = 580, xr = 660, oc = Y(200), np = oc - 20;      // op-amp centre; its + input (and D1's node)
      const XC = schModule(T, B, 'C1', '1000 µF');
      wire(`${XC},${T} ${QX - 34},${T}`); wire(`${XC},${B} ${xr},${B}`);
      const r1 = Y(110), zd = Y(240);
      dot(290, T); wire(`290,${T} 290,${r1 - 40}`); vres(290, r1 - 40); wire(`290,${r1 + 40} 290,${zd - 25}`); shape('zener-up', 290, zd); wire(`290,${zd + 25} 290,${B}`); dot(290, B); dot(290, np);
      txt(308, r1 - 4, 'ckt-r-label', 'R1', 'start'); txt(308, r1 + 14, 'ckt-value', '1 kΩ', 'start');
      txt(308, zd + 1, 'ckt-diode-label', 'D1', 'start'); txt(308, zd + 19, 'ckt-value', '6.2 V', 'start');
      // the op amp, pointing right: + (top) at np, − (bottom) at oc + 20, output at (450, oc)
      el('polygon', { points: `360,${oc - 50} 360,${oc + 50} 450,${oc}`, style: 'fill: var(--colour-component-fill); stroke: var(--colour-text)', 'stroke-width': 2 }, sch);
      txt(370, oc - 14, 'ckt-value', '+', 'start'); txt(370, oc + 26, 'ckt-value', '−', 'start'); txt(392, oc + 5, 'ckt-pin', '741', 'start');
      wire(`290,${np} 360,${np}`);
      dot(390, T); wire(`390,${T} 390,${oc - 33}`); wire(`390,${oc + 33} 390,${B}`); dot(390, B);
      txt(396, oc - 76, 'ckt-pin', 'Vcc', 'start'); txt(396, oc + 62, 'ckt-pin', 'Com', 'start');
      wire(`450,${oc} ${QX},${oc} ${QX},${T + 31}`);
      npnFlat(QX, T); txt(QX, -2, 'ckt-bjt-label', 'Q1');
      wire(`${QX + 34},${T} ${xr},${T}`);
      // R2 / R3 sample divider; its middle goes back to −
      const r2 = Y(120), r3 = Y(230), fb = Y(175), lo = Y(300);
      dot(xd, T); wire(`${xd},${T} ${xd},${r2 - 40}`); vres(xd, r2 - 40); wire(`${xd},${r2 + 40} ${xd},${r3 - 40}`); vres(xd, r3 - 40); wire(`${xd},${r3 + 40} ${xd},${B}`); dot(xd, B); dot(xd, fb);
      txt(xd + 22, r2 - 4, 'ckt-r-label', 'R2', 'start'); txt(xd + 22, r2 + 14, 'ckt-value', '3.3 kΩ', 'start');
      txt(xd + 22, r3 - 4, 'ckt-r-label', 'R3', 'start'); txt(xd + 22, r3 + 14, 'ckt-value', '2.2 kΩ', 'start');
      wire(`360,${oc + 20} 352,${oc + 20} 352,${lo} 545,${lo} 545,${fb} ${xd},${fb}`);
      const rl = Y(190);
      wire(`${xr},${T} ${xr},${rl - 40}`); vres(xr, rl - 40); wire(`${xr},${rl + 40} ${xr},${B}`);
      txt(xr + 22, rl - 4, 'ckt-r-label', 'RL', 'start'); txt(xr + 22, rl + 14, 'ckt-value', isFinite(key) ? ohms(key) : 'removed', 'start');
      [[1, 260, T, -4, -12, 'start'], [2, 290, np, -10, -10, 'end'], [3, 545, Y(260), -8, 4, 'end'], [4, QX, oc, 10, 18, 'start'], [5, 625, T, 0, -12, 'middle']].forEach(([n, x, y, dx, dy, an]) => {
        el('circle', { cx: x, cy: y, r: n === tp ? 9 : 6, fill: 'none', style: 'stroke: var(--colour-voltage-label)', 'stroke-width': n === tp ? 3 : 2 }, sch);
        txt(x + dx, y + dy, 'ckt-tp', 'TP' + n + (n === tp ? ' · M1' : ''), an);
      });
      // scope probes: CH1 on C1, CH2 on the output
      chLabel(XC - 10, T + 28, 0, 'end', '', { box: true, at: [XC, T] }); chLabel(xd - 8, T + 28, 1, 'end', '', { box: true, at: [xd, T] });   // on the divider's junction, so TP5's ring stays clear
      tag(60, B + 30, `<span class="v">M1</span> (TP${tp}) = ${n2(TPS[tp][1](S))} V`, 'left', 230);
      tag(330, B + 30, `<span class="i">I<sub>RL</sub></span> = ${mA(S.ilDC)} mA`, 'left', 200);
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
      h += `<span class="ch2">CH2</span> output: ${s.voRpp < 0.01 ? `steady at ${n2(s.voDC)} V: the loop removes the ripple` : `${n2(s.voMax)} V to ${n2(s.voMin)} V, ${n2(s.voRpp)} V p-p`}${s.lim ? ' <b>(the op amp has run out of supply at the bottom of each ripple: it can’t get its output within about 1.5 V of C1)</b>' : ''}<br>`;
      h += `<span class="warn">${cpl === 'dc' ? 'DC coupling shows the whole voltage from 0 V. Switch to AC (0.5 V/div) to compare the ripple on C1 with the output.' : 'AC coupling removes the steady DC part, so each trace is centred on its own average and only the ripple is left.'}</span>`;
      document.getElementById('scopeRead').innerHTML = h;
    }

    // ═══════════════════ READINGS TABLE ═══════════════════
    const visited = new Set();
    function drawTable() {
      let h = '<tr><th>R<sub>L</sub></th><th>TP1 C1</th><th>TP2 D1</th><th>TP3 − in</th><th>TP4 op-amp out</th><th>TP5 output</th><th>I<sub>RL</sub> (mA)</th><th>Output ripple (V p-p)</th></tr>';
      SETTINGS.forEach(r => {
        const s = visited.has(r) ? simulate(r) : null, c = (v, bad) => s ? `<td${bad && bad(s) ? ' class="out"' : ''}>${v(s)}</td>` : '<td>–</td>';
        h += `<tr${r === key ? ' class="now"' : ''}><td>${isFinite(r) ? ohms(r) : 'removed'}</td>` + c(s => n2(s.vcDC)) + c(s => n2(s.vzDC)) + c(s => n2(s.vmDC)) + c(s => n2(s.vopDC))
          + c(s => n2(s.voDC), s => s.lim) + c(s => mA(s.ilDC)) + c(s => n2(s.voRpp), s => s.lim) + '</tr>';
      });
      document.getElementById('readTable').innerHTML = h;
    }
    document.getElementById('fillBtn').addEventListener('click', () => { SETTINGS.forEach(k => visited.add(k)); drawTable(); });

    // ═══════════════════ WORKED CALCULATIONS ═══════════════════
    function drawWorking() {
      const s = S, vin = r2(s.vcDC), RL = key, irl = isFinite(RL) ? 15.5 / RL : 0, vce = r2(vin - 15.5), ir1 = (vin - 6.2) / R1;
      let h = '', n = 1;
      h += step(n++, `${V('V<sub>in(unreg)</sub>')} = C1's average (TP1) = ${res(n2(vin) + ' V')}`, 'simulator');
      h += step(n++, `${V('V<sub>REF</sub>')} = ${V('V<sub>D1</sub>')} = ${res('6.2 V')}, on the op amp's + input`, `meter: TP2 = ${n2(s.vzDC)} V`);
      h += step(n++, `The op amp drives Q1 until its − input equals its + input, so the divider's middle (TP3) also sits at ${res('6.2 V')}`, `meter: TP3 = ${n2(s.vmDC)} V`);
      h += step(n++, `${V('V<sub>out</sub>')} = ${V('V<sub>REF</sub>')} × (${frac(R('R2'), R('R3'))} + 1) = 6.2 V × (${frac('3.3 kΩ', '2.2 kΩ')} + 1) = 6.2 V × 2.5 = ${res('15.5 V')}`, `meter: TP5 = ${n2(s.voDC)} V`);
      h += step(n++, `${V('V<sub>B(Q1)</sub>')} = ${V('V<sub>out</sub>')} + 0.6 V = 15.5 V + 0.6 V = ${res('16.1 V')}: what the op amp's output must be`, `meter: TP4 = ${n2(s.vopDC)} V`);
      h += isFinite(RL) ? step(n++, `${I('I<sub>RL</sub>')} = ${frac(V('V<sub>out</sub>'), R('R<sub>L</sub>'))} = ${frac('15.5 V', ohms(RL))} = ${res(mA(irl) + ' mA')}`, `simulator: ${mA(s.ilDC)} mA`)
        : step(n++, `R<sub>L</sub> removed: ${I('I<sub>RL</sub>')} = 0; only R2 and R3 (${mA(15.5 / 5500)} mA) load the regulator`);
      h += step(n++, `${V('V<sub>CE(Q1)</sub>')} = ${n2(vin)} V − 15.5 V = ${res(n2(vce) + ' V')}; ${Pw('P<sub>Q1</sub>')} = ${V('V<sub>CE(Q1)</sub>')} × ${I('I<sub>RL</sub>')} = ${n2(vce)} V × ${mA(irl)} mA = ${res((vce * irl * 1000).toFixed(0) + ' mW')}`);
      h += step(n++, `${I('I<sub>R1</sub>')} = ${frac(n2(vin) + ' V − 6.2 V', '1 kΩ')} = ${res(mA(ir1) + ' mA')}: all of it goes through D1, because the op amp's + input takes almost nothing`, `simulator: ${mA(s.ir1DC)} mA`);
      const nl = simulate(Infinity);
      if (isFinite(RL)) { const vnl = r2(nl.voDC), vfl = r2(s.voDC); h += step(n++, `Load regulation, from R<sub>L</sub> removed to this load: ${frac(n2(vnl) + ' V − ' + n2(vfl) + ' V', n2(vfl) + ' V')} × 100 = ${res(((vnl - vfl) / vfl * 100).toFixed(2) + ' %')}`, 'TP5 readings'); }
      h += step(n++, `Headroom: a 741's output can't get closer than about 1.5 V to its own supply (C1), so C1 must stay above 16.1 V + 1.5 V = 17.6 V. Lowest point on CH1: ${res(n2(s.vcMin) + ' V')} ${s.vcMin >= 17.6 ? '(enough)' : '<span class="bad">(not enough: the output dips with each ripple)</span>'}`);
      h += note(`This is <b>closed loop</b>: R2 and R3 feed a fixed fraction (${frac('2.2', '5.5')} = 0.4) of the output back to the op amp, which compares it with D1's 6.2 V and moves Q1's base to cancel any difference. So V<sub>BE</sub> changing with load doesn't matter any more (compare TP4 and TP5 as you change R<sub>L</sub>), and the output barely moves: compare the load regulation with Week 1's open-loop regulator.
        Try 100 Ω: C1 now dips low enough each cycle that the op amp runs out of supply, and ripple appears on the output.`);
      document.getElementById('working').innerHTML = h;
    }

    document.getElementById('intro').innerHTML = `<p><b>A series regulator with an op-amp error amplifier</b> (Figure 1). The unregulated P/S module feeds Q1's collector and the op amp's supply (Vcc). R1 and D1 (6.2 V) give a steady reference on the op amp's + input. R2 and R3 sample the output for its − input. The op amp's output drives Q1's base, so the output settles at whatever makes the two inputs equal.</p>
      <p>Move <b>M1</b>'s red probe through the five test points (COM stays on 0 V) and compare each reading with the worked calculations. Then change R<sub>L</sub> (4.7 kΩ is the drawing's value) and watch which readings move and which hold.</p>`;

    // ═══════════════════ CONTROLS ═══════════════════
    let setSeg, setTP, setScopeSeg;
    function refresh() {
      S = simulate(key); visited.add(key);
      setSeg(key); setTP(tp); drawRL(); placeProbe();
      M.M1.textContent = n2(TPS[tp][1](S));
      setScopeChans(); scopeSetup(); scopeText(); drawSchematic(); drawWorking(); drawTable();
    }
    setSeg = segButtons('segLoad', SETTINGS.map(r => [r, isFinite(r) ? ohms(r) + (r === 4700 ? ' (drawn)' : '') : 'Removed']), r => { key = r; refresh(); });
    setTP = segButtons('segTP', Object.entries(TPS).map(([n, [t]]) => [+n, t]), n => { tp = n; refresh(); });
    setScopeSeg = segButtons('segScope', [['dc', 'DC · 5 V/div'], ['ac', 'AC · 0.5 V/div']], c => { cpl = c; setScopeSeg(c); setScopeChans(); scopeSetup(); scopeText(); });
    setScopeSeg('dc');

    setScopeChans();
    buildBoard();
    buildScope();
    ANIM.show = t => ({ in: at(S.iin, t), ref: at(S.ir1, t), ce: at(S.ie, t), opsup: IQ + at(S.ie, t) / (BETA + 1), opq: IQ, opout: at(S.ie, t) / (BETA + 1), div: at(S.vo, t) / (R2 + R3), load: at(S.il, t), ret: at(S.iin, t) });
    refresh();
    startAnim();
