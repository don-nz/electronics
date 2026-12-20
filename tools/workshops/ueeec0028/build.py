#!/usr/bin/env python3
"""Build the UEEEC0028 Workshops pages: core.html + core.js + one week script each.

Edit core.html / core.js / wNN.js here, then run:  python3 tools/workshops/ueeec0028/build.py  [week numbers, e.g. 6 7]
"""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[2] / 'cert_iii' / 'UEEEC0028' / 'workshops'
MU = '<span style="text-transform:none">µ</span>'      # µ inside the uppercase header would show as "M"

SCOPE_ROW = '''      <div class="ctl-row">
        <div><span class="seg-label">Scope</span><div class="mode-seg" id="segScope" style="display:inline-flex"></div></div>
        <div class="layout-opt"><span class="seg-label">Layout</span>
          <div class="mode-seg" id="segLayout" style="display:inline-flex">
            <button type="button" data-layout="stack" class="active">Stacked</button>
            <button type="button" data-layout="side">Side by side</button>
          </div>
        </div>
        <div class="mode-seg"><button type="button" id="playBtn">Pause</button></div>
        <span class="live-state">{slow}</span>
      </div>'''
SLOW50 = 'Slow motion: one 50 Hz cycle every 2 s'

def seg_row(label, seg_id, extra=''):
    return f'''      <div class="ctl-row">
        <div><span class="seg-label">{label}</span><div class="mode-seg" id="{seg_id}" style="display:inline-flex;flex-wrap:wrap"></div></div>{extra}
      </div>'''

FAULT_ROWS = seg_row('Fault', 'segFault', '\n        <div class="mode-seg"><button type="button" id="mysteryBtn">Mystery fault</button></div>') + '''
      <div class="ctl-row" id="mysteryRow" hidden>
        <span class="seg-label">Which part has failed?</span>
        <select id="guess"><option value="">choose…</option></select>
        <div class="mode-seg"><button type="button" id="checkBtn">Check</button><button type="button" id="revealBtn">Show me</button></div>
      </div>
      <div class="fault-box" id="guessResult"></div>'''

