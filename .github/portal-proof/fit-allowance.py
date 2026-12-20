#!/usr/bin/env python3
"""NEVER MERGE: 0.4.5's one allowance in the byte proof (-13; p7D 22 Dec 2026, 'FIT TO SHOW, RULED' items c and e).

0.4.5 changes the bytes of every page in two ways, on purpose: each sheet a build writes loses its comments (item c), so
its version (the first ten hex of its sha256, in each page's <link ... ?v=...>) moves with it; and the generator line
names the version (item e): content="portals" becomes content="portals 0.4.5". This writes a copy of the BASE's build
with exactly those two changes made, the comment remover being the engine's own (src/css.ts) in Python; the proof then
compares that copy with the tip's build byte for byte, with nothing else allowed.

usage: fit-allowance.py <base build folder> <out folder>
"""
import hashlib, os, re, shutil, sys

base, out = sys.argv[1], sys.argv[2]
QUOTED_OR_COMMENT = re.compile(r'("(?:[^"\\\n]|\\[\s\S])*"?|\'(?:[^\'\\\n]|\\[\s\S])*\'?)|/\*[\s\S]*?(?:\*/|\Z)')

def without_comments(css: str) -> str:
    s = QUOTED_OR_COMMENT.sub(lambda m: m.group(1) if m.group(1) is not None else '', css)
    s = re.sub(r'[ \t]+$', '', s, flags=re.M)
    s = re.sub(r'\n{3,}', '\n\n', s)
    return re.sub(r'\A\n+', '', s)

version = lambda b: hashlib.sha256(b).hexdigest()[:10]
shutil.copytree(base, out)
moved = {}
for root, _, files in os.walk(out):
    for f in files:
        if f.endswith('.css'):
            p = os.path.join(root, f)
            old = open(p, 'rb').read()
            new = without_comments(old.decode('utf-8')).encode('utf-8')
            if new != old:
                moved[version(old)] = version(new)
                open(p, 'wb').write(new)
gen = 0
for root, _, files in os.walk(out):
    for f in files:
        if not f.endswith(('.html', '.json')): continue
        p = os.path.join(root, f)
        t = open(p, 'rb').read().decode('utf-8')
        u = re.sub(r'\?v=([0-9a-f]{10})', lambda m: '?v=' + moved.get(m.group(1), m.group(1)), t)
        u, n = re.subn(r'<meta name="generator" content="portals" />', '<meta name="generator" content="portals 0.4.5" />', u)
        gen += n
        if u != t: open(p, 'wb').write(u.encode('utf-8'))
print(f'allowed: {len(moved)} sheet(s) without comments, their versions moved; {gen} generator line(s) naming 0.4.5')
