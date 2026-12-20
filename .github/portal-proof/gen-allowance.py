#!/usr/bin/env python3
"""NEVER MERGE: portals 0.4.9's two allowances in the byte proof (p7D 23 Dec 2026, 'TWO RULINGS. (1) NIGHT LINE 5 ... (2)
0.4.9's BYTE PROOF: (A)'), each named exactly; any other byte that moves fails the compare:
  1. the generator line names the engine's version, which moves from 0.4.8 to 0.4.9;
  2. the shared stylesheet gains ONE rule for the Photos board, '.wall-photo { aspect-ratio: auto; object-fit: contain; }',
     on the line after '.wall-card-pic { ... }' in site/assets/portal.css, and the pages name the stylesheet by its new
     ?v= value, which is the first ten hex of the sha256 of the stylesheet as written: recomputed here from the base's
     stylesheet with that one line added, never copied from the tip.
This writes a copy of the BASE's build with exactly those moves; the proof compares it with the tip's build byte for byte.

usage: gen-allowance.py <base build folder> <out folder>
"""
import hashlib, os, re, shutil, sys
base, out = sys.argv[1], sys.argv[2]
shutil.copytree(base, out)
RULE = '.wall-photo { aspect-ratio: auto; object-fit: contain; }'
gen = sheet = 0
old_v = new_v = None
css = os.path.join(out, 'site', 'assets', 'portal.css')
if os.path.exists(css):
    t = open(css, 'rb').read().decode('utf-8')
    lines = t.split('\n')
    at = [i for i, l in enumerate(lines) if l.startswith('.wall-card-pic {')]
    if len(at) != 1 or RULE in lines:
        sys.exit(f'{css}: {len(at)} .wall-card-pic lines (or the rule already there): the allowance does not apply')
    lines.insert(at[0] + 1, RULE)
    u = '\n'.join(lines)
    old_v = hashlib.sha256(t.encode('utf-8')).hexdigest()[:10]
    new_v = hashlib.sha256(u.encode('utf-8')).hexdigest()[:10]
    open(css, 'wb').write(u.encode('utf-8'))
for root, _, files in os.walk(out):
    for f in files:
        if not f.endswith(('.html', '.json')): continue
        p = os.path.join(root, f)
        t = open(p, 'rb').read().decode('utf-8')
        u, k = re.subn(r'<meta name="generator" content="portals 0\.4\.8" />', '<meta name="generator" content="portals 0.4.9" />', t)
        gen += k
        if old_v and f.endswith('.html'):
            u, k2 = re.subn(r'(href="assets/portal\.css\?v=)' + old_v + '"', r'\g<1>' + new_v + '"', u)
            sheet += k2
        if u != t: open(p, 'wb').write(u.encode('utf-8'))
print(f'allowed: {gen} generator line(s) moved from portals 0.4.8 to portals 0.4.9; '
      f'the .wall-photo rule {"added to portal.css, " + str(sheet) + " stylesheet ?v= moved " + str(old_v) + " -> " + str(new_v) if old_v else "(no portal.css in this build)"}')
