#!/usr/bin/env bash
# NEVER MERGE: the 0.3.0 proof's added step (product architect, 16 Dec 2026). A taken-away portal file, as the website
# gives one, keeps its publication record's address beside publish: { url } with no target. With the INSTALLED command:
# it builds; the public build's /.well-known/site.standard.publication holds the record's address and _headers says it is
# plain text; a preview carries none; publish --dry-run says the page is the group's to host there and exits 0; publish
# refuses (exit 1); nothing is written by either. Every group, account and address here is invented, and every run goes
# through stand-in.mjs, so a build reaching for the network anywhere else fails.
# Usage: address-only.sh <the installed portals command> <stand-in.mjs> <a scratch folder>
set -euo pipefail
BIN="$1"; STAND_IN="$2"; W="$3"
mkdir -p "$W/portals"
export STAND_IN_DID="did:plc:tidepoolproofinventedaaa" STAND_IN_LOG="$W/stand-in.log"
export NODE_OPTIONS="--import=$STAND_IN"
: > "$STAND_IN_LOG"
fail() { echo "ADDRESS-ONLY PROOF FAILED: $*"; exit 1; }
A="did:plc:aaaaaaaaaaaaaaaaaaaaaaaa"; MINE="at://$A/site.standard.publication/3mabcdefghijk"; URL="https://riverbend.example/"
cat > "$W/portals/riverbend.yaml" <<YAML
portal: 2
starter: library
theme: linen
about: "$A"
publish: { url: "$URL" }
publication: "$MINE"
copy: { title: Riverbend Commons, headline: What the river keeps. }
boards:
  - { kind: joining, source: { list: [{ title: Bring a net }] } }
YAML
cd "$W"
b=0; "$BIN" build riverbend --out out > build.out 2>&1 || b=$?
test "$b" = 0 || { cat build.out; fail "the build exited $b"; }
cat build.out
test "$(cat out/site/.well-known/site.standard.publication)" = "$MINE" || fail "the well-known file holds $(cat out/site/.well-known/site.standard.publication 2>&1)"
grep -qxF '/.well-known/site.standard.publication' out/site/_headers || fail "_headers has no block for the well-known file"
grep -qxF '  Content-Type: text/plain; charset=utf-8' out/site/_headers || fail "_headers does not say it is plain text"
test -f out/site/portal.html || fail "no page"
"$BIN" build riverbend --out preview --preview > preview.out 2>&1 || { cat preview.out; fail "the preview build failed"; }
test ! -e preview/site/.well-known || fail "a preview carries the well-known file"
before=$(find . -type f | sort | xargs sha256sum)
set +e
"$BIN" publish riverbend --dry-run > dry.out 2> dry.err; dry=$?
"$BIN" publish riverbend > pub.out 2> pub.err; pub=$?
set -e
cat dry.out; cat pub.err
test "$dry" = 0 || fail "publish --dry-run exited $dry"
head -1 dry.out | grep -qF "the page is the group's to host at $URL, and nothing is sent anywhere" || fail "the dry run did not say whose the page is"
grep -qF '"url": "https://riverbend.example/"' dry.out || fail "the dry run's record has another address"
test "$pub" = 1 || fail "publish exited $pub"
grep -qF "so a publish has nowhere to send it: the page is the group's to host at $URL" pub.err || fail "publish did not refuse with its sentence"
after=$(find . -type f ! -name 'dry.*' ! -name 'pub.*' | sort | xargs sha256sum)
test "$before" = "$after" || fail "a publish wrote something"
echo "address alone: the file builds, the well-known file holds $MINE, a preview carries none, the dry run says whose the page is, the publish refuses"
