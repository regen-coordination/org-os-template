#!/usr/bin/env bash
# NEVER MERGE: 0.4.0's gate, through the installed command (GATE.md). The invented page is built with a names list whose
# one line only the page's own words hold: a name ("Every Name", the eyebrow's) and then a never line (the headline's
# word). Each build must be refused with the gate's sentence, its out folder left as it was (empty), and the name or word
# not repeated. Run from the folder the three tarballs are installed in. Usage: gate-refuses.sh <fixtures>
set -euo pipefail
F="$1"; T="$(mktemp -d)"
fail() { echo "FAILED: $*"; exit 1; }
for line in 'Every Name' 'never: headline'; do
  printf '%s\n' "$line" > "$T/names.txt"; rm -rf "$T/out"; mkdir "$T/out"
  b=0; npx --no-install portals build rkc-full --repo "$F/rkc" --out "$T/out" --names "$T/names.txt" --leave-off "$F/rkc/leave-off.json" > "$T/said.txt" 2>&1 || b=$?
  cat "$T/said.txt"
  [ "$b" != 0 ] || fail "'$line': the build was not refused"
  grep -q "^a page would name somebody on the names list: site/portal.html" "$T/said.txt" || fail "'$line': refused, but not by the gate"
  grep -q "Nothing is written" "$T/said.txt" || fail "'$line': the refusal does not say nothing is written"
  [ -z "$(ls -A "$T/out")" ] || fail "'$line': the out folder was written: $(ls -A "$T/out")"
  ! grep -qi "${line#never: }" "$T/said.txt" || fail "'$line': the refusal repeats it"
  echo "== '$line': refused by the gate, the out folder as it was (empty), not repeated"
done
