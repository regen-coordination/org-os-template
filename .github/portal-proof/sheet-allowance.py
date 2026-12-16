# NEVER MERGE. The stylesheet allowance (portals 0.3.1, the Catalunya pilot's 19: for p7D's ruling, 16 Dec 2026).
# The tip's wall.css is the base's with exactly one block added, the subject tile's (wall-subject.css, here). Taken out,
# the sheet must be the base's byte for byte; then every HTML page's `wall.css?v=<the tip's version>` is set back to the
# base's version (a sheet's version is the first ten hex digits of its sha256). Nothing else is touched: whatever else
# differs is left for the diff that follows, and fails it.
#   python3 sheet-allowance.py <base dir> <tip dir> <block file>
import hashlib, pathlib, sys

base, tip, block = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3]).read_bytes()
sheets = sorted(tip.rglob('wall.css'))
if not sheets:
    sys.exit(f'STYLESHEET DIFFERENT: no wall.css in {tip}')
for t in sheets:
    rel = t.relative_to(tip)
    b = base / rel
    if not b.is_file():
        sys.exit(f'STYLESHEET DIFFERENT: {rel} is not at the base')
    tb, bb = t.read_bytes(), b.read_bytes()
    if tb.count(block) != 1:
        sys.exit(f'STYLESHEET DIFFERENT: {rel} holds the subject block {tb.count(block)} times, not once')
    if tb.replace(block, b'') != bb:
        sys.exit(f'STYLESHEET DIFFERENT: {rel}, beyond the subject block')
    vt, vb = hashlib.sha256(tb).hexdigest()[:10], hashlib.sha256(bb).hexdigest()[:10]
    t.write_bytes(bb)
    named = 0
    for h in sorted(tip.rglob('*.html')):
        s = h.read_bytes()
        n = s.count(f'wall.css?v={vt}'.encode())
        if n:
            h.write_bytes(s.replace(f'wall.css?v={vt}'.encode(), f'wall.css?v={vb}'.encode()))
            named += 1
    print(f'{rel}: the base sheet plus the subject block, exactly; {named} HTML pages named it {vt}, set back to {vb}')
