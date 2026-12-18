# 0.4.2's one named difference (p7D, 18 Dec 2026, "0.4.2's GATE, RULED": "Order of ties: if a byte moves, name it exactly
# as one allowed difference"). 0.4.1 drew a map's ties in the order their records were read; 0.4.2 draws them in the
# roster's order. Run on one page at the base and at the tip (the sheet's name already set aside): exits 0 only when
# the page holds the same ties, each byte for byte (its <g class="wall-tie..."> and its path), and with every tie
# taken out the two pages are the same byte for byte. Prints how many ties, and whether their order moved.
import sys
from collections import Counter
def split(path):
    text = open(path, encoding='utf-8').read()
    ties, rest, i = [], [], 0
    while True:
        j = text.find('<g class="wall-tie', i)
        if j < 0:
            rest.append(text[i:]); break
        k = text.find('</g>', j)
        if k < 0: sys.exit(f'{path}: a tie is not closed')
        rest.append(text[i:j]); ties.append(text[j:k + 4]); i = k + 4
    return ties, ''.join(rest)
bt, br = split(sys.argv[1]); tt, tr = split(sys.argv[2])
if br != tr:
    import difflib
    d = [l for l in difflib.unified_diff(br.split('>'), tr.split('>'), 'base', 'tip', n=1, lineterm='') if not l.startswith(('---', '+++'))]
    print('the page differs outside its ties:', file=sys.stderr)
    for l in d[:60]: print('   ' + l[:240], file=sys.stderr)
    sys.exit(1)
if Counter(bt) != Counter(tt): sys.exit(f'the ties are not the same: {len(bt)} at the base, {len(tt)} at the tip')
print(f'the same {len(tt)} ties, byte for byte; {"their order moved" if bt != tt else "in the same order"}; nothing else differs')
