    // ════════════════════════════════════════════════════════════════════
    // WEEK 7 — MC34063 buck (Figure 1) and boost (Figure 2) converters (tools/workshops/ueeec0028/w07.js)
    // ════════════════════════════════════════════════════════════════════
    const TC = 25e-6, TD = 4.2e-6, TOSC = TC + TD;                       // oscillator with Ct 1 nF: charge 25 µs, discharge 4.2 µs
    const VCL = 0.75, VCH = 1.25, CT = 1e-9;                                          // assumed Ct (C2) sawtooth: 0.75 V → 1.25 V
    const RSC = 0.22, VREF = 1.25, IQ = 0.0025, RMETER = 1e7, COUT = 100e-6, RL2 = 100;
    const CFG = {
      buck: { L: 8.2e-3, Rtop: 15000, Rbot: 1500, Cin: 1000e-6, loads: [Infinity, 2000, 1000, 500, 200, 100, 0], def: 500, rl2: true },
      boost: { L: 5e-3, Rtop: 47000, Rbot: 1500, Cin: 100e-6, loads: [Infinity, 10000, 4700, 2200, 1000, 470], def: 2200, rl2: false }
    };
    let mode = 'buck', rl1 = CFG.buck.def;
    const vfS = i => i > 0 ? 1.3 * VT * Math.log1p(i / 3e-6) : 0;          // 1N5819 Schottky: about 0.35 V at 100 mA
    const loadR = (m, r) => isFinite(r) ? r + (CFG[m].rl2 ? RL2 : 0) : Infinity;
    const vTarget = m => VREF * (CFG[m].Rtop / CFG[m].Rbot + 1);

    // step the converter through time from a sensible start; keep the last REC seconds for the scope and average the last 10 ms
    const DT = 0.1e-6, TSIM = 0.03, REC = 82 * TOSC, SUB = 2;
    function convSim(m, r, vin) {
      const c = CFG[m], RL = loadR(m, r), Rdiv = c.Rtop + c.Rbot, kfb = c.Rbot / Rdiv;
      const G = (isFinite(RL) ? 1 / RL : 0) + 1 / Rdiv + 1 / RMETER, vt = vTarget(m);
      let vo = vt, iL = m === 'buck' ? vt * G : vt * vt * G / vin * 1.2, tO = 0, charging = true, latch = false;
      const nSteps = Math.round(TSIM / DT), nRec = Math.round(REC / DT / SUB), recStart = nSteps - nRec * SUB, avgStart = nSteps - Math.round(0.01 / DT);
      const rec = { vsw: new Float32Array(nRec), iL: new Float32Array(nRec), vo: new Float32Array(nRec), on: new Uint8Array(nRec), ic: new Float32Array(nRec), iin: new Float32Array(nRec), idr: new Float32Array(nRec), vct: new Float32Array(nRec), ch: new Uint8Array(nRec) };
      const acc = { vo: 0, iL: 0, iin: 0, il: 0, on: 0, n: 0, iLmax: 0, limited: 0, cycles: 0, pulses: 0 };
      let pulsedThisCycle = false, vct = VCL, vct0 = VCH;
      for (let k = 0; k < nSteps; k++) {
        const wasCh = charging;
        tO += DT;
        if (charging && tO >= TC) { charging = false; tO = 0; latch = false; }
        else if (!charging && tO >= TD) { charging = true; tO = 0; if (k >= avgStart) { acc.cycles++; if (pulsedThisCycle) acc.pulses++; } pulsedThisCycle = false; }
        if (charging && !latch && vo * kfb < VREF) latch = true;
        let on = charging && latch, idr = 0;
        if (on) { const isw = m === 'buck' ? iL : iL + Math.max(0, (vin - 1) / 180); if (isw * RSC >= 0.3) { charging = false; tO = 0; latch = false; on = false; if (k >= avgStart) acc.limited++; } }
        if (on) pulsedThisCycle = true;
        if (wasCh && !charging) vct0 = vct;                                 // discharge from wherever the ramp reached
        vct = charging ? VCL + (VCH - VCL) * Math.min(1, tO / TC) : vct0 + (VCL - vct0) * Math.min(1, tO / TD);
        let vsw, iout, iin;
        if (m === 'buck') {
          if (on) vsw = vin - RSC * iL - (0.9 + 0.3 * iL);
          else if (iL > 0) vsw = -vfS(iL);
          else vsw = vo;
          iL += (vsw - vo) / c.L * DT; if (!on && iL < 0) iL = 0;
          iout = iL; iin = (on ? iL : 0) + IQ;
        } else {
          idr = on ? Math.max(0, (vin - 1) / 180) : 0;
          const vnode = vin - RSC * (iL + idr);
          if (on) vsw = 0.45 + 0.3 * iL;
          else if (iL > 0) vsw = vo + vfS(iL);
          else vsw = vnode;
          if (on || iL > 0) iL += (vnode - vsw) / c.L * DT;
          if (!on && iL < 0) iL = 0;
          iout = !on && iL > 0 ? iL : 0; iin = iL + idr + IQ;
        }
        const ic = iout - vo * G;
        vo += ic / COUT * DT;
        if (k >= avgStart) { acc.vo += vo; acc.iL += iL; acc.iin += iin; acc.on += on ? 1 : 0; acc.n++; acc.iLmax = Math.max(acc.iLmax, iL); }
        if (k >= recStart && (k - recStart) % SUB === 0) {
          const j = (k - recStart) / SUB;
          rec.vsw[j] = vsw; rec.iL[j] = iL; rec.vo[j] = vo; rec.on[j] = on ? 1 : 0; rec.ic[j] = ic; rec.iin[j] = iin; rec.idr[j] = idr; rec.vct[j] = vct; rec.ch[j] = charging ? 1 : 0;
        }
      }
      const voDC = acc.vo / acc.n;
      return { rec, voDC, iLDC: acc.iL / acc.n, iinDC: acc.iin / acc.n, duty: acc.on / acc.n, ilDC: isFinite(RL) ? voDC / RL : 0, idivDC: voDC / Rdiv,
        iLmax: acc.iLmax, limited: acc.limited, cycles: acc.cycles, pulses: acc.pulses, RL, vin };
    }
    const CACHE = new Map();
    function simulate(m, r) {
      const ck = m + '|' + r;
      if (CACHE.has(ck)) return CACHE.get(ck);
      let s = convSim(m, r, 19.5);
      // the module: C1 fed by the W04, loaded by the converter (taken as a constant-power load)
      const pin = s.vin * s.iinDC, cyc = moduleCycle(CFG[m].Cin, v => v > 1 ? pin / v : pin, 500, 40, 0.02);
      s = convSim(m, r, cyc.vcDC);
      Object.assign(s, { vcDC: cyc.vcDC, vcMin: cyc.vcMin, vcMax: cyc.vcMax, vcRpp: cyc.vcRpp });
      const so = stats(s.rec.vo); s.voRpp = so.pp; s.voRecAvg = so.avg;
      s.pout = s.voDC * (s.ilDC + s.idivDC); s.pin = s.vcDC * s.iinDC; s.eff = s.pout / s.pin * 100;
      CACHE.set(ck, s);
      return s;
    }
    let S = simulate(mode, rl1);
    const rat = (arr, t) => atP(arr, t, REC);

    // ═══════════════════ THE BREADBOARD ═══════════════════
    // MC34063 across the channel, pin 1 at col 7: pins 1 SC (7), 2 SE (8), 3 Ct (9), 4 GND (10) along row f; 8 DC (7), 7 Ipk (8),
    // 6 Vcc (9), 5 FB (10) along row e. Module RED → M3 (input current) → + rail. R1 0R22 row c 2 → 4: the node after it is col 4.
    // Pin 6 → + rail. Ct: C2 1 nF disc. Output strip = col 14 (both halves, onto the output rail); C3 100 µF row i 14/15.
    // BUCK: pin 8 and pin 7 hop to col 4; col 4 crosses the channel and hops to pin 1; D1 row i anode 5 (→ 0 V), cathode 8 (SE);
    //   L1 row g 8 → 14. R2 15k row d 14 → 10, R3 1k5 row c 10 → 13 (→ 0 V), so neither current crosses the other resistor. Disc 9i/10i, pin 4 10j → 0 V.
    // BOOST: R2 180 Ω row d 4 → 7 (pin 8); pin 7 hops to col 4; col 4 crosses; L1 row g 4 → 7 (pin 1); D1 row h anode 7,
    //   cathode 14; SE 8j → 0 V; disc 9j/10j; pin 4 hops 10g → 11g, 11j → 0 V. R3 47k row d 14 → 10, R4 1k5 row c 10 → 13.
    const M = {};
    function buildBoard() {
      bb.replaceChildren(); SCOPE.minis = []; clearFlows(); cementDefs = false;
      const buck = mode === 'buck';
      drawBreadboard(bb);
      const W = el('g', {}, bb);
      const mod = psModule(15, 190, buck ? '1000 µF' : '100 µF');
      // module RED → M3 → + rail
      const L = el('g', {}, bb);
      const m3 = meter(190, 22, 'M3', 'DC mA', 'A', 'bottom'); M.M3 = m3.lcd;    // top, right of the module (its leads clear the module's label)
      const redToM3 = `M ${mod.red.x},${mod.red.y} C ${mod.red.x},${mod.red.y - 50} ${m3.red.x},${m3.red.y + 50} ${m3.red.x},${m3.red.y}`;
      const m3ToRail = `M ${m3.com.x},${m3.com.y} C ${m3.com.x},${m3.com.y + 70} ${X(1) + 10},${ROW.tp - 60} ${pt(1, 'tp')}`;
      lead(redToM3, RED, L, 5); lead(m3ToRail, RED, L, 5); tip(X(1), ROW.tp, L);
      M.blkPath = `M ${mod.blk.x},${mod.blk.y} C ${mod.blk.x + 30},${mod.blk.y} ${X(1) - 30},${ROW.tn} ${pt(1, 'tn')}`;
      lead(M.blkPath, BLK, W, 6); tip(X(1), ROW.tn, W);
      jumper(2, 'a', 2, 'tp', RED, W);
      resistor(W, 2, 4, 'c', bands('2 2 silver gold'));            // 0.22 Ω: red red silver (gold)
      jumper(9, 'a', 9, 'tp', RED, W);                                    // pin 6 Vcc
      jumper(4, 'e', 4, 'f', RED, W);
      jumper(14, 'e', 14, 'f', RED, W); jumper(14, 'j', 14, 'bp', RED, W);
      ecapTop(W, 14, 15, 'i', 'C3', 18); jumper(15, 'j', 15, 'bn', BLK, W);
      jumper(13, 'a', 13, 'tn', BLK, W);
      if (buck) {
        hop(4, 7, 'b', RED, W); hop(4, 8, 'a', RED, W); hop(4, 7, 'h', RED, W);
        plasticDiode(W, 5, 8, 'i', 8, '5819'); jumper(5, 'j', 5, 'bn', BLK, W);
        inductor(W, 8, 14, 'g', 'L1 8.2 mH');
        resistor(W, 14, 10, 'd', bands('1 5 3 gold'));                    // R2 15k
        resistor(W, 10, 13, 'c', bands('1 5 2 gold'));                    // R3 1k5
        discCap(W, 9, 10, 'i', '102'); jumper(10, 'j', 10, 'bn', BLK, W);
      } else {
        resistor(W, 4, 7, 'd', bands('1 8 1 gold'));                      // R2 180 Ω
        hop(4, 8, 'b', RED, W);
        inductor(W, 4, 7, 'g', 'L1 5 mH');
        plasticDiode(W, 7, 14, 'h', 14, '5819');
        jumper(8, 'j', 8, 'bn', BLK, W);
        discCap(W, 9, 10, 'j', '102'); hop(10, 11, 'g', BLK, W); jumper(11, 'j', 11, 'bn', BLK, W);
        resistor(W, 14, 10, 'd', bands('4 7 3 gold'));                    // R3 47k
        resistor(W, 10, 13, 'c', bands('1 5 2 gold'));                    // R4 1k5
      }
      dip8(W, 7, 'MC34063', { 1: 'SC', 2: 'SE', 3: 'Ct', 4: 'GND', 5: 'FB', 6: 'Vcc', 7: 'Ipk', 8: 'DC' });
      edgeLink(W);
      if (buck) { cementResistor(W, 17, 21, 'h', '5W 100ΩJ'); jumper(21, 'j', 21, 'bn', BLK, W); }
      [['R1 0R22', 3, 'c'], [buck ? 'R3 1k5' : 'R4 1k5', 11.5, 'c', -15], [buck ? 'R2 15k' : 'R3 47k', 12, 'd']]
        .concat(buck ? [['D1 1N5819', 6.5, 'i'], ['C2 1 nF', 9.5, 'i'], ['RL2 100 Ω', 19, 'h', 29]] : [['R2 180', 5.5, 'd'], ['D1 1N5819', 12, 'h'], ['C2 1 nF', 9.5, 'j']])
        .forEach(([s, c, r, dy]) => partLabel(W, X(c), r, s, dy));

      // bottom row: CH1 and CH3 mini scopes (placed below), then M2 and the decade box on the right
      const m2 = meter(560, 880, 'M2', 'DC mA', 'A', 'top'); M.M2 = m2.lcd;
      lead(`M ${m2.red.x},${m2.red.y} C ${m2.red.x},850 ${X(13)},850 ${pt(13, 'bp')}`, RED, L, 4); tip(X(13), ROW.bp, L);
      const D = decadeBox(730, 880, buck ? 'RL1 decade box' : 'RL decade box'); M.dials = D.setDials;
      lead(`M ${m2.com.x},${m2.com.y} C ${m2.com.x},862 ${D.t1.x},862 ${D.t1.x},${D.t1.y}`, BLK, L, 4);
      const dEnd = buck ? pt(17, 'j') : pt(17, 'bn'), dPath = `M ${D.t2.x},${D.t2.y} C ${D.t2.x},800 ${X(17)},${buck ? 790 : 860} ${dEnd}`;
      M.dLead = el('g', {}, bb); lead(dPath, BLK, M.dLead, 4); tip(X(17), buck ? ROW.j : ROW.bn, M.dLead);
      M.dLoose = el('g', {}, bb);
      lead(`M ${D.t2.x},${D.t2.y} C ${D.t2.x},860 ${D.t2.x + 10},862 ${D.t2.x + 30},866`, BLK, M.dLoose, 4);
      el('text', { x: D.t2.x + 36, y: 870, 'font-size': 12, style: 'fill: var(--colour-label)' }, M.dLoose, 'unplugged');
      const m1 = meter(730, 22, 'M1', 'DC V', 'V', 'bottom'); M.M1 = m1.lcd;     // top right: red on the output strip (14b)
      lead(`M ${m1.red.x},${m1.red.y} C ${m1.red.x},${m1.red.y + 110} ${X(14)},${ROW.b - 140} ${pt(14, 'b')}`, RED, L, 4); tip(X(14), ROW.b, L);
      lead(`M ${m1.com.x},${m1.com.y} C ${m1.com.x},${m1.com.y + 50} ${X(16)},${ROW.tn - 60} ${pt(16, 'tn')}`, BLK, L, 4); tip(X(16), ROW.tn, L);
      M.gBb = makeGauge(bb, 940, 95, 1.5, 15);                               // C3 charge gauge, right of M1
      M.gCtBb = makeGauge(bb, 80, 960, 1.5, 15);                             // C2 (Ct) charge gauge, bottom left

      const SG = el('g', {}, bb);
      miniScope(SG, buck ? 190 : 360, 880, 0, X(buck ? 8 : 7), ROW.j, 0);                 // CH1 on the switch pin
      miniScope(SG, buck ? 360 : 190, 880, 2, (buck ? X(11) : X(5.5)) + (buck ? 45 : 30), ROW.g, 0, true);   // CH3: a current probe round L1, clear of its label
      miniScope(SG, 545, 22, 1, X(14), ROW.a, -30);

      // ── conventional current ──
      const rail = [[m3ToRail, RED], [`M ${pt(1, 'tp')} L ${pt(2, 'tp')} L ${pt(2, 'a')} L ${pt(2, 'c')} L ${pt(4, 'c')}`]];
      addFlow('in', [[redToM3, RED]], 0.1);
      addFlow('load', [[`M ${pt(14, 'j')} L ${pt(14, 'bp')} L ${pt(13, 'bp')}`, RED], [`M ${pt(13, 'bp')} C ${X(13)},850 ${m2.red.x},850 ${m2.red.x},${m2.red.y}`],
        [`M ${m2.com.x},${m2.com.y} C ${m2.com.x},862 ${D.t1.x},862 ${D.t1.x},${D.t1.y}`], [dPath],
        ...(buck ? [[`M ${pt(17, 'j')} L ${pt(17, 'h')} L ${pt(21, 'h')} L ${pt(21, 'j')} L ${pt(21, 'bn')}`]] : []), [`M ${pt(buck ? 21 : 17, 'bn')} L ${pt(22, 'bn')}`, NEG], [edgePathUp()]], 0.1);
      addFlow('cap', [[`M ${pt(14, 'h')} L ${pt(14, 'i')} L ${pt(15, 'i')} L ${pt(15, 'j')} L ${pt(15, 'bn')}`]], 0.1);
      // feedback divider (R2/R3 buck, R3/R4 boost): output strip 14 → row d → 10 (FB) → row c → 13 → 13tn
      addFlow('div', [[`M ${pt(14, 'f')} L ${pt(14, 'e')} L ${pt(14, 'd')} L ${pt(10, 'd')} L ${pt(10, 'c')} L ${pt(13, 'c')} L ${pt(13, 'a')} L ${pt(13, 'tn')}`]], 0.02);
      // C2 (Ct): pin 3 (9f) → C2 → col 10, which is pin 4's strip, so the loop closes inside the chip; it reverses on the discharge
      const cr = buck ? 'i' : 'j', cxm = (X(9) + X(10)) / 2;
      addFlow('ct', [[`M ${pt(9, 'f')} L ${pt(9, cr)} L ${cxm - 6},${ROW[cr] - 22} L ${cxm + 6},${ROW[cr] - 22} L ${pt(10, cr)} L ${pt(10, 'f')}`]], 4e-5);
      FLOWS.ct.minI = 1e-6;
      addFlow('ret', [[`M ${pt(22, 'tn')} L ${pt(1, 'tn')}`, NEG], [`M ${pt(1, 'tn')} C ${X(1) - 30},${ROW.tn} ${mod.blk.x + 30},${mod.blk.y} ${mod.blk.x},${mod.blk.y}`, NEG]], 0.1);
      if (buck) {
        addFlow('on', [...rail, [`M ${pt(4, 'c')} L ${pt(4, 'e')} L ${pt(4, 'f')} L ${pt(4, 'h')} Q ${X(5.5)},${ROW.h - 22} ${pt(7, 'h')} L ${pt(7, 'f')} L ${X(7.5)},${CY} L ${pt(8, 'f')} L ${pt(8, 'g')}`]], 0.1);
        addFlow('diode', [[`M ${pt(5, 'bn')} L ${pt(5, 'j')} L ${pt(5, 'i')} L ${pt(8, 'i')} L ${pt(8, 'g')}`]], 0.1);
        addFlow('coil', [[`M ${pt(8, 'g')} L ${pt(14, 'g')} L ${pt(14, 'h')}`]], 0.1);
      } else {
        addFlow('coil', [...rail, [`M ${pt(4, 'c')} L ${pt(4, 'e')} L ${pt(4, 'f')} L ${pt(4, 'g')} L ${pt(7, 'g')}`]], 0.1);
        addFlow('on', [[`M ${pt(7, 'g')} L ${pt(7, 'f')} L ${X(7.5)},${CY} L ${pt(8, 'f')} L ${pt(8, 'j')} L ${pt(8, 'bn')}`]], 0.1);
        addFlow('diode', [[`M ${pt(7, 'g')} L ${pt(7, 'h')} L ${pt(14, 'h')}`]], 0.1);
      }
    }

    // ═══════════════════ CIRCUIT DIAGRAM ═══════════════════
    function chip(x1, y1, x2, y2) {
      el('rect', { x: x1, y: y1, width: x2 - x1, height: y2 - y1, rx: 3, style: 'fill: var(--colour-component-fill); stroke: var(--colour-text)', 'stroke-width': 2 }, sch);
      txt((x1 + x2) / 2, (y1 + y2) / 2 + 5, 'ckt-value', 'MC34063');
    }
    function drawSchematic() {
      sch.replaceChildren();
      const buck = mode === 'buck', T = 40, B = 740, c = CFG[mode], Y = y => T + (y - T) * (B - T) / 310;   // laid out on a 40…350 grid, stretched
      const mB = T + 210, XC = schModule(T, mB, 'C1', buck ? '' : '100 µF', buck);   // the module stays compact at the top left
      wire(`${XC},${mB} ${XC},${B} ${(buck ? 720 : 820) + 260},${B}`);   // its − bends down to the 0 V line, out to the load (xr below)
      // R1 and the node after it
      // M3 (input current), then R1 and the node after it
      wire(`${XC},${T} 262,${T}`); meterSym(282, T, 'A', 'M3', 282, T - 28, 'middle'); wire(`302,${T} 330,${T}`);
      hres(370, T); wire(`410,${T} 420,${T}`); dot(420, T);
      txt(370, T - 22, 'ckt-r-label', 'R1'); txt(370, T + 34, 'ckt-value', '0.22 Ω');
      const cx1 = 430, cx2 = 580, cy1 = Y(210) - 70, cy2 = cy1 + 140;   // the chip keeps its size; pins 6 / 5 / 2 at cy1 + 50 / 60 / 100
      dot(316, T); wire(`316,${T} 316,${cy1 + 50} 430,${cy1 + 50}`);         // pin 6 Vcc, before R1
      chip(cx1, cy1, cx2, cy2);
      const pinLab = (x, y, s, an = 'middle') => txt(x, y, 'ckt-pin', s, an);
      pinLab(cx1 + 6, cy1 + 54, 'Vcc 6', 'start');
      wire(`420,${T} 460,${T} 460,${cy1}`); pinLab(460, cy1 + 16, '7');      // pin 7 Ipk
      wire(`470,${cy2} 470,${B}`); dot(470, B); pinLab(470, cy2 - 6, '4');   // pin 4 GND
      const nc = (cy2 + B) / 2;
      wire(`540,${cy2} 540,${nc - 4}`); ncap(540, nc); wire(`540,${nc + 4} 540,${B}`); dot(540, B); pinLab(540, cy2 - 6, '3');
      txt(556, nc + 8, 'ckt-cap-label', 'C2', 'start'); txt(556, nc + 26, 'ckt-value', '1 nF', 'start');
      M.gCtSch = makeGauge(sch, 400, nc, 1, 13);                              // C2 (Ct) charge gauge, below the chip
      const fb = cy1 + 60, se = cy1 + 100;
      pinLab(cx2 - 6, fb + 4, '5 FB', 'end'); pinLab(cx2 - 6, se + 4, '2 SE', 'end');
      if (buck) {
        wire(`460,${T} 560,${T}`); dot(460, T);
        wire(`510,${T} 510,${cy1}`); dot(510, T); pinLab(510, cy1 + 16, '8');
        wire(`560,${T} 560,${cy1}`); pinLab(560, cy1 + 16, '1');
        // SE → switch node: L1 up to the output line, D1 down to 0 V
        const l = (T + se) / 2, dd = (se + B) / 2;
        wire(`${cx2},${se} 640,${se}`); dot(640, se);
        shape('inductor-shape', 640, l, 'rotate(-90)'); wire(`640,${l + 50} 640,${se}`); wire(`640,${l - 50} 640,${T} 960,${T}`);
        txt(660, l - 4, 'ckt-l-label', 'L1', 'start'); txt(660, l + 14, 'ckt-value', '8.2 mH', 'start');
        wire(`640,${se} 640,${dd - 25}`); shape('diode-up', 640, dd); wire(`640,${dd + 25} 640,${B}`); dot(640, B);
        txt(660, dd + 6, 'ckt-diode-label', 'D1', 'start');
        chLabel(cx2 + 30, se + 30, 0, 'middle', '', { box: true, at: [640, se] }); chLabel(612, l + 4, 2, 'end', '', { box: true });        // CH1 on SE (pin 2), CH3 on L1's current
      } else {
        // R2 180 Ω from the node to pin 8; pin 1 (SC) to the switch node after L1; SE to 0 V
        const r2 = (T + cy1) / 2, jy = cy1 - 20;
        wire(`460,${T} 510,${T}`); dot(460, T);
        wire(`510,${T} 510,${r2 - 40}`); vres(510, r2 - 40); wire(`510,${r2 + 40} 510,${cy1}`); pinLab(510, cy1 + 16, '8');
        txt(530, r2 - 2, 'ckt-r-label', 'R2', 'start'); txt(530, r2 + 16, 'ckt-value', '180 Ω', 'start');
        wire(`510,${T} 600,${T}`); dot(510, T); shape('inductor-shape', 650, T); wire(`700,${T} 740,${T}`); dot(740, T);
        txt(650, T - 18, 'ckt-l-label', 'L1 5 mH');
        wire(`560,${cy1} 560,${jy} 740,${jy} 740,${T}`); pinLab(560, cy1 + 16, '1');
        wire(`${cx2},${se} 610,${se} 610,${B}`); dot(610, B);
        shape('diode-right', 775, T); wire(`800,${T} 980,${T}`); txt(775, T - 18, 'ckt-diode-label', 'D1');
        chLabel(572, jy - 10, 0, 'start', '', { box: true, at: [560, jy] }); chLabel(650, T + 30, 2, 'middle', '', { box: true });         // CH1 on SC (pin 1), CH3 on L1's current
      }
      // divider, C3, meters, load
      const xd = buck ? 720 : 820, xc3 = xd + 60, xm1 = xc3 + 60, xm2 = xm1 + 70, xr = xm2 + 70;
      const ra = Y(110), rb = Y(215), tap = (ra + rb) / 2, yc3 = Y(180), ym1 = Y(110);
      dot(xd, T); wire(`${xd},${T} ${xd},${ra - 40}`); vres(xd, ra - 40); wire(`${xd},${ra + 40} ${xd},${rb - 40}`); vres(xd, rb - 40); wire(`${xd},${rb + 40} ${xd},${B}`); dot(xd, B); dot(xd, tap);
      txt(xd + 20, ra - 4, 'ckt-r-label', buck ? 'R2' : 'R3', 'start'); txt(xd + 20, ra + 14, 'ckt-value', buck ? '15 kΩ' : '47 kΩ', 'start');
      txt(xd - 20, rb - 3, 'ckt-r-label', buck ? 'R3' : 'R4', 'end'); txt(xd - 20, rb + 15, 'ckt-value', '1.5 kΩ', 'end');
      wire(`${cx2},${fb} ${xd - 30},${fb} ${xd - 30},${tap} ${xd},${tap}`);
      dot(xc3, T); wire(`${xc3},${T} ${xc3},${yc3 - 4}`); ecap(xc3, yc3); wire(`${xc3},${yc3 + 8} ${xc3},${B}`); dot(xc3, B);
      txt(xc3 + 18, yc3 + 16, 'ckt-cap-label', 'C3', 'start'); txt(xc3 + 10, yc3 + 34, 'ckt-value', '100 µF', 'start');
      M.gSch = makeGauge(sch, xc3 + 110, Y(180), 1, 13);                         // C3 charge gauge, beside C3
      wire(`${xm1},${T} ${xm1},${ym1 - 20}`); wire(`${xm1},${ym1 + 20} ${xm1},${B}`); dot(xm1, T); dot(xm1, B);
      meterSym(xm1, ym1, 'V', 'M1', xm1 - 4, ym1 + 47, 'end');
      wire(`${xm1},${T} ${xr},${T}`); meterSym(xm2, T, 'A', 'M2', xm2, T - 28, 'middle');
      schLoad(xr, T, B, rl1, buck, buck ? 'RL1' : 'RL');
      txt(xm1 + 20, T - 14, 'ckt-block', 'Vout', 'start');
      chLabel(xd + 12, T - 14, 1, 'start', '', { box: true, at: [xd, T] });                                  // CH2 on the output (AC: the ripple)
      tag(40, B + 34, `<span class="v">C1</span> = ${n2(S.vcDC)} V`, 'left', 170);
      tag(220, B + 34, `<span class="i">M3</span> = ${mA(S.iinDC)} mA`, 'left', 180);
      tag(410, B + 34, `<span class="v">M1</span> = ${n2(S.voDC)} V`, 'left', 170);
      tag(590, B + 34, `<span class="i">M2</span> = ${mA(S.ilDC)} mA`, 'left', 180);
      fitSch();
    }

    // ═══════════════════ SCOPE ═══════════════════
    const nice = (x, list) => list.find(v => x <= v) || list[list.length - 1];
    function setScopeChans() {
      const s = S, buck = mode === 'buck';
      const v2 = nice(Math.max(s.voRpp, 0.005) / 5, [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2]);
      const i3 = nice(Math.max(s.iLmax, 0.002) / 6, [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5]);
      const fmtV = v => v < 1 ? (v * 1000) + ' mV/div' : v + ' V/div', fmtI = i => (i * 1000) + ' mA/div';
      SCOPE.chans = [
        { name: 'CH1', short: buck ? 'SE (pin 2)' : 'SC (pin 1)', col: CH_COL[0][0], lc: CH_COL[0][1], label: buck ? 'switch: SE, pin 2' : 'switch: SC, pin 1', vdiv: buck ? 5 : 10, zero: 7, mark: '0', vtext: (buck ? 5 : 10) + ' V/div DC', f: t => rat(s.rec.vsw, t) },
        { name: 'CH2', short: 'Vout ripple', col: CH_COL[1][0], lc: CH_COL[1][1], label: 'Vout, AC', vdiv: v2, zero: 4, mark: 'avg', vtext: fmtV(v2) + ' AC', f: t => rat(s.rec.vo, t) - s.voRecAvg },
        { name: 'CH3', short: 'L1 current', col: CH_COL[2][0], lc: CH_COL[2][1], label: 'L1 current (probe)', vdiv: i3, zero: 7, mark: '0', vtext: fmtI(i3), f: t => rat(s.rec.iL, t) }
      ];
      SCOPE.minis.forEach(m => m.ch = SCOPE.chans[m.k]);                 // each mini keeps its own channel
    }
    function scopeText() {
      const s = S, buck = mode === 'buck', skip = s.cycles ? (1 - s.pulses / s.cycles) * 100 : 0;
      let h = `<span class="ch1">CH1</span> the switch pin: ${buck ? `about ${n1(s.vcDC - 1.1)} V while the switch is on, about −0.3 V (D1 conducting) when it's off` : `about 0.5 V while the switch is on, ${n1(s.voDC + 0.35)} V (D1 conducting into C3) when it's off`}.
        Average on-time ${(s.duty * 100).toFixed(0)} % of the time; ${skip < 1 ? 'a pulse every oscillator cycle' : `${skip.toFixed(0)} % of oscillator cycles have no pulse at all`}${s.limited ? '; some pulses are cut short by the current limit' : ''}<br>`;
      h += `<span class="ch2">CH2</span> Vout ripple: ${(s.voRpp * 1000).toFixed(0)} mV p-p on ${n2(s.voDC)} V<br>`;
      h += `<span class="ch3">CH3</span> L1 current: peaks at ${mA(s.iLmax)} mA, average ${mA(s.iLDC)} mA${s.iLmax > 0 && stats(s.rec.iL).min < 1e-4 ? ' (it falls to zero between pulses: discontinuous)' : ''}<br>`;
      h += `<span class="warn">Slow motion: one oscillator cycle (${(TOSC * 1e6).toFixed(1)} µs, about ${(1 / TOSC / 1000).toFixed(0)} kHz) takes 2 s. The MC34063 doesn't vary its pulse width: it lets a pulse through only when FB (pin 5) has fallen below 1.25 V, so a lighter load gives fewer pulses.</span>`;
      document.getElementById('scopeRead').innerHTML = h;
    }

    // ═══════════════════ READINGS TABLE ═══════════════════
    const visited = new Set();
    function drawTable() {
      const c = CFG[mode];
      let h = `<tr><th>${mode === 'buck' ? 'R<sub>L1</sub> (+ 100 Ω)' : 'R<sub>L</sub>'}</th><th>C1 (V)</th><th>M3 in (mA)</th><th>M1 Vout (V)</th><th>M2 (mA)</th><th>Duty (%)</th><th>Ripple (mV p-p)</th><th>η (%)</th></tr>`;
      c.loads.forEach(r => {
        const s = visited.has(mode + '|' + r) ? simulate(mode, r) : null, cell = v => s ? `<td>${v(s)}</td>` : '<td>–</td>';
        h += `<tr${r === rl1 ? ' class="now"' : ''}><td>${isFinite(r) ? ohms(r) : 'no load'}</td>` + cell(s => n2(s.vcDC)) + cell(s => mA(s.iinDC)) + cell(s => n2(s.voDC)) + cell(s => mA(s.ilDC))
          + cell(s => (s.duty * 100).toFixed(0)) + cell(s => (s.voRpp * 1000).toFixed(0)) + cell(s => s.eff.toFixed(0)) + '</tr>';
      });
      document.getElementById('readTable').innerHTML = h;
    }
    document.getElementById('fillBtn').addEventListener('click', () => { CFG[mode].loads.forEach(r => visited.add(mode + '|' + r)); drawTable(); });

    // ═══════════════════ WORKED CALCULATIONS ═══════════════════
    function drawWorking() {
      const s = S, buck = mode === 'buck', c = CFG[mode], vt = vTarget(mode), RL = s.RL, vin = r2(s.vcDC);
      const top = buck ? 'R2' : 'R3', bot = buck ? 'R3' : 'R4', irl = isFinite(RL) ? vt / RL : 0, pout = vt * irl, pin = vin * s.iinDC;
      let h = '', n = 1;
      h += step(n++, `${V('V<sub>out</sub>')} = 1.25 V × (${frac(R(top), R(bot))} + 1) = 1.25 V × (${frac(c.Rtop / 1000 + ' kΩ', '1.5 kΩ')} + 1) = ${res(n2(vt) + ' V')}: the MC34063 holds FB (pin 5) at 1.25 V`, `meter: M1 = ${n2(s.voDC)} V`);
      h += step(n++, `${V('V<sub>in</sub>')} = C1's average = ${res(n2(vin) + ' V')} (C1 ripple ${n2(s.vcRpp)} V p-p)`, 'simulator');
      h += isFinite(RL) ? step(n++, `${I('I<sub>RL</sub>')} = ${frac(V('V<sub>out</sub>'), R('R<sub>L</sub>'))} = ${frac(n2(vt) + ' V', RL + ' Ω')} = ${res(mA(irl) + ' mA')}${buck ? ` (R<sub>L</sub> = ${rl1} Ω + 100 Ω)` : ''}`, `meter: M2 = ${mA(s.ilDC)} mA`)
        : step(n++, `No load: ${I('I<sub>RL</sub>')} = 0; only the divider (${mA(vt / (c.Rtop + c.Rbot))} mA) loads the output`);
      h += buck ? step(n++, `Buck: ${V('V<sub>out</sub>')} = D × ${V('V<sub>in</sub>')}, so D = ${frac(V('V<sub>out</sub>'), V('V<sub>in</sub>'))} = ${frac(n2(vt) + ' V', n2(vin) + ' V')} = ${res((vt / vin * 100).toFixed(0) + ' %')}`, `simulator: ${(s.duty * 100).toFixed(0)} % on average; the switch and D1 drop a little, so it needs a bit more`)
        : step(n++, `Boost: ${V('V<sub>out</sub>')} = ${frac(V('V<sub>in</sub>'), '1 − D')}, so D = 1 − ${frac(V('V<sub>in</sub>'), V('V<sub>out</sub>'))} = 1 − ${frac(n2(vin) + ' V', n2(vt) + ' V')} = ${res(((1 - vin / vt) * 100).toFixed(0) + ' %')}`, `simulator: ${(s.duty * 100).toFixed(0)} % on average`);
      h += step(n++, `Current limit: the switch turns off early when R1 drops 0.3 V: ${I('I<sub>pk</sub>')} = ${frac('0.3 V', '0.22 Ω')} = ${res('1.36 A')}`, `simulator: L1 peaks at ${mA(s.iLmax)} mA`);
      if (isFinite(RL)) {
        h += step(n++, `${Pw('P<sub>out</sub>')} = ${V('V<sub>out</sub>')} × ${I('I<sub>RL</sub>')} = ${n2(vt)} V × ${mA(irl)} mA = ${res((pout * 1000).toFixed(0) + ' mW')}; ${Pw('P<sub>in</sub>')} = ${V('V<sub>in</sub>')} × ${I('I<sub>in</sub>')} = ${n2(vin)} V × ${mA(s.iinDC)} mA = ${res((pin * 1000).toFixed(0) + ' mW')}`, 'M1, M2, M3');
        h += step(n++, `η = ${frac(Pw('P<sub>out</sub>'), Pw('P<sub>in</sub>'))} × 100 = ${frac((pout * 1000).toFixed(0) + ' mW', (pin * 1000).toFixed(0) + ' mW')} × 100 = ${res((pout / pin * 100).toFixed(0) + ' %')}`);
        const nl = simulate(mode, Infinity), vnl = r2(nl.voDC), vfl = r2(s.voDC);
        h += step(n++, `Load regulation, no load to this load: ${frac(n2(vnl) + ' V − ' + n2(vfl) + ' V', n2(vfl) + ' V')} × 100 = ${res(((vnl - vfl) / vfl * 100).toFixed(2) + ' %')}`, 'M1 readings');
      }
      h += buck ? note(`<b>Buck:</b> when the switch (inside the MC34063, between pins 1 and 2) is on, C1 drives current through L1 into C3 and the load, and L1 stores energy. When it switches off, L1 keeps the current flowing, now round through D1 (CH1 drops just below 0 V). L1 and C3 average the pulses into a steady, lower DC voltage.
          Compare M3 with M2: the input current is <i>less</i> than the output current, because the output voltage is lower. A linear regulator (Weeks 1–4) can never do that: its input current is always at least its output current.`)
        : note(`<b>Boost:</b> when the switch is on, pin 1 is pulled to 0 V and current builds up in L1 straight from C1. When it switches off, L1's voltage adds to C1's and drives current through D1 into C3, so C3 charges above the input: here to about 40 V from about ${n1(vin)} V.
          The input current (M3) is now far more than the output current (M2). Note R2 (180 Ω): it sets the drive for the switch, and its current (about ${mA((vin - 1) / 180)} mA while the switch is on) is a big part of the losses at light loads.`);
      h += note(`Assumed: Ct = 1 nF gives about ${(1 / TOSC / 1000).toFixed(0)} kHz (25 µs charge, 4.2 µs discharge), its voltage ramping between ${VCL} V and ${VCH} V; D1 a 1N5819 in both circuits; ${buck ? 'the module’s C1 1000 µF; the output capacitor is called C3 here (Figure 1 labels both this and the 1 nF timing capacitor “C2”).' : 'C1 100 µF, as drawn; R_L is a decade box (Figure 2 shows no load).'}`);
      document.getElementById('working').innerHTML = h;
    }

    // ═══════════════════ INTRO ═══════════════════
    function drawIntro() {
      document.getElementById('intro').innerHTML = mode === 'buck'
        ? `<p><b>A buck (step-down) converter with the MC34063</b> (Figure 1). The MC34063 contains the switch, an oscillator (its speed set by C2 on pin 3), a 1.25 V reference and a comparator. R2 and R3 feed a sample of Vout to FB (pin 5); whenever it is below 1.25 V the next oscillator cycle turns the switch on. R1 (0.22 Ω) senses the switch current for the current limit.</p>
           <p>Watch the switch pin (CH1), the output ripple (CH2) and L1's current (CH3) in slow motion. Step the decade box and see the pulses come more often as the load rises, while M1 stays near 13.75 V. Switch to <b>Boost</b> for Figure 2.</p>`
        : `<p><b>A boost (step-up) converter with the MC34063</b> (Figure 2). Same IC, rearranged: L1 now sits between the supply and the switch (pin 1), the switch's emitter (pin 2) goes to 0 V, and D1 feeds the output. R3 and R4 set Vout = 1.25 × (47k ÷ 1.5k + 1) ≈ 40 V, from about 20 V in.</p>
           <p>Step the load and compare the input current (M3) with the output current (M2), and the efficiency in the worked calculations. Switch back to <b>Buck</b> for Figure 1.</p>`;
    }

    // ═══════════════════ CONTROLS ═══════════════════
    let setMode, setLoad, setScopeSeg;
    function buildLoadSeg() {
      const seg = document.getElementById('segLoad'); seg.replaceChildren();
      setLoad = segButtons('segLoad', CFG[mode].loads.map(r => [r, isFinite(r) ? (r >= 1000 ? r / 1000 + ' kΩ' : r + ' Ω') : 'No load']), r => { rl1 = r; refresh(); });
      document.getElementById('loadLabel').innerHTML = mode === 'buck' ? 'R<sub>L1</sub> decade box' : 'R<sub>L</sub> decade box';
    }
    function refresh(rebuild) {
      S = simulate(mode, rl1); visited.add(mode + '|' + rl1);
      setScopeChans();
      if (rebuild) { buildBoard(); buildLoadSeg(); drawIntro(); }
      setMode(mode); setLoad(rl1); M.dials(rl1);
      M.dLead.style.display = isFinite(rl1) ? '' : 'none'; M.dLoose.style.display = isFinite(rl1) ? 'none' : '';
      M.M1.textContent = n2(S.voDC); M.M2.textContent = mA(S.ilDC); M.M3.textContent = mA(S.iinDC);
      setScopeChans(); if (rebuild) buildScope(); scopeSetup(); scopeText(); drawSchematic(); drawWorking(); drawTable();
    }
    setMode = segButtons('segMode', [['buck', 'Buck · Figure 1'], ['boost', 'Boost · Figure 2']], m => { if (m === mode) return; mode = m; rl1 = CFG[m].def; refresh(true); });

    SCOPE.tdiv = 10e-6; SCOPE.tlabel = '10 µs/div';
    ANIM.slow = 2 / TOSC;
    ANIM.simT = 0;
    ANIM.show = t => {
      const s = S, on = rat(s.rec.on, t) > 0.5, iL = rat(s.rec.iL, t), il = s.ilDC, iin = rat(s.rec.iin, t);
      const vo = rat(s.rec.vo, t), full = mode === 'buck' ? 17.5 : 50;     // gauge full scale: about 1.25 × the set output
      [M.gSch, M.gBb].forEach(g => g && g.set(vo / full, rat(s.rec.ic, t) > 0, 'C3 ' + vo.toFixed(2) + ' V'));
      const vct = rat(s.rec.vct, t), chg = rat(s.rec.ch, t) > 0.5;              // C2 gauge: full = 1.25 V, the top of the ramp
      [M.gCtSch, M.gCtBb].forEach(g => g && g.set(vct / VCH, chg, 'C2 ' + vct.toFixed(2) + ' V'));
      const ict = chg ? CT * (VCH - VCL) / TC : -CT * (VCH - VCL) / TD;      // about +20 µA charging, −120 µA discharging
      return mode === 'buck'
        ? { div: s.idivDC, ct: ict, in: s.iinDC, on: on ? iL : 0, diode: on ? 0 : iL, coil: iL, cap: rat(s.rec.ic, t), load: il, ret: s.iinDC }
        : { div: s.idivDC, ct: ict, in: s.iinDC, coil: iL, on: on ? iL : 0, diode: on ? 0 : iL, cap: rat(s.rec.ic, t), load: il, ret: s.iinDC };
    };
    refresh(true);
    startAnim();
