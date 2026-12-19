#!/usr/bin/env python3
"""Build the UEEEC0075 Workshops Weeks 6–8 pages from supply_week_template.html.

The three weeks share one circuit (15 V AC → W04 bridge → C1 1000 µF → … → M1/M2 → decade box + 100 Ω) and differ only in
the stage after C1. Edit the template, then run:  python3 tools/workshops/build_supply_weeks.py
"""
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'cert_iii' / 'UEEEC0075' / 'workshops'

WEEKS = [
    dict(WEEK='6', STAGE='none', NAME='Unregulated Supply', file='week_06_unregulated_supply.html',
         SUBTITLE='W04 Bridge &amp; 1000 <span style="text-transform:none">µ</span>F · Decade-Box Load · Load Regulation · Ripple Under Load',
         ARIA='A breadboard power supply: 15 V AC, a W04 bridge and a 1000 microfarad capacitor feeding a decade-box load through an ammeter, with a voltmeter across the output'),
    dict(WEEK='7', STAGE='zener', NAME='Zener Shunt Regulator', file='week_07_zener_regulator.html',
         SUBTITLE='W04 Bridge &amp; 1000 <span style="text-transform:none">µ</span>F · RS 68 Ω &amp; 15 V Zener · Decade-Box Load · When Regulation Fails',
         ARIA='A breadboard zener shunt regulator: 15 V AC, a W04 bridge, a 1000 microfarad capacitor, a 68 ohm series resistor and a 15 volt zener feeding a decade-box load'),
    dict(WEEK='8', STAGE='reg', NAME='7815 Regulator', file='week_08_7815_regulator.html',
         SUBTITLE='W04 Bridge &amp; 1000 <span style="text-transform:none">µ</span>F · 7815 &amp; R1 1.5 kΩ · Decade-Box Load · Regulator Power &amp; Headroom',
         ARIA='A breadboard 7815 regulated supply: 15 V AC, a W04 bridge, a 1000 microfarad capacitor, a 7815 regulator and a 1.5 kilohm resistor feeding a decade-box load'),
]

def main():
    tpl = (HERE / 'supply_week_template.html').read_text()
    for w in WEEKS:
        page = tpl
        for k, v in w.items():
            page = page.replace('{{' + k + '}}', v)
        assert not re.search(r'\{\{[A-Z]+\}\}', page), 'unfilled placeholder in ' + w['file']
        (OUT / w['file']).write_text(page)
        print('wrote', w['file'])

if __name__ == '__main__':
    main()
