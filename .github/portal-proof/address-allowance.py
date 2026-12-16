# NEVER MERGE. The address allowance (portals 0.3.2, a page hosted below a domain's root; p7D's brief, 16 Dec 2026).
# 0.3.2 names a page's own files from its folder and writes its sheets with their fonts beside them. Between 0.3.1 (the
# base) and 0.3.2 (the tip) that, and only that, may differ. For each sheet at the tip: it must be the base's sheet with
# `url("/assets/` written `url("` and, in the look's sheet, the @font-face rules of fonts the page does not ship left out;
# exactly that, or it refuses. The tip's copy is then set back to the base's bytes. For each html page at the tip:
# `href="assets/<sheet>?v=<tip's version>"` is set back to `href="/assets/<sheet>?v=<base's version>"`, and
# `href="assets/mark.svg"` to `href="/assets/mark.svg"`. Nothing else is touched: whatever else differs is left for the
# diff that follows, and fails it.
#   python3 address-allowance.py <base dir> <tip dir>
import hashlib, os, pathlib, re, sys

base, tip = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
fail = lambda why: sys.exit(f'ADDRESSES DIFFERENT: {why}')
ver = lambda b: hashlib.sha256(b).hexdigest()[:10]
back = {}
for t in sorted(tip.rglob('*.css')):
    rel = t.relative_to(tip)
    b = base / rel
    if not b.is_file():
        fail(f'{rel} is not at the base')
    tb, bt = t.read_bytes(), b.read_text('utf8')
    want = bt.replace('url("/assets/', 'url("')
    if rel.name == 'wall.css':
        def kept(m):
            fonts = re.findall(r'url\("([^"/:]+)"\)', m.group(0))
            return m.group(0) if all((t.parent / f).is_file() for f in fonts) else ''
        want = re.sub(r'@font-face\s*\{[^}]*\}\n?', kept, want)
    if tb != want.encode('utf8'):
        fail(f'{rel}: the tip\'s sheet is not the base\'s with its fonts named beside it')
    back[rel.as_posix()] = (ver(tb), ver(b.read_bytes()))
    t.write_bytes(b.read_bytes())
# a page names a sheet from its own folder (`assets/page.css`), so a sheet is matched by its path from that page's folder;
# the build may sit one folder down in the pair (`site/`), as it does in this proof
for h in sorted(tip.rglob('*.html')):
    s = h.read_text('utf8')
    for rel, (vt, vb) in back.items():
        at = os.path.relpath(tip / rel, h.parent).replace(os.sep, '/')
        s = s.replace(f'href="{at}?v={vt}"', f'href="/{at}?v={vb}"')
    s = s.replace('href="assets/mark.svg"', 'href="/assets/mark.svg"')
    h.write_text(s, 'utf8')
print(f'{len(back)} sheets: each the base\'s with its fonts beside it; every page\'s sheet and icon addresses set back to the root form')
