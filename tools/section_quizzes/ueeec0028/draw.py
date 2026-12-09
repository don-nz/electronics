#!/usr/bin/env python3
"""Draw the UEEEC0028 Section 3-8 figures into drawn.svg (beside common_defs.svg, which holds the hand-drawn Section 1-2 ones).
Run:  python3 tools/section_quizzes/ueeec0028/draw.py   then rebuild the quizzes with gen.py.
Each fig-* group is a <g> placed in the page's <defs> and shown with <use>. Reveal groups (rv*) start hidden."""
import pathlib
import re

OUT = pathlib.Path(__file__).resolve().parent / 'drawn.svg'
S = 'style="stroke: var(--colour-series)" stroke-width="2" fill="none"'


def sub(t):
    """'V_out' → V<tspan sub>out</tspan>"""
    if '_' not in t:
        return t
    a, b = t.split('_', 1)
    return f'{a}<tspan baseline-shift="sub" font-size="10">{b}</tspan>'


def n(v):
    """tidy number: 38.0 → 38"""
    return int(v) if float(v).is_integer() else round(v, 2)


def part(name, svg, at=None):
    """one component: <g data-part transform="translate(x,y)"> holding its symbol and its labels, which are drawn
    relative to (x, y); a question highlights it with focus: ['R_L'] → data-part "RL" """
    t = f' transform="translate({n(at[0])},{n(at[1])})"' if at else ''
    return f'<g data-part="{name.replace("_", "")}"{t}>{svg}</g>'


def sym(href, t=''):
    return f'<use href="#{href}"' + (f' transform="{t}"' if t else '') + ' />'


def wire(*pts):
    return f'<polyline points="{" ".join(f"{x},{y}" for x, y in pts)}" {S} />'


def hop_v(x, y1, y2, yc):
    """vertical wire from y1 to y2 that hops over a horizontal wire at yc (no connection)"""
    a, b = (yc - 7, yc + 7) if y1 < y2 else (yc + 7, yc - 7)
    return f'<path d="M {x},{y1} L {x},{a} A 7,7 0 0 1 {x},{b} L {x},{y2}" {S} />'


def dot(*pts):
    return ''.join(f'<circle cx="{x}" cy="{y}" r="4" style="fill: var(--colour-series)" />' for x, y in pts)


def term(*pts):
    return ''.join(f'<circle cx="{x}" cy="{y}" r="5" style="fill: var(--colour-component-fill); stroke: var(--colour-series)" stroke-width="2" />' for x, y in pts)


def txt(cls, x, y, t, anchor='start'):
    return f'<text class="{cls}" x="{n(x)}" y="{n(y)}" text-anchor="{anchor}">{sub(t)}</text>'


def lab(cls, x, y, name, value=None, anchor='start'):
    s = txt(cls, x, y, name, anchor)
    if value:
        s += txt('ckt-value', x, y + 18, value, anchor)
    return s


def res_v(x, top, name, value, side='r', short=False):
    h = 50 if short else 80
    href = 'res-v50' if short else 'resistor-vertical'
    return part(name, sym(href) + lab('ckt-r-label', 22 if side == 'r' else -22, h / 2 - 2, name, value, 'start' if side == 'r' else 'end'), (x, top))


def res_h(cx, cy, name, value, above=True):
    return part(name, sym('resistor-horizontal') + lab('ckt-r-label', 0, -24, name, None, 'middle') + txt('ckt-value', 0, 34, value, 'middle'), (cx, cy))


def vout(lx, ly, t=None, label='V_out', anchor='middle'):
    """the output terminal t (if drawn) and its rail label, grouped as part "Vout" so a question about Vout can highlight it"""
    ox, oy = t or (lx, ly)
    return part('Vout', (term((0, 0)) if t else '') + txt('ckt-rail-label', lx - ox, ly - oy, label, anchor), (ox, oy))


def pot_wiper(x, y, from_side='l'):
    """arrow touching a res-v50 body at (x, y) from the left or right; returns svg and the arrow's tail point"""
    if from_side == 'l':
        tail = (x - 34, y)
        s = wire(tail, (x - 18, y)) + f'<polygon points="{x - 12},{y} {x - 20},{y - 5} {x - 20},{y + 5}" style="fill: var(--colour-resistor)" />'
    else:
        tail = (x + 34, y)
        s = wire(tail, (x + 18, y)) + f'<polygon points="{x + 12},{y} {x + 20},{y - 5} {x + 20},{y + 5}" style="fill: var(--colour-resistor)" />'
    return s, tail


def zener_up(cx, cy, name, value, side='r'):
    return part(name, sym('zener-up') + lab('ckt-diode-label', 22 if side == 'r' else -22, -3, name, value, 'start' if side == 'r' else 'end'), (cx, cy))


def diode(kind, cx, cy, name, value=None, lx=None, ly=None, anchor='middle'):
    if lx is None:
        lx, ly = (cx, cy - 22) if kind in ('right', 'left') else (cx + 22, cy - 3)
        anchor = 'middle' if kind in ('right', 'left') else 'start'
    return part(name, sym(f'diode-{kind}') + lab('ckt-diode-label', lx - cx, ly - cy, name, value, anchor), (cx, cy))


