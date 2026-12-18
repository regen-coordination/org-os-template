# 0.4.2's one named difference (p7D, 18 Dec 2026, "0.4.2's GATE, RULED": "Order of ties: if a byte moves, name it exactly
# as one allowed difference"). 0.4.1 drew a map's ties in the order their records were read; 0.4.2 draws them in the
# roster's order. The order shows twice on a page: the drawn ties (<g class="wall-tie...">...</g>) and the ties' rows
# under the map (<li class="portal-row portal-row-w">...</li> saying 'both sides say it' or 'one side says it').
# Run on one page at the base and at the tip (the sheet's name already set aside): exits 0 only when the page holds the
# same ties and the same tie rows, each byte for byte, and with every one taken out the two pages are the same byte for
# byte. Prints how many, and whether their order moved; on a failure, what differs.
import sys
from collections import Counter
ROW = '<li class="portal-row portal-row-w">'
SAYS = ('<span class="portal-row-s">both sides say it</span>', '<span class="portal-row-s">one side says it</span>')
def split(path):
    text = open(path, encoding='utf-8').read()
    ties, rows, rest, i = [], [], [], 0
    while True:
        g, r = text.find('<g class="wall-tie', i), text.find(ROW, i)
        js = [j for j in (g, r) if j >= 0]
        if not js:
            rest.append(text[i:]); break
        j = min(js)
        end = '</g>' if j == g else '</li>'
        k = text.find(end, j)
        if k < 0: sys.exit(f'{path}: a tie or a row is not closed')
        unit = text[j:k + len(end)]
        if j == g: ties.append(unit)
        elif any(s in unit for s in SAYS): rows.append(unit)
        else:
            rest.append(text[i:k + len(end)]); i = k + len(end); continue
        rest.append(text[i:j]); i = k + len(end)
    return ties, rows, ''.join(rest)
bt, brw, br = split(sys.argv[1]); tt, trw, tr = split(sys.argv[2])
if br != tr:
    import difflib
    d = [l for l in difflib.unified_diff(br.split('>'), tr.split('>'), 'base', 'tip', n=1, lineterm='') if not l.startswith(('---', '+++'))]
    print('the page differs outside its ties and their rows:', file=sys.stderr)
    for l in d[:60]: print('   ' + l[:240], file=sys.stderr)
    sys.exit(1)
if Counter(bt) != Counter(tt): sys.exit(f'the ties are not the same: {len(bt)} at the base, {len(tt)} at the tip')
if Counter(brw) != Counter(trw): sys.exit(f'the tie rows are not the same: {len(brw)} at the base, {len(trw)} at the tip')
moved = 'their order moved' if (bt != tt or brw != trw) else 'in the same order'
print(f'the same {len(tt)} ties and {len(trw)} tie rows, byte for byte; {moved}; nothing else differs')