WEEKS = [
    dict(WEEK='1', NAME='Zener-Referenced Series Regulator', file='week_01_series_regulator.html', SRC='w12.js', LAYOUT='wide',
         SUBTITLE=f'Unregulated Module · Q1, R1 560 Ω &amp; 15 V Zener · Decade-Box Load · V<sub>out</sub>, P<sub>Q1</sub> &amp; Load Regulation',
         CONTROLS=seg_row('R<sub>L1</sub> decade box', 'segLoad') + '\n' + SCOPE_ROW.format(slow=SLOW50),
         BBVIEW='0 0 1000 1050', TABLENOTE='A row fills in when you choose that decade-box setting.',
         ARIA='A breadboard series regulator fed by the unregulated module: Q1 with R1 and a 15 volt zener on its base, R2 across the output, and a decade-box load through an ammeter, with voltmeters across the output',
         SCOPEARIA='Oscilloscope: CH1 on C1, CH2 on the output',
         NOTES='''  Figure 1: 15 V AC → unregulated P/S module (W04 + C1) → Q1 (collector), R1 560 Ω + D1 15 V on its base, R2 10 kΩ across
  the output, M1 (DC V) across it, M2 (DC mA) in series with R_L1 (decade box, start at 2.4 kΩ) + R_L2 100 Ω.
  ASSUMED (not on the drawing): module C1 1000 µF; Q1 a TIP31C (β 80); D1 1N4744A-like (15.0 V at 17 mA, 5 Ω). M3 (AC V)
  across the output is an addition, as on the UEEEC0075 weeks. Model: module stepped through time (core.js moduleCycle),
  the regulator solved at each instant (exponential V_BE, base current β 80). Working: V_B = V_D1, V_out = V_B − 0.6 V,
  P_Q1 = V_CE × I_RL, I_R1 = (V_in − V_D1) ÷ R1, load regulation, "(meter: x)" after each step.'''),
    dict(WEEK='2', NAME='Series Regulator Faults', file='week_02_series_regulator_faults.html', SRC='w12.js', LAYOUT='wide',
         SUBTITLE='The Week 1 Regulator with R<sub>L</sub> 1 kΩ · Voltmeters at TP1–TP3 · Seven Faults · Mystery Fault to Diagnose',
         CONTROLS=FAULT_ROWS + '\n' + SCOPE_ROW.format(slow=SLOW50),
         BBVIEW='0 0 1000 1050', TABLENOTE='A row fills in when you choose that fault (a mystery fault is added once it is solved).',
         ARIA='A breadboard series regulator with a 1 kilohm load and an ammeter, and a voltmeter on each of three test points',
         SCOPEARIA='Oscilloscope: CH1 on C1, CH2 on the output',
         NOTES='''  Figure 1 (second sheet): the Week 1 regulator without R2, R_L 1 kΩ, ammeter in series with it. Added: a DC voltmeter on each
  test point (TP1 C1 +, TP2 Q1 base, TP3 output) and the open-loop faults of learner-guide Section 2: R1 open, D1 open,
  D1 short, Q1 open, Q1 C–E short, RL open, C1 dried out (1 µF left). Same assumed parts and model as Week 1.'''),
    dict(WEEK='3', NAME='BJT Error-Amp Regulator', file='week_03_bjt_error_amp.html', SRC='w03.js', LAYOUT='wide',
         SUBTITLE='Unregulated Module · Q1 Pass Transistor &amp; Q2 Error Amp · ZD Reference · RV1 Sets V<sub>out</sub> · Decade-Box Load · Closed Loop',
         CONTROLS=seg_row('R<sub>L1</sub> decade box', 'segLoad') + '''
      <div class="ctl-row">
        <span class="seg-label">RV1 wiper</span><input type="range" id="rv1" min="0" max="100" step="5"><span class="live-state" id="rvVal"></span>
      </div>''' + '\n' + SCOPE_ROW.format(slow=SLOW50),
         BBVIEW='0 0 1000 1050', TABLENOTE='A row fills in when you choose that decade-box setting (the table is for the RV1 setting shown).',
         ARIA='A breadboard series regulator with a BJT error amplifier: pass transistor Q1, error amplifier Q2 with a zener on its emitter, a sample divider with trimpot RV1, smoothing capacitors, and a decade-box load with meters',
         SCOPEARIA='Oscilloscope: CH1 on C1, CH2 on the output',
         NOTES='''  Figure 1 (no values on the drawing): bridge + C1 (here the unregulated module), R8 across C1, R1 + R2 (C2 at their middle)
  feeding Q1's base and Q2's collector, R4 + R5 (C3 at their middle) feeding ZD and Q2's emitter, R6 / RV1 / R7 sample
  divider with the wiper on Q2's base, Q1 pass transistor. EVERY VALUE IS ASSUMED: R1 = R2 = R5 = 470 Ω, R4 1 kΩ,
  R6 = R7 = 2.7 kΩ, RV1 1 kΩ, R8 4.7 kΩ, C2 = C3 = 100 µF, ZD 5.6 V, module C1 1000 µF, Q1 TIP31C (β 80), Q2 BC548.
  V out = 6.2 × (R_above ÷ R_below + 1): 10.72 … 14.70 V. Load = decade box + 100 Ω, as Week 1 (also assumed).
  Model: C2 and C3 hold their nodes at the DC values (three passes); Q2 exponential, ZD soft knee.'''),
    dict(WEEK='4', NAME='Op-Amp Series Regulator', file='week_04_opamp_regulator.html', SRC='w04.js', LAYOUT='wide',
         SUBTITLE='Unregulated Module · 741 Error Amp, D1 6V2, R2 3k3 / R3 2k2 · Q1 Pass Transistor · Five Test Points · Closed-Loop Regulation',
         CONTROLS=seg_row('R<sub>L</sub>', 'segLoad') + '\n' + seg_row('M1 red probe on', 'segTP') + '\n' + SCOPE_ROW.format(slow=SLOW50),
         BBVIEW='0 0 1000 866', TABLENOTE='A row fills in when you choose that load.',
         ARIA='A breadboard series regulator with a 741 op-amp error amplifier, a 6.2 volt zener reference, a two-resistor sample divider, a pass transistor and a load, with a voltmeter whose red probe moves between five test points',
         SCOPEARIA='Oscilloscope: CH1 on C1, CH2 on the output',
         NOTES='''  Figure 1: unregulated P/S module (W04 + C1) → Q1 collector and the op amp's Vcc; R1 1 kΩ + D1 6V2 → op amp +; R2 3k3 /
  R3 2k2 sample divider → op amp −; op amp out → Q1 base; RL 4k7. V out = 6.2 × (3.3 ÷ 2.2 + 1) = 15.5 V.
  ASSUMED: module C1 1000 µF; op amp a 741 (DIP-8; output within 1.5 V of its supply, 1.7 mA supply current, gain 2 × 10⁵);
  Q1 a TIP31C (β 80); D1 6.2 V with 2 Ω slope. Added: M1 as a roving DC voltmeter at five test points, and other loads
  (1 kΩ … 100 Ω, removed) to show load regulation and the op amp's headroom (it runs out at 100 Ω).'''),
    dict(WEEK='6', NAME='PWM Buck Converter', file='week_06_pwm_buck.html', SRC='w06.js', LAYOUT='wide',
         SUBTITLE='+10 V Supply · PWM Block Set by RV1 · Q2 BC548 Drives Q1 TIP32C · L1, D2 &amp; C1 Filter · V<sub>out</sub> = D × V<sub>in</sub>',
         CONTROLS=seg_row('R<sub>L</sub>', 'segLoad') + '''
      <div class="ctl-row">
        <span class="seg-label">RV1 wiper</span><input type="range" id="rv1" min="0" max="100" step="10"><span class="live-state" id="rvVal"></span>
      </div>
      <div class="ctl-row">
        <div class="layout-opt"><span class="seg-label">Layout</span>
          <div class="mode-seg" id="segLayout" style="display:inline-flex">
            <button type="button" data-layout="stack" class="active">Stacked</button>
            <button type="button" data-layout="side">Side by side</button>
          </div>
        </div>
        <div class="mode-seg"><button type="button" id="playBtn">Pause</button></div>
        <span class="live-state">Slow motion: one 50 kHz PWM cycle every 2 s</span>
      </div>''',
         BBVIEW='0 0 1000 1040', TABLENOTE='A row fills in when you set RV1 to that position (the table is for the load shown).',
         ARIA='A breadboard PWM buck converter on a 10 volt bench supply: a zener-fed PWM block with a trimpot on its control input, a BC548 driving a TIP32C switch, a Schottky diode, an inductor with a resistor across it, an output capacitor and a load, with an input ammeter, a control-voltage meter and an output voltmeter',
         SCOPEARIA='Oscilloscope: CH1 on the PWM output, pin 4, CH2 on the collector of Q1, CH3 the inductor current',
         NOTES='''  Figure (PWM buck): +10 V DC → R1 1 kΩ + D1 3V9 → PWM block +VDD (pin 2), common pin 7; RV1 20k across D1, wiper → pin 5;
  pin 4 → R2 1 kΩ → Q2 BC548 (emitter 0 V) → R3 100 Ω → Q1 TIP32C base (emitter +10 V); Q1 collector = switch node → L1 8.2 mH
  → Vout, R4 10 kΩ across L1, D2 1N5819 switch node → 0 V, C1 100 µF, RL 1 kΩ.
  ASSUMED: the PWM block (no part number on the drawing) runs at 50 kHz and compares pin 5 with a 0 → V_DD ramp, so
  D = V_ctrl ÷ V_DD; it draws 0.5 mA and pin 4 swings to V_DD − 0.1 V. Q1 saturates at 0.1 V + 1 Ω; storage time ignored.
  Added: M1 (Vout), M2 (pin 5), M3 (supply current), loads 10 kΩ / 470 Ω / 220 Ω. Model: one switching cycle stepped
  400 times; the steady state found by Newton's method on the cycle map (so no slow LC settling to wait for).'''),
    dict(WEEK='7', NAME='MC34063 Buck &amp; Boost', file='week_07_mc34063_converters.html', SRC='w07.js', LAYOUT='wide',
         SUBTITLE='MC34063 · Buck (Figure 1) &amp; Boost (Figure 2), Switch Between Them · Switch, Ripple &amp; L1 Current on the Scope · Duty, Efficiency &amp; Load Regulation',
         CONTROLS=seg_row('Circuit', 'segMode') + '''
      <div class="ctl-row">
        <div><span class="seg-label" id="loadLabel">R<sub>L1</sub> decade box</span><div class="mode-seg" id="segLoad" style="display:inline-flex;flex-wrap:wrap"></div></div>
      </div>
      <div class="ctl-row">
        <div class="layout-opt"><span class="seg-label">Layout</span>
          <div class="mode-seg" id="segLayout" style="display:inline-flex">
            <button type="button" data-layout="stack" class="active">Stacked</button>
            <button type="button" data-layout="side">Side by side</button>
          </div>
        </div>
        <div class="mode-seg"><button type="button" id="playBtn">Pause</button></div>
        <span class="live-state">Slow motion: one 34 kHz oscillator cycle every 2 s</span>
      </div>''',
         BBVIEW='0 0 1000 1050', TABLENOTE='A row fills in when you choose that load (each circuit has its own rows).',
         ARIA='A breadboard MC34063 switching regulator fed by the unregulated module, with an inductor, a Schottky diode, an output capacitor, a feedback divider and a decade-box load, with input and output ammeters and an output voltmeter',
         SCOPEARIA='Oscilloscope: CH1 on the switch pin, CH2 on the output ripple, CH3 the inductor current',
         NOTES='''  Figure 1 (buck): unregulated P/S module → R1 0R22 → MC34063 (pins 6 Vcc; 7 Ipk; 8 DC + 1 SC to R1's far end; 2 SE → L1 8.2 mH
  → Vout and D1 to 0 V; 3 Ct 1 nF; 4 GND; 5 FB from R2 15k / R3 1k5); output capacitor 100 µF (labelled C2 on the drawing,
  as is the 1 nF; called C3 here, as on Figure 2); M1, M2, decade box + RL2 100 Ω. V out = 1.25 × (15 ÷ 1.5 + 1) = 13.75 V.
  Figure 2 (boost): W04 + C1 100 µF → R1 0R22 → L1 5 mH → pin 1 / D1 → Vout; R2 180 Ω to pin 8; pin 2 to 0 V; R3 47k /
  R4 1k5 → 40.42 V; C3 100 µF; no load drawn (decade box here).
  ASSUMED: module C1 1000 µF (Figure 1); D1 1N5819 in both; oscillator 25 µs charge / 4.2 µs discharge (about 34 kHz);
  switch drop 0.9 V + 0.3 Ω (buck, Darlington) or 0.45 V + 0.3 Ω (boost); 2.5 mA quiescent. M3 (input current) added.
  Model: the gated oscillator (a pulse only if FB < 1.25 V, ended by the oscillator or the 0.3 V current limit), stepped
  every 0.1 µs for 30 ms; the module's C1 under the converter's (constant-power) load sets V in.'''),
]

