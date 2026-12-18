#!/usr/bin/env bash
# NEVER MERGE: 0.4.0's gate, made to meet a name where no page shows it (GATE.md's proofs). The tip's Hub is made to put
# an invented listed name into api/portal.json only (both writers of it, the engine's and the Hub's), the model a served build keeps; the build must be refused, naming
# that file, and its out folder must be as it was: empty. At the base (0.3.2, no gate) the same build must be written,
# the name in its model: the refusal is the gate's. Usage: name-in-json.sh <fixtures> <packages/admin> refused|written
set -euo pipefail
F="$1"; A="$2"; WANT="$3"; T="$(mktemp -d)"
cp -R "$F/rkc" "$T/repo"
printf 'people:\n  - { handle: wren-h, title: Wren Halvorsen, full_name: Wren Halvorsen, consent_status: unasked, roles: [] }\n' > "$T/repo/private/people.yaml"
E="$A/../portals/src/site.ts"; H="$A/server/portal/site.ts"
cp "$E" "$T/engine-site.ts.keep"; cp "$H" "$T/hub-site.ts.keep"
# both writers of the model, the engine's (a look's or a wall's) and the Hub's (the first shape)
sed -i.bak "s|      put('api/portal.json', json)|      put('api/portal.json', json.replace(/}\\\\s*\$/, ',\"proof\":\"Wren Halvorsen\"}'))|" "$E"
sed -i.bak "s|  put('site/api/portal.json', json)|  put('site/api/portal.json', json.replace(/}\\\\s*\$/, ',\"proof\":\"Wren Halvorsen\"}'))|" "$H"
grep -q '"proof":"Wren Halvorsen"' "$E" && grep -q '"proof":"Wren Halvorsen"' "$H" || { echo "the fault was not made"; exit 1; }
mkdir -p "$T/out"
set +e
( cd "$A" && npx tsx scripts/portal.ts build rkc-full --repo "$T/repo" --out "$T/out" --audience public --leave-off "$T/repo/leave-off.json" ) > "$T/said.txt" 2>&1
code=$?
set -e
cp "$T/engine-site.ts.keep" "$E"; cp "$T/hub-site.ts.keep" "$H"; rm -f "$E.bak" "$H.bak"
tail -3 "$T/said.txt"
if [ "$WANT" = written ]; then
  [ "$code" = 0 ] || { echo "THE BASE REFUSED IT: the step cannot tell the gate from what came before"; exit 1; }
  grep -q "Wren Halvorsen" "$T/out/site/api/portal.json" || { echo "THE BASE WROTE NO NAME: the fault was not made"; exit 1; }
  echo "written at the base, the name in its model: without the gate it leaves"; exit 0
fi
[ "$code" != 0 ] || { echo "NOT REFUSED: the build wrote a page whose model names somebody on the list"; exit 1; }
grep -q "api/portal.json" "$T/said.txt" || { echo "REFUSED, BUT NOT FOR THE MODEL: see above"; exit 1; }
[ -z "$(ls -A "$T/out")" ] || { echo "THE OUT FOLDER WAS WRITTEN: $(ls -A "$T/out")"; exit 1; }
! grep -q "Wren Halvorsen" "$T/said.txt" || { echo "THE REFUSAL REPEATS THE NAME"; exit 1; }
echo "refused, naming api/portal.json; the out folder is as it was (empty); the name is not repeated"
