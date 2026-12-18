# 0.4.2's one named difference (p7D, 18 Dec 2026, "0.4.2's GATE, RULED": "Order of ties: if a byte moves, name it exactly
# as one allowed difference"). 0.4.1 drew a map's ties in the order their records were read; 0.4.2 draws them in the
# roster's order. The order shows on a page in the drawn ties (<g class="wall-tie"> or <g class="wall-tie wall-tie-both">,
# in the map and in its ledger's gutter; a group's node, <g class="wall-tie-g...">, is NOT one and stays exact) and in the
# ties' rows under the map (<li class="portal-row portal-row-w">...</li> saying 'both sides say it' or 'one side says it').
# Run on one page at the base and at the tip (the sheet's name already set aside): exits 0 only when the page holds the
# same ties and the same tie rows, each byte for byte, and with every one taken out the two pages are the same byte for
# byte. Prints how many, and whether their order moved; on a failure, what differs.
import sys
from collections import Counter
ROW = '<li class="portal-row portal-row-w">'
TIES = ('<g class="wall-tie">', '<g class="wall-tie wall-tie-both">', '<g class="wall-tie" ', '<g class="wall-tie wall-tie-both" ')
def tie_at(text, i):
    j = -1
    for t in TIES:
        k = text.find(t, i)
        if k >= 0 and (j < 0 or k < j): j = k
    return j
SAYS = ('<span class="portal-row-s">both sides say it</span>', '<span class="portal-row-s">one side says it</span>')
def split(path):
    text = open(path, encoding='utf-8').read()
    ties, rows, rest, i = [], [], [], 0
    while True:
        g, r = tie_at(text, i), text.find(ROW, i)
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
