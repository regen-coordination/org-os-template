#!/usr/bin/env bash
# NEVER MERGE: the 0.1.1 proof's starter step. For every starter the installed `portals` command offers: `portals new` in
# an empty folder, then the build line it PRINTS, run as printed in the same folder, its placeholders given invented
# inputs and names.txt written empty first (as new's own sentence says). Each must exit 0 and write a page. project and
# group without their flag must be refused (exit 1) and write nothing; a line run before names.txt must say to write it.
# Every run goes through stand-in.mjs: a host it does not stand in is refused, so a build reaching for the network
# anywhere else fails.
# Usage: starters.sh <the installed portals command> <stand-in.mjs> <a scratch folder>
set -euo pipefail
BIN="$1"; STAND_IN="$2"; W="$3"
mkdir -p "$W"
export STAND_IN_DID="did:plc:tidepoolproofinventedaaa" STAND_IN_LOG="$W/stand-in.log"
export NODE_OPTIONS="--import=$STAND_IN"
: > "$STAND_IN_LOG"
fail() { echo "STARTER PROOF FAILED: $*"; exit 1; }

# The invented inputs a printed placeholder is given: an index snapshot that holds nothing, a leave-off list that asks
# for nothing, and an org-os instance folder with no data/ (the project's standing board is then left out, and said).
IDX="$W/index"; mkdir -p "$IDX"; printf '{"readAt":"%s","accounts":[],"files":{}}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$IDX/snapshot.json"
LEAVE="$W/leave-off.json"; printf '{"dids":[],"sites":[]}\n' > "$LEAVE"
INST="$W/instance"; mkdir -p "$INST"