def ecap(cx, cy, name, value, side='r', rev=False):
    lx = 22 if side == 'r' else -30          # left labels clear the + mark
    return part(name, sym('ecap-v' + ('-rev' if rev else '')) + lab('ckt-cap-label', lx, -3, name, value, 'start' if side == 'r' else 'end'), (cx, cy))


def bjt(x, y, name, mirror=False, lx=None, ly=None, anchor='start'):
    if lx is None:
        lx, ly, anchor = (x - 40, y + 5, 'end') if mirror else (x + 42, y + 5, 'start')
    return part(name, sym('bjt-npn-standard-circle', 'scale(-1,1)' if mirror else '') + txt('ckt-bjt-label', lx - x, ly - y, name, anchor), (x, y))


def ind_h(cx, cy, name, value):
    return part(name, sym('inductor-shape') + txt('ckt-l-label', 0, -22, name, 'middle') + (txt('ckt-value', 0, 26, value, 'middle') if value else ''), (cx, cy))


def ind_v(cx, cy, name, value, side='r'):
    return part(name, sym('inductor-shape', 'rotate(90)') + lab('ckt-l-label', 24 if side == 'r' else -24, -3, name, value, 'start' if side == 'r' else 'end'), (cx, cy))


def switch_h(cx, cy, name):
    return part(name, sym('switch-spst-shape', 'scale(1.4)') + txt('ckt-sw-label', 0, 30, name, 'middle'), (cx, cy))


def switch_v(cx, cy, name):
    return part(name, sym('switch-spst-shape', 'rotate(90) scale(1.4)') + txt('ckt-sw-label', 22, 5, name), (cx, cy))


def box(x, y, w, h, lines, cls='ckt-block', colour='var(--colour-gain)', name=None, value=None):
    """block with its top-left corner at (x, y); value: a ckt-value line under it"""
    s = f'<rect x="0" y="0" width="{w}" height="{h}" rx="6" style="fill: var(--colour-component-fill); stroke: {colour}" stroke-width="2" />'
    k = len(lines)
    for i, t in enumerate(lines):
        s += txt(cls if i == 0 else 'ckt-pin', w / 2, h / 2 + (i - (k - 1) / 2) * 17 + 5, t, 'middle')
    if value:
        s += txt('ckt-value', w / 2, h + 18, value, 'middle')
    return part(name or lines[0], s, (x, y))


def opamp(x, ymid, name, top='−', name_pos=None):
    """triangle 70 wide, 80 high, left edge at x: inputs at ymid ∓ 20, output at (x + 70, ymid)"""
    bot = '+' if top == '−' else '−'
    s = '<polygon points="0,-40 0,40 70,0" style="fill: var(--colour-component-fill); stroke: var(--colour-gain)" stroke-width="2" />'
    s += txt('ckt-pin', 6, -15, top) + txt('ckt-pin', 6, 25, bot)
    nx, ny = name_pos or (x + 28, ymid + 58)
    return part(name, s + txt('ckt-block', nx - x, ny - ymid, name, 'middle'), (x, ymid))


def arrow(x1, y1, x2, y2):
    import math
    a = math.atan2(y2 - y1, x2 - x1)
    bx, by = x2 - 10 * math.cos(a), y2 - 10 * math.sin(a)
    px, py = 5 * math.sin(a), -5 * math.cos(a)
    return (wire((x1, y1), (bx, by))
            + f'<polygon points="{x2},{y2} {bx + px:.1f},{by + py:.1f} {bx - px:.1f},{by - py:.1f}" style="fill: var(--colour-series)" />')


