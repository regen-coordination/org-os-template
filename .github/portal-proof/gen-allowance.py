#!/usr/bin/env python3
"""NEVER MERGE: show rule 0.5.0 + portals 0.4.8's one allowance in the byte proof (-22): the generator line names the engine's version, which moves
from 0.4.6 to 0.4.8; nothing else of a page that draws no Writing or News board changes in 0.4.8 (the two invented pages draw neither). This
writes a copy of the BASE's build with that line moved; the proof compares it with the tip's build byte for byte.

usage: gen-allowance.py <base build folder> <out folder>
"""
import os, re, shutil, sys
base, out = sys.argv[1], sys.argv[2]
shutil.copytree(base, out)
n = 0
for root, _, files in os.walk(out):
    for f in files:
        if not f.endswith(('.html', '.json')): continue
        p = os.path.join(root, f)
        t = open(p, 'rb').read().decode('utf-8')
        u, k = re.subn(r'<meta name="generator" content="portals 0\.4\.6" />', '<meta name="generator" content="portals 0.4.8" />', t)
        n += k
        if u != t: open(p, 'wb').write(u.encode('utf-8'))
print(f'allowed: {n} generator line(s) moved from portals 0.4.6 to portals 0.4.8')