# new, in an empty folder; prints what it said; answers the printed build line, its placeholders filled.
starter() { # <folder> <new's arguments...>
  local d="$1"; shift
  mkdir "$d"
  (cd "$d" && "$BIN" new "$@") > "$d.new.out" 2> "$d.new.err" || { cat "$d.new.out" "$d.new.err"; fail "new $* exited $?"; }
  echo "== new $*"; sed 's/^/   /' "$d.new.out"
  grep -qx 'build it with:' "$d.new.out" || fail "new $* printed no build line"
}
printed() { grep -A1 -x 'build it with:' "$1.new.out" | tail -1 | sed 's/^ *//'; }
filled() { sed -e "s#<the index folder>#$IDX#" -e "s#<the leave-off list>#$LEAVE#" <<< "$1"; }
build_as_printed() { # <folder> <line>: runs the line in the folder; answers its exit code
  local d="$1" line="$2"
  case "$line" in "portals build "*) ;; *) fail "the printed line is not a portals build line: $line" ;; esac
  if grep -q '<[^>]*>' <<< "$line"; then fail "a placeholder is left: $line"; fi
  echo "   ran: $line"
  set +e; (cd "$d" && "$BIN" ${line#portals }) > "$d.build.out" 2> "$d.build.err"; local code=$?; set -e
  sed 's/^/   | /' "$d.build.out" "$d.build.err"
  return $code
}
page() { # <folder> <the line run>: the page is <out>/site/index.html, <out>/site/ being the folder to host, and nothing beside site/ in <out>
  local d="$1" out; out=$(sed -E 's/.* --out ([^ ]+).*/\1/' <<< "$2")
  test -f "$d/$out/site/index.html" || fail "$d: no $out/site/index.html, the folder to host"
  [ "$(ls -A "$d/$out")" = "site" ] || fail "$d: $out holds more than site/: $(ls -A "$d/$out" | tr '\n' ' ')"
  echo "   wrote: $(find "$d/$out/site" -type f | wc -l | tr -d ' ') files, $out/site/index.html"
}

# library: the line alone; and the line run before names.txt says to write it.
starter "$W/library" tidepool --starter library
line=$(printed "$W/library"); [ "$line" = 'portals build tidepool --out site --names names.txt --preview' ] || fail "library's line: $line"
if build_as_printed "$W/library" "$line"; then fail "library's line ran before names.txt was written"; fi
grep -q 'write it first, one name or @handle a line' "$W/library.build.err" || fail "the line run before names.txt did not say to write it"
rm -rf "$W/library/site"
: > "$W/library/names.txt"
build_as_printed "$W/library" "$line" || fail "library's printed line exited $?"; page "$W/library" "$line"

# collection: a preview without an index leaves its index boards out and says so (0.3.1, Catalunya 13)
starter "$W/collection" tidepool --starter collection
line=$(printed "$W/collection"); [ "$line" = 'portals build tidepool --out site --names names.txt --preview' ] || fail "collection's line: $line"
grep -qF 'Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.' "$W/collection.new.out" || fail "collection: no sentence on leave_off (0.2.0)"
grep -qF "Its boards that read the network's index are drawn with --index <the index folder>, which a public build needs." "$W/collection.new.out" || fail "collection: no sentence on the index (Catalunya 13)"
: > "$W/collection/names.txt"
build_as_printed "$W/collection" "$line" || fail "collection's printed line exited $?"; page "$W/collection" "$line"
cat "$W/collection.build.out" "$W/collection.build.err" | grep -q "the network's index, which this preview was not given (--index), and .* left out" || fail "collection: its preview did not say what it left out (Catalunya 13)"

# network: --index and --leave-off, and the sentence on what publishing still needs.
starter "$W/network" tidepool --starter network
line=$(printed "$W/network"); [ "$line" = 'portals build tidepool --out site --names names.txt --index <the index folder> --leave-off <the leave-off list> --preview' ] || fail "network's line: $line"
grep -qF 'Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.' "$W/network.new.out" || fail "network: no sentence on leave_off"
: > "$W/network/names.txt"
build_as_printed "$W/network" "$(filled "$line")" || fail "network's printed line exited $?"; page "$W/network" "$line"

# group --account: the line builds a preview from the (stood-in, invented) account; a public build says what it lacks.
starter "$W/group-account" tidepool --starter group --account "$STAND_IN_DID"
line=$(printed "$W/group-account"); [ "$line" = 'portals build tidepool --out site --names names.txt --preview' ] || fail "group --account's line: $line"
grep -qF "A public build needs a name on the account: the organisation's profile record, which org-os publishes, or else a display name on its ordinary profile; until then, --preview builds the page." "$W/group-account.new.out" || fail "group --account: no sentence on the profile record"
: > "$W/group-account/names.txt"
build_as_printed "$W/group-account" "$line" || fail "group --account's printed line exited $?"; page "$W/group-account" "$line"
grep -q "https GET pds.tidepool.example" "$STAND_IN_LOG" || fail "group --account: the build never read the account"
if build_as_printed "$W/group-account" 'portals build tidepool --out public --names names.txt'; then fail "a public build without a profile record was not refused"; fi
grep -qF "set a display name on the account, or publish an organisation's profile record (org-os publishes one); --preview builds the page without it" "$W/group-account.build.err" || fail "the public build's refusal does not say what the account lacks"

# project --repo <an instance>: the line names it; the file is given its repository as new's sentence says, then built.
starter "$W/project" tidepool --starter project --repo "$INST"
line=$(printed "$W/project"); [ "$line" = "portals build tidepool --out site --names names.txt --repo $INST --preview" ] || fail "project's line: $line"
grep -qF "Name the project's public repository in the file's repository board before you build." "$W/project.new.out" || fail "project: no sentence on the repository"
grep -q 'repository: owner/tidepool' "$INST/portals/tidepool.yaml" || fail "project: the starter's repository placeholder is not owner/tidepool"
sed -i.bak 's#repository: owner/tidepool#repository: example-org/tidepool#' "$INST/portals/tidepool.yaml"; rm "$INST/portals/tidepool.yaml.bak"
: > "$W/project/names.txt"
build_as_printed "$W/project" "$line" || fail "project's printed line exited $?"; page "$W/project" "$line"
grep -q 'example-org/tidepool' "$STAND_IN_LOG" || fail "project: the build never read its repository"
grep -q 'is left out' "$W/project.build.err" || fail "project: the standing board was not said to be left out"

# project, and group without --account: refused in an empty folder, nothing written.
for s in project group; do
  d="$W/refused-$s"; mkdir "$d"
  set +e; (cd "$d" && "$BIN" new tidepool --starter "$s") > "$d.out" 2> "$d.err"; code=$?; set -e
  [ "$code" = 1 ] || fail "new --starter $s without its flag exited $code, not 1"
  grep -q 'reads an org-os instance.*: give --repo <its folder>' "$d.err" || fail "new --starter $s: the refusal does not say what to give"
  [ ! -e "$d/portals" ] || fail "new --starter $s wrote a file though refused"
  echo "== new tidepool --starter $s (refused, exit 1): $(cat "$d.err")"
done

# 0.3.1 (p7D, 16 Dec 2026): every printed line is a preview and says how the public build is asked for; every page of a
# preview carries the mark and a public build's none; the collection's preview-only board is left out of its public
# build, and said; the group starter reads its needs by a word, and no starter names a working type.
G='This builds a preview, marked on its page and never published; the public build is the same line without --preview.'
MARK='<div class="wall-waits wall-preview-mark" role="note"><b>A preview</b>'
for s in library collection network group-account project; do
  grep -qxF "$G" "$W/$s.new.out" || fail "$s: new did not say how the public build is asked for (0.3.1, G)"
  for f in $(find "$W/$s/site/site" -name '*.html' | sort); do
    [ "$(grep -oF "$MARK" "$f" | wc -l | tr -d ' ')" = 1 ] || fail "$s: ${f#$W/} does not carry the preview's mark once (0.3.1, F)"
  done
  echo "== $s: every page of its preview carries the mark once ($(find "$W/$s/site/site" -name '*.html' | wc -l | tr -d ' ') pages)"
done
for s in library collection; do
  line=$(printed "$W/$s"); pub="${line% --preview}"; pub="${pub/--out site/--out public}"
  # a collection's public build reads its index boards, so it is given the index, as new says it must be (Catalunya 13)
  if [ "$s" = collection ]; then
    pub="$pub --index <the index folder>"
    # 0.4.1 (p89, ruled 17 Dec 2026): the collection draws groups, so its public build AS WRITTEN is refused until
    # leave_off is set, on the file alone, nothing written; new says so after the preview line. Then the commented line
    # is given an invented address and the same public build is made.
    SAYS='Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.'
    [ "$(grep -nxF "$G" "$W/$s.new.out" | cut -d: -f1)" -lt "$(grep -nF "$SAYS" "$W/$s.new.out" | cut -d: -f1)" ] || fail "$s: new does not say the leave_off sentence after the preview line (0.4.1)"
    grep -qE '^# leave_off: "https://…" +# the page where a group asks not to be shown' "$W/$s/portals/tidepool.yaml" || fail "$s: the starter does not carry the commented leave_off line (0.4.1)"
    if build_as_printed "$W/$s" "$(filled "$pub")"; then fail "$s: its public build as written was not refused for leave_off (0.4.1)"; fi
    grep -qF "draws groups that did not ask to be on it, and has no leave_off" "$W/$s.build.err" || fail "$s: the public refusal does not say leave_off (0.4.1)"
    [ ! -e "$W/$s/public" ] || [ -z "$(ls -A "$W/$s/public")" ] || fail "$s: a refused public build wrote into public/ (0.4.1)"
    echo "== $s: its public build as written is refused for leave_off, nothing written (0.4.1)"
    sed -i.bak 's|^# leave_off: "https://…"|leave_off: "https://tidepool.example/leave-off"|' "$W/$s/portals/tidepool.yaml"; rm "$W/$s/portals/tidepool.yaml.bak"
    grep -q '^leave_off: "https://tidepool.example/leave-off"' "$W/$s/portals/tidepool.yaml" || fail "$s: leave_off was not set"
    rm -rf "$W/$s/public"
  fi
  build_as_printed "$W/$s" "$(filled "$pub")" || fail "$s: the public build (the line without --preview) exited $?"; page "$W/$s" "$pub"
  if grep -rqF 'wall-preview-mark' "$W/$s/public/site"; then fail "$s: a public build carries the preview's mark"; fi
  echo "== $s: its public build carries no mark"
done
grep -qF 'is drawn only in a preview: a public build leaves it out' "$W/collection.build.err" || fail "collection: its public build did not leave out, and say, the preview-only board (0.3.1, J3)"
grep -qE '^ *preview: true' "$W/collection/portals/tidepool.yaml" || fail "collection: the starter has no preview-only board"
grep -q 'reads: needs' "$W/group-account/portals/tidepool.yaml" || fail "group --account: the starter does not read its needs by a word (0.3.1, C)"
if grep -rq 'orgosnetwork' "$W"/*/portals/*.yaml; then fail "a starter's file names a working type (0.3.1, C)"; fi
echo "== 0.3.1: printed lines are previews, every preview page marked, public builds unmarked, the preview-only board left out and said, needs read by a word"

# 0.3.2 (p7D, 16 Dec 2026): a page hosted below a domain's root is drawn: nothing a built page or sheet names begins at
# the domain's root, in any starter's build (the installed command's), preview or public
for d in $(find "$W" -type d -name site -path '*/site/site' | sort); do
  if grep -rlP '="/(?!/)|url\(\s*["'"'"']?/(?!/)' --include='*.html' --include='*.css' "$d" > /dev/null; then fail "${d#$W/}: a page or sheet names a file from the domain's root (0.3.2)"; fi
done
echo "== 0.3.2: nothing any built page or sheet names begins at the domain's root ($(find "$W" -type d -name site -path '*/site/site' | wc -l | tr -d ' ') builds)"

echo "== the stand-in's answers (nothing else was reached):"; sort "$STAND_IN_LOG" | uniq -c
echo "every starter: new, then the printed line, ran as printed"
