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
line=$(printed "$W/library"); [ "$line" = 'portals build tidepool --out site --names names.txt' ] || fail "library's line: $line"
if build_as_printed "$W/library" "$line"; then fail "library's line ran before names.txt was written"; fi
grep -q 'write it first, one name or @handle a line' "$W/library.build.err" || fail "the line run before names.txt did not say to write it"
rm -rf "$W/library/site"
: > "$W/library/names.txt"
build_as_printed "$W/library" "$line" || fail "library's printed line exited $?"; page "$W/library" "$line"

# collection: --index <the index folder>
starter "$W/collection" tidepool --starter collection
line=$(printed "$W/collection"); [ "$line" = 'portals build tidepool --out site --names names.txt --index <the index folder>' ] || fail "collection's line: $line"
grep -qF 'Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.' "$W/collection.new.out" || fail "collection: no sentence on leave_off (0.2.0)"
: > "$W/collection/names.txt"
build_as_printed "$W/collection" "$(filled "$line")" || fail "collection's printed line exited $?"; page "$W/collection" "$line"

# network: --index and --leave-off, and the sentence on what publishing still needs.
starter "$W/network" tidepool --starter network
line=$(printed "$W/network"); [ "$line" = 'portals build tidepool --out site --names names.txt --index <the index folder> --leave-off <the leave-off list>' ] || fail "network's line: $line"
grep -qF 'Before it is published, give leave_off in the file the address of a page where a group can ask not to be shown.' "$W/network.new.out" || fail "network: no sentence on leave_off"
: > "$W/network/names.txt"
build_as_printed "$W/network" "$(filled "$line")" || fail "network's printed line exited $?"; page "$W/network" "$line"

# group --account: the line builds a preview from the (stood-in, invented) account; a public build says what it lacks.
starter "$W/group-account" tidepool --starter group --account "$STAND_IN_DID"
line=$(printed "$W/group-account"); [ "$line" = 'portals build tidepool --out site --names names.txt --preview' ] || fail "group --account's line: $line"
grep -qF "A public build needs the organisation's profile record on the account, which org-os publishes; until then, --preview builds the page." "$W/group-account.new.out" || fail "group --account: no sentence on the profile record"
: > "$W/group-account/names.txt"
build_as_printed "$W/group-account" "$line" || fail "group --account's printed line exited $?"; page "$W/group-account" "$line"
grep -q "https GET pds.tidepool.example" "$STAND_IN_LOG" || fail "group --account: the build never read the account"
if build_as_printed "$W/group-account" 'portals build tidepool --out public --names names.txt'; then fail "a public build without a profile record was not refused"; fi
grep -qF "A public page needs the organisation's profile record on the account, which org-os publishes; --preview builds the page without it" "$W/group-account.build.err" || fail "the public build's refusal does not say what the account lacks"

# project --repo <an instance>: the line names it; the file is given its repository as new's sentence says, then built.
starter "$W/project" tidepool --starter project --repo "$INST"
line=$(printed "$W/project"); [ "$line" = "portals build tidepool --out site --names names.txt --repo $INST" ] || fail "project's line: $line"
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

echo "== the stand-in's answers (nothing else was reached):"; sort "$STAND_IN_LOG" | uniq -c
echo "every starter: new, then the printed line, ran as printed"