def reveals(y0, items, x0=30, dx=200, per_row=3, line_x=(20, 640)):
    """items: (id, colour, symbol, value) → hidden highlight groups under a divider line"""
    s = f'<line x1="{line_x[0]}" y1="{y0}" x2="{line_x[1]}" y2="{y0}" style="stroke: var(--colour-border)" stroke-width="1" />'
    for i, (rid, colour, sym, val) in enumerate(items):
        x, y = x0 + (i % per_row) * dx, y0 + 28 + (i // per_row) * 34
        s += (f'\n        <g id="{rid}" display="none"><rect x="0" y="0" width="0" height="0" rx="3" style="fill: var(--colour-highlight)" />'
              f'<text class="rv-text" x="{x}" y="{y}"><tspan style="fill: var(--colour-{colour})">{sub(sym)}</tspan>'
              f'<tspan style="fill: var(--colour-text)"> = {val}</tspan></text></g>')
    return s


def fig(fid, comment, *parts, graph=False):
    """Every drawing in the same order (as UEEEC0066 coupling_circuit_analysis): lines and junction dots first,
    then each component in its own headed group, then arrows (on top of what they point at), terminals and labels,
    known values (reveals) last.
    graph=True (CRO screen, V-I curves) keeps the parts in the order given."""
    I = '\n        '
    def head(t):
        return f'<!-- ════ {t} ════ -->'
    parts = [p for p in parts if p]
    if graph:
        body = [head('GRAPH')] + parts
    else:
        known = [p for p in parts if 'id="rv' in p]
        arrows = [p for p in parts if '<polygon' in p and not p.startswith('<g')]   # arrowheads and wipers sit on top of what they point at
        lines = [p for p in parts if p.startswith(('<polyline', '<path', '<line')) and p not in arrows + known]
        dots = [p for p in parts if p.startswith('<circle') and 'r="4"' in p]
        comps = [p for p in parts if p.startswith('<g data-part')]
        labels = [p for p in parts if p not in lines + dots + comps + known + arrows]
        body = [head('LINES &amp; JUNCTIONS')] + lines + dots
        for c in comps:
            body += [head(re.match(r'<g data-part="([^"]*)"', c).group(1)), c]
        if arrows:
            body += [head('ARROWS')] + arrows
        if labels:
            body += [head('TERMINALS &amp; LABELS')] + labels
        if known:
            body += [head('KNOWN VALUES — revealed as the calculation questions are answered')] + known
    return f'      <!-- ════════════ {fid.upper()}: {comment} ════════════ -->\n      <g id="{fid}">{I}' + I.join(body) + '\n      </g>\n'


VL, CU, PW = 'voltage-label', 'current', 'power'
figs = []

# ───────────────────────── Section 3: BJT error amplifier, fixed and variable ─────────────────────────
def bjt_ea(fid, variable, rv):
    parts = [
        wire((40, 50), (284, 50)), wire((40, 440), (600, 440)),
        wire((80, 50), (80, 440)),                       # R2 / ZD1 column
        wire((180, 50), (180, 291)),                     # R1 column down to Q2 collector
        wire((180, 170), (253, 170)),                    # Q1 base
        wire((284, 50), (284, 136)), wire((284, 204), (284, 220)), wire((284, 220), (600, 220)),
        wire((180, 359), (180, 375), (80, 375)),         # Q2 emitter to the zener
        wire((470, 220), (470, 440)), wire((560, 220), (560, 440)),
        res_v(180, 60, 'R1', '1 kΩ'),
        res_v(80, 180, 'R2', '1 kΩ'),
        zener_up(80, 407, 'ZD1', '5.6 V'),
        bjt(270, 170, 'Q1'),
        bjt(194, 325, 'Q2', mirror=True, lx=156, ly=306, anchor='end'),
        res_v(560, 290, 'R_L', '12.4 Ω'),
    ]
    if variable:
        parts += [res_v(470, 228, 'R3', '2.2 kΩ', short=True), res_v(470, 300, 'VR1', '1 kΩ', short=True),
                  res_v(470, 372, 'R4', '2.2 kΩ', short=True)]
        w, tail = pot_wiper(470, 325, 'l')
        parts += [w, wire((211, 325), tail)]
    else:
        parts += [res_v(470, 250, 'R3', '4.7 kΩ', short=True), res_v(470, 360, 'R4', '4.7 kΩ', short=True),
                  wire((211, 325), (470, 325)), dot((470, 325))]
    parts += [dot((80, 50), (180, 50), (180, 170), (80, 375), (80, 440), (470, 220), (470, 440), (560, 220), (560, 440)),
              term((40, 50), (40, 440), (600, 440)),
              txt('ckt-rail-label', 30, 55, '+20 V', 'end'), txt('ckt-pin', 30, 72, 'unregulated', 'end'),
              txt('ckt-rail-label', 30, 445, '0 V', 'end'), vout(600, 206, (600, 220))]
    if rv:
        parts.append(reveals(468, rv, line_x=(-20, 640)))
    return fig(fid, ('variable' if variable else 'fixed') + '-output series regulator, BJT error amplifier Q2', *parts)


figs.append(bjt_ea('fig-bjtea', False, [
    ('rvQ2B', VL, 'V_B(Q2)', '6.2 V'), ('rvEaOut', VL, 'V_out', '12.4 V'), ('rvQ1B', VL, 'V_B(Q1)', '13 V'),
    ('rvIR1', CU, 'I_R1', '7 mA'), ('rvEaIL', CU, 'I_L', '1 A'), ('rvEaP', PW, 'P_Q1', '7.6 W')]))
figs.append(bjt_ea('fig-bjtea-var', True, [('rvEaMin', VL, 'V_out(min)', '10.46 V'), ('rvEaMax', VL, 'V_out(max)', '15.22 V')]))


# ───────────────────────── Section 4: op-amp error amplifier, fixed and variable ─────────────────────────
def op_ea(fid, variable, rv):
    parts = [
        wire((40, 50), (334, 50)), wire((40, 440), (600, 440)),
        wire((100, 50), (100, 440)),                     # R2 / ZD1 reference column
        wire((100, 260), (170, 260)),                    # reference to U1 +
        wire((240, 280), (290, 280), (290, 150), (303, 150)),   # U1 output to Q1 base
        wire((334, 50), (334, 116)), wire((334, 184), (334, 220)), wire((334, 220), (600, 220)),
        wire((470, 220), (470, 440)), wire((560, 220), (560, 440)),
        res_v(100, 70, 'R2', '2.2 kΩ'),
        zener_up(100, 365, 'ZD1', '6.2 V'),
        opamp(170, 280, 'U1', top='+', name_pos=(205, 232)),
        bjt(320, 150, 'Q1'),
        res_v(560, 290, 'R_L', '10 Ω'),
        txt('ckt-pin', 300, 412, '(U1 powered from V<tspan baseline-shift="sub" font-size="10">in</tspan>)', 'middle'),
    ]
    if variable:
        parts += [res_v(470, 232, 'R3', '10 kΩ', short=True), res_v(470, 305, 'VR1', '5 kΩ', short=True),
                  res_v(470, 378, 'R4', '10 kΩ', short=True)]
        w, tail = pot_wiper(470, 330, 'l')
        parts += [w, wire(tail, (150, 330), (150, 300), (170, 300))]
    else:
        parts += [res_v(470, 250, 'R3', '15 kΩ', short=True), res_v(470, 365, 'R4', '10 kΩ', short=True),
                  wire((470, 330), (150, 330), (150, 300), (170, 300)), dot((470, 330))]
    parts += [dot((100, 50), (100, 260), (100, 440), (470, 220), (470, 440), (560, 220), (560, 440)),
              term((40, 50), (40, 440), (600, 440)),
              txt('ckt-rail-label', 30, 55, '+24 V', 'end'), txt('ckt-pin', 30, 72, 'unregulated', 'end'),
              txt('ckt-rail-label', 30, 445, '0 V', 'end'), vout(600, 206, (600, 220))]
    if rv:
        parts.append(reveals(468, rv, line_x=(-20, 640)))
    return fig(fid, ('variable' if variable else 'fixed') + '-output series regulator, op-amp error amplifier U1', *parts)


figs.append(op_ea('fig-opea', False, [
    ('rvOpOut', VL, 'V_out', '15.5 V'), ('rvOpU1', VL, 'V_U1(out)', '16.1 V'), ('rvOpIL', CU, 'I_L', '1.55 A'),
    ('rvOpP', PW, 'P_Q1', '13.18 W'), ('rvOpIZ', CU, 'I_ZD1', '8.09 mA')]))
figs.append(op_ea('fig-opea-var', True, [('rvOpMin', VL, 'V_out(min)', '10.33 V'), ('rvOpMax', VL, 'V_out(max)', '15.5 V')]))

# ───────────────────────── Section 5: constant current limit on the BJT error-amp regulator ─────────────────────────
figs.append(fig('fig-climit', 'BJT error-amp regulator with R_SC and Q3 constant current limiting',
    wire((40, 50), (284, 50)), wire((40, 500), (600, 500)),
    wire((80, 50), (80, 500)), wire((180, 50), (180, 361)), wire((180, 170), (253, 170)),
    wire((284, 50), (284, 136)), wire((284, 204), (284, 300)),
    wire((230, 300), (600, 300)),
    wire((261, 234), (268, 234), (268, 209), (284, 209)),     # Q3 base to the top of R_SC
    wire((230, 268), (230, 300)), wire((230, 200), (230, 170)),
    wire((180, 429), (180, 440), (80, 440)),
    wire((470, 300), (470, 500)), wire((560, 300), (560, 500)), wire((211, 395), (470, 395)),
    res_v(180, 60, 'R1', '1 kΩ'), res_v(80, 200, 'R2', '1 kΩ'), zener_up(80, 470, 'ZD1', '5.6 V'),
    bjt(270, 170, 'Q1', lx=300, ly=140),
    part('R_SC', sym('res-v50') + lab('ckt-r-label', 20, 22, 'R_SC', '0.5 Ω'), (284, 214)),
    bjt(244, 234, 'Q3', mirror=True, lx=238, ly=292),
    bjt(194, 395, 'Q2', mirror=True, lx=156, ly=376, anchor='end'),
    res_v(470, 320, 'R3', '4.7 kΩ', short=True), res_v(470, 420, 'R4', '4.7 kΩ', short=True),
    res_v(560, 360, 'R_L', '12.4 Ω'),
    dot((80, 50), (180, 50), (180, 170), (230, 170), (284, 209), (284, 300), (80, 440), (80, 500), (470, 300),
        (470, 395), (470, 500), (560, 300), (560, 500)),
    term((40, 50), (40, 500), (600, 500)),
    txt('ckt-rail-label', 30, 55, '+20 V', 'end'), txt('ckt-pin', 30, 72, 'unregulated', 'end'),
    txt('ckt-rail-label', 30, 505, '0 V', 'end'), vout(600, 286, (600, 300)),
    reveals(528, [('rvClim', CU, 'I_limit', '1.2 A'), ('rvClV', VL, 'V_RSC', '0.5 V'), ('rvClP', PW, 'P_Q1(short)', '24 W')],
            line_x=(-20, 640))))

# ───────────────────────── Section 5: SCR crowbar after the regulator ─────────────────────────
figs.append(fig('fig-crowbar', 'SCR crowbar across the output of a 12.4 V regulator, F1 in the input',
    wire((40, 80), (94, 80)), wire((126, 80), (170, 80)), wire((290, 80), (600, 80)),
    wire((40, 280), (600, 280)), wire((230, 160), (230, 280)),
    wire((380, 80), (380, 280)), wire((460, 80), (460, 280)), wire((560, 80), (560, 280)),
    part('F1', sym('fuse-h') + txt('ckt-fuse-label', 0, -18, 'F1', 'middle') + txt('ckt-value', 0, 26, '2 A', 'middle'), (110, 80)),
    box(170, 50, 120, 110, ['Series', 'regulator', '12.4 V out'], name='regulator'),
    wire((389, 192), (405, 205), (460, 205)),
    part('SCR1', sym('diode-down') + txt('ckt-diode-label', -18, -2, 'SCR1', 'end'), (380, 180)),
    zener_up(460, 140, 'ZD2', '13 V'),
    res_v(460, 220, 'R5', '1 kΩ', short=True),
    res_v(560, 140, 'R_L', '12.4 Ω'),
    dot((380, 80), (460, 80), (560, 80), (380, 280), (460, 280), (560, 280), (230, 280), (460, 205)),
    term((40, 80), (40, 280), (600, 280)),
    txt('ckt-rail-label', 30, 85, '+20 V', 'end'), txt('ckt-rail-label', 30, 285, '0 V', 'end'),
    vout(600, 66, (600, 80)),
    reveals(306, [('rvTrip', VL, 'V_trip', '13.6 V')], line_x=(-20, 640))))

# ───────────────────────── Section 5: V–I curves, constant (P) and foldback (Q) ─────────────────────────
def vi_graph(ox, name, fold):
    s = [f'<line x1="{ox}" y1="240" x2="{ox + 230}" y2="240" style="stroke: var(--colour-label)" stroke-width="1.5" />',
         f'<line x1="{ox}" y1="240" x2="{ox}" y2="50" style="stroke: var(--colour-label)" stroke-width="1.5" />',
         txt('ckt-letter', ox + 115, 40, name, 'middle'),
         txt('ckt-pin', ox - 6, 95, '12.4 V', 'end'), txt('ckt-pin', ox - 6, 245, '0', 'end'),
         txt('ckt-pin', ox + 160, 258, '1.2 A', 'middle'), txt('ckt-note', ox + 232, 258, 'I_L', 'middle'),
         txt('ckt-note', ox - 6, 60, 'V_out', 'end'),
         f'<line x1="{ox + 160}" y1="236" x2="{ox + 160}" y2="244" style="stroke: var(--colour-label)" stroke-width="1.5" />']
    end = (ox + 53, 240) if fold else (ox + 160, 240)
    if fold:
        s.append(txt('ckt-pin', ox + 53, 258, '0.4 A', 'middle'))
    s.append(f'<polyline points="{ox},91 {ox + 160},91 {end[0]},{end[1]}" fill="none" style="stroke: var(--colour-signal)" stroke-width="3" stroke-linejoin="round" />')
    return ''.join(s)


figs.append(fig('fig-vi', 'output V–I curves: P constant-current limit, Q foldback limit', vi_graph(90, 'P', False), vi_graph(390, 'Q', True), graph=True))

# ───────────────────────── Section 6: DC-DC block diagram, buck / boost / inverting ─────────────────────────
figs.append(fig('fig-dcdc-blocks', 'basic DC-DC converter block diagram',
    arrow(20, 90, 60, 90), txt('ckt-note', 20, 76, 'V_in'),
    box(60, 60, 110, 60, ['Switch', '(transistor)']), arrow(170, 90, 220, 90),
    box(220, 60, 130, 60, ['Inductor', '&amp; diode']), arrow(350, 90, 400, 90),
    box(400, 60, 110, 60, ['Filter', 'capacitor']), arrow(510, 90, 580, 90), txt('ckt-note', 560, 76, 'V_out', 'middle'),
    wire((545, 90), (545, 220), (175, 220)), dot((545, 90)),
    box(65, 190, 110, 60, ['PWM', 'control']), arrow(120, 190, 120, 120),
    txt('ckt-pin', 360, 238, 'output sample (feedback)', 'middle')))


def buck(fid, rv=None):
    p = [wire((40, 80), (85, 80)), wire((135, 80), (210, 80)), wire((210, 80), (210, 240)), wire((210, 80), (240, 80)),
         wire((340, 80), (500, 80)), wire((40, 240), (500, 240)), wire((380, 80), (380, 240)), wire((470, 80), (470, 240)),
         switch_h(110, 80, 'Q1'), txt('ckt-pin', 110, 42, 'PWM', 'middle'), arrow(110, 48, 110, 70),
         ind_h(290, 80, 'L1', '100 µH'), diode('up', 210, 165, 'D1'),
         ecap(380, 160, 'C1', '470 µF'), res_v(470, 120, 'R_L', None),
         dot((210, 80), (380, 80), (470, 80), (210, 240), (380, 240), (470, 240)), term((40, 80), (40, 240), (500, 240)),
         txt('ckt-rail-label', 30, 85, 'V_in', 'end'), txt('ckt-rail-label', 30, 245, '0 V', 'end'),
         vout(515, 85, (500, 80), anchor='start'), part('X', txt('ckt-pin', 0, 0, 'X', 'middle'), (210, 66))]
    return fig(fid, 'buck (step-down) converter', *p)


def boost(fid):
    p = [wire((40, 80), (130, 80)), wire((230, 80), (245, 80)), wire((295, 80), (500, 80)),
         wire((40, 240), (500, 240)),
         wire((230, 80), (230, 135)), wire((230, 185), (230, 240)),
         wire((380, 80), (380, 240)), wire((470, 80), (470, 240)),
         ind_h(180, 80, 'L1', '100 µH'), switch_v(230, 160, 'Q1'), txt('ckt-pin', 180, 164, 'PWM', 'end'), arrow(186, 160, 214, 160),
         diode('right', 270, 80, 'D1'),
         ecap(380, 160, 'C1', '470 µF'), res_v(470, 120, 'R_L', None),
         dot((230, 80), (380, 80), (470, 80), (230, 240), (380, 240), (470, 240)), term((40, 80), (40, 240), (500, 240)),
         txt('ckt-rail-label', 30, 85, 'V_in', 'end'), txt('ckt-rail-label', 30, 245, '0 V', 'end'),
         vout(515, 85, (500, 80), anchor='start'), part('X', txt('ckt-pin', 0, 0, 'X', 'middle'), (230, 66))]
    return fig(fid, 'boost (step-up) converter', *p)


def invert(fid):
    p = [wire((40, 80), (85, 80)), wire((135, 80), (245, 80)), wire((295, 80), (500, 80)),
         wire((40, 240), (500, 240)),
         wire((210, 80), (210, 110)), wire((210, 210), (210, 240)),
         wire((380, 80), (380, 240)), wire((470, 80), (470, 240)),
         switch_h(110, 80, 'Q1'), txt('ckt-pin', 110, 42, 'PWM', 'middle'), arrow(110, 48, 110, 70),
         ind_v(210, 160, 'L1', '100 µH', side='l'),
         diode('left', 270, 80, 'D1'),
         ecap(380, 160, 'C1', '470 µF', rev=True), res_v(470, 120, 'R_L', None),
         dot((210, 80), (380, 80), (470, 80), (210, 240), (380, 240), (470, 240)), term((40, 80), (40, 240), (500, 240)),
         txt('ckt-rail-label', 30, 85, 'V_in', 'end'), txt('ckt-rail-label', 30, 245, '0 V', 'end'),
         vout(515, 85, (500, 80), anchor='start'), part('X', txt('ckt-pin', 0, 0, 'X', 'middle'), (210, 66))]
    return fig(fid, 'inverting (buck-boost) converter: output negative', *p)


figs += [buck('fig-buck'), boost('fig-boost'), invert('fig-invert')]


# ───────────────────────── Section 6: CRO trace of the switch node ─────────────────────────
def cro(fid, on_div, period_div, amp_div, settings):
    g = [f'<rect x="150" y="40" width="300" height="240" style="fill: var(--colour-component-fill); stroke: var(--colour-label)" stroke-width="1.5" />']
    for i in range(1, 10):
        g.append(f'<line x1="{150 + 30 * i}" y1="40" x2="{150 + 30 * i}" y2="280" style="stroke: var(--colour-border)" stroke-width="1" />')
    for j in range(1, 8):
        g.append(f'<line x1="150" y1="{40 + 30 * j}" x2="450" y2="{40 + 30 * j}" style="stroke: var(--colour-border)" stroke-width="1" />')
    base, top = 220, 220 - 30 * amp_div
    pts, x = [(150, base)], 150 + 30
    while x < 450:
        pts += [(x, base), (x, top), (min(x + 30 * on_div, 450), top), (min(x + 30 * on_div, 450), base)]
        x += 30 * period_div
    pts.append((450, base))
    g.append(f'<polyline points="{" ".join(f"{a},{b}" for a, b in pts)}" fill="none" style="stroke: var(--colour-signal)" stroke-width="2.5" />')
    g.append(txt('ckt-pin', 140, base + 4, '0 V ▸', 'end'))
    for i, t in enumerate(settings):
        g.append(txt('ckt-note', 470, 80 + 22 * i, t))
    return fig(fid, 'CRO screen: switch-node square wave', *g, graph=True)


figs.append(cro('fig-cro-pwm', 2, 5, 2.4, ['5 V/div', '5 µs/div', 'DC coupled']))

# ───────────────────────── Section 7: switching-regulator functional block diagram ─────────────────────────
figs.append(fig('fig-swreg-blocks', 'closed-loop switching regulator, functional blocks',
    arrow(10, 85, 60, 85), txt('ckt-note', 10, 72, 'V_in'),
    box(60, 60, 120, 50, ['Switch']), arrow(180, 85, 240, 85),
    box(240, 60, 160, 50, ['L, D &amp; C'], name='LDC'), arrow(400, 85, 520, 85), txt('ckt-note', 520, 72, 'V_out', 'end'),
    wire((480, 85), (480, 170)), dot((480, 85)),
    box(420, 170, 130, 50, ['Sampling', 'divider']), arrow(420, 195, 380, 195),
    box(240, 170, 140, 50, ['Error', 'amplifier']), arrow(240, 195, 180, 195),
    box(240, 270, 140, 50, ['Reference']), arrow(310, 270, 310, 220),
    box(60, 170, 120, 50, ['PWM', 'comparator']), arrow(120, 170, 120, 110),
    box(60, 270, 120, 50, ['Oscillator', '(sawtooth)']), arrow(120, 270, 120, 220)))


# ───────────────────────── Section 7: buck regulator with op-amp error amp, fixed and variable ─────────────────────────
def swreg(fid, variable, rv):
    p = [wire((40, 140), (125, 140)), wire((175, 140), (240, 140)), wire((340, 140), (580, 140)),
         wire((40, 340), (635, 340)),
         wire((210, 140), (210, 340)), wire((390, 140), (390, 340)), wire((470, 140), (470, 340)), wire((580, 140), (580, 340)),
         wire((740, 60), (150, 60)), arrow(150, 60, 150, 126),
         wire((730, 220), (790, 220), (790, 100)),
         wire((660, 240), (635, 240), (635, 262)), wire((635, 292), (635, 340)),
         switch_h(150, 140, 'Q1'), ind_h(290, 140, 'L1', '100 µH'), diode('up', 210, 240, 'D1'),
         ecap(390, 240, 'C1', '470 µF', side='l'), res_v(470, 200, 'R_L', None, side='l'),
         opamp(660, 220, 'U1'),
         box(740, 40, 130, 60, ['PWM', 'osc + comparator']),
         box(612, 262, 46, 30, ['V<tspan baseline-shift="sub" font-size="9">ref</tspan>'], colour='var(--colour-voltage-label)', name='Vref', value='1.25 V'),
         ]
    if variable:
        p += [res_v(580, 150, 'R1', '2 kΩ', side='l', short=True), res_v(580, 210, 'VR1', '10 kΩ', side='l', short=True),
              res_v(580, 270, 'R2', '1 kΩ', side='l', short=True)]
        w, tail = pot_wiper(580, 235, 'r')
        p += [w, wire(tail, (620, 235), (620, 200), (660, 200))]
    else:
        p += [res_v(580, 160, 'R1', '3 kΩ', side='l', short=True), res_v(580, 260, 'R2', '1 kΩ', side='l', short=True),
              wire((580, 235), (620, 235), (620, 200), (660, 200)), dot((580, 235))]
    p += [dot((210, 140), (390, 140), (470, 140), (210, 340), (390, 340), (470, 340), (580, 340)),
          term((40, 140), (40, 340)),
          txt('ckt-rail-label', 30, 145, '+24 V', 'end'), txt('ckt-rail-label', 30, 345, '0 V', 'end'),
          vout(520, 128), txt('ckt-pin', 450, 54, 'drive', 'middle')]
    if rv:
        p.append(reveals(372, rv, line_x=(-20, 860), dx=260))
    return fig(fid, ('variable' if variable else 'fixed') + ' buck regulator, op-amp error amp U1, PWM block', *p)


figs.append(swreg('fig-swreg', False, [('rvSwOut', VL, 'V_out', '5 V'), ('rvSwD', VL, 'D', '0.21')]))
figs.append(swreg('fig-swreg-var', True, [('rvSwMin', VL, 'V_out(min)', '1.48 V'), ('rvSwMax', VL, 'V_out(max)', '16.25 V')]))

# ───────────────────────── Section 7: LM2576-ADJ buck regulator IC ─────────────────────────
figs.append(fig('fig-lm2576', 'LM2576-ADJ buck regulator IC with R1/R2 feedback',
    wire((40, 100), (180, 100)), wire((300, 100), (330, 100)), wire((430, 100), (600, 100)),
    wire((40, 300), (600, 300)), wire((110, 100), (110, 300)), wire((240, 160), (240, 300)),
    wire((330, 100), (330, 300)), wire((480, 100), (480, 300)), wire((560, 100), (560, 300)),
    wire((270, 70), (270, 40), (630, 40), (630, 210), (560, 210)),
    box(180, 70, 120, 90, ['U1', 'LM2576-ADJ']),
    txt('ckt-pin', 186, 90, '1 V_in'), txt('ckt-pin', 294, 90, 'OUT 2', 'end'), txt('ckt-pin', 276, 64, 'FB 4'),
    txt('ckt-pin', 248, 175, '3 GND'),
    ecap(110, 200, 'C_in', '100 µF'),
    diode('up', 330, 240, 'D1', '1N5822', lx=308, ly=237, anchor='end'),
    ind_h(380, 100, 'L1', '100 µH'),
    ecap(480, 250, 'C_out', '1000 µF', side='l'),
    res_v(560, 120, 'R2', '3.9 kΩ', short=True), res_v(560, 230, 'R1', '1 kΩ', short=True),
    dot((110, 100), (330, 100), (480, 100), (560, 100), (110, 300), (240, 300), (330, 300), (480, 300), (560, 300), (560, 210)),
    term((40, 100), (40, 300), (600, 300)),
    txt('ckt-rail-label', 30, 105, '+24 V', 'end'), txt('ckt-rail-label', 30, 305, '0 V', 'end'),
    vout(600, 86, (600, 100)),
    reveals(330, [('rvLmOut', VL, 'V_out', '6.03 V')], line_x=(-20, 640))))


# ───────────────────────── Section 8: off-line flyback and forward converters ─────────────────────────
def offline(fid, forward):
    p = [
        # mains, F1, bridge, bulk capacitor, hot ground
        wire((40, 80), (114, 80)), wire((146, 80), (220, 80)), wire((40, 160), (220, 160)),
        part('F1', sym('fuse-h') + txt('ckt-fuse-label', 0, -18, 'F1', 'middle'), (130, 80)),
        part('bridge', sym('bridge-block')),
        wire((300, 80), (600, 80)), wire((300, 160), (300, 330), (600, 330)),
        wire((350, 80), (350, 330)), ecap(350, 210, 'C1', '220 µF', side='r'),
        txt('ckt-value', 372, 246, '400 V'),
        # start-up resistor and controller
        wire((420, 80), (420, 120)), res_v(420, 120, 'R1', '100 kΩ', side='l', short=True), wire((420, 170), (420, 250)),
        box(395, 250, 90, 60, ['U1', 'PWM ctrl']), wire((415, 310), (415, 330)),
        # primary, MOSFET, snubber
        wire((600, 80), (600, 100)), wire((600, 180), (600, 210)), wire((600, 282), (600, 330)),
        # T1 with its phase dots: flyback opposite ends, forward same end
        part('T1', sym('xfmr-sym') + txt('ckt-l-label', 48, 6, 'T1') + '<circle cx="-18" cy="-36" r="3.5" style="fill: var(--colour-inductor)" />'
             + f'<circle cx="18" cy="{-36 if forward else 36}" r="3.5" style="fill: var(--colour-inductor)" />', (630, 140)),
        part('Q1', sym('mosfet-n-e-shape') + txt('ckt-mos-label', -29, -10, 'Q1', 'end'), (575, 242)),
        wire((485, 266), (545, 266)),
        wire((525, 80), (525, 110)), box(500, 110, 50, 60, ['RCD'], colour='var(--colour-diode)', name='snubber'), wire((525, 170), (525, 195), (600, 195)),
        txt('ckt-pin', 496, 128, 'snubber', 'end'),
        # isolation barrier
        part('isolation', '<line x1="0" y1="0" x2="0" y2="370" style="stroke: var(--colour-label)" stroke-width="1.5" stroke-dasharray="6 5" />'
             + txt('ckt-pin', 6, 14, 'isolation'), (630, 30)),
        # opto feedback, straddling the barrier
        box(585, 345, 90, 40, ['U2 opto'], colour='var(--colour-signal)', name='U2'),
        wire((585, 365), (465, 365)), hop_v(465, 365, 310, 330),
        txt('ckt-pin', 472, 324, 'FB'),
        wire((675, 365), (880, 365)), hop_v(880, 365, 80, 300),
        txt('ckt-pin', 870, 356, 'TL431 sense', 'end'),
        dot((350, 80), (420, 80), (525, 80), (350, 330), (415, 330), (600, 195), (600, 330)),
        term((40, 80), (40, 160)),
        txt('ckt-rail-label', 30, 116, '230 V', 'end'), txt('ckt-rail-label', 30, 134, 'AC', 'end'),
    ]
    if forward:
        p += [wire((660, 100), (660, 80), (675, 80)), wire((725, 80), (740, 80)), wire((840, 80), (900, 80)),
              wire((660, 180), (660, 300), (900, 300)),
              diode('right', 700, 80, 'D2'), wire((730, 80), (730, 300)), diode('up', 730, 190, 'D3', lx=750, ly=190, anchor='start'),
              ind_h(790, 80, 'L1', None), wire((820, 80), (820, 300)), ecap(820, 190, 'C2', '1000 µF'),
              dot((730, 80), (820, 80), (730, 300), (820, 300), (880, 80))]
    else:
        p += [wire((660, 100), (660, 80), (705, 80)), wire((755, 80), (900, 80)),
              wire((660, 180), (660, 300), (900, 300)),
              diode('right', 730, 80, 'D2'), wire((800, 80), (800, 300)), ecap(800, 190, 'C2', '1000 µF'),
              dot((800, 80), (800, 300), (880, 80))]
    p += [term((900, 300)), vout(900, 66, (900, 80), label='+12 V'), txt('ckt-rail-label', 900, 322, '0 V', 'middle')]
    return fig(fid, ('forward' if forward else 'flyback') + ' off-line SMPS: bridge, C1 bulk, R1 start-up, U1, Q1, T1, D2/C2, U2 opto', *p)


figs += [offline('fig-flyback', False), offline('fig-forward', True)]

OUT.write_text('      <!-- ════════════════════ UEEEC0028 Sections 3–8 figures — generated by draw.py; edit draw.py, not this file ════════════════════ -->\n' + ''.join(figs))
print('wrote', OUT, len(figs), 'figures')