BOARD = '''    <div class="panel bb-panel">
      <div class="panel-title">On the breadboard</div>
      <svg id="bbSvg" viewBox="{{BBVIEW}}" role="img" aria-label="{{ARIA}}"></svg>
    </div>
'''
def circuit(extra=''):
    return f'''      <div class="panel ckt-panel{extra}">
        <div class="panel-title">Circuit diagram</div>
        <svg id="schSvg" viewBox="0 0 700 320" role="img" aria-label="Circuit diagram with the meter readings"></svg>
      </div>
'''
def scope(nx=10):
    w = 600 if nx == 10 else 66 + 40 * nx + 175
    return f'''      <div class="panel scope-panel">
        <div class="panel-title">Oscilloscope (slow motion)</div>
        <svg id="scopeSvg" viewBox="0 0 {w} 360" data-nx="{nx}" role="img" aria-label="{{{{SCOPEARIA}}}}"></svg>
        <div class="scope-read" id="scopeRead"></div>
      </div>
'''
# the middle of the page: board, then the diagram and scope side by side; or (wide) the diagram, the board, then a
# full-width scope with 20 divisions across
MIDDLE = {'normal': BOARD + '    <div class="two-col">\n' + circuit() + scope() + '    </div>\n',
          'wide': '    <div class="pair">\n' + circuit(' wide-ckt') + BOARD + scope(20) + '    </div>\n'}   # .pair: the Layout switch's side-by-side grid

def main():
    tpl = (HERE / 'core.html').read_text()
    core = (HERE / 'core.js').read_text()
    OUT.mkdir(exist_ok=True)
    only = sys.argv[1:]                                                 # e.g. build.py 6  → just Week 6
    for w in WEEKS:
        if only and w['WEEK'] not in only:
            continue
        script = (HERE / w['SRC']).read_text()
        page = tpl.replace('{{MIDDLE}}', MIDDLE[w.get('LAYOUT', 'normal')].rstrip('\n'))
        page = page.replace('{{CORE}}', core.rstrip()).replace('{{SCRIPT}}', script.rstrip())
        for k, v in w.items():
            if k not in ('file', 'LAYOUT'):
                page = page.replace('{{' + k + '}}', v)
        assert not re.search(r'\{\{[A-Z]+\}\}', page), 'unfilled placeholder in ' + w['file']
        (OUT / w['file']).write_text(page)
        print('wrote', w['file'])

if __name__ == '__main__':
    main()
