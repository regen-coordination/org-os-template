# One matcher, one gate: what the code does (0.4.1)

LD-2026-084 point 1. This was the design note for 0.4.0, read and accepted on 16 Dec 2026 with three answers and five
conditions (A–E). Swarm A2 read it against the code on 17 Dec 2026 and found sentences that did not hold; the product
architect ruled it rewritten claim by claim in 0.4.1. So it now says what the code does at 0.4.1, each claim with the
file that holds it; where the design and the code still differ, it says so under **Not yet**. The code and the README
stay what is true.

## 1. One matcher, in the show rule

`nameFinder(list) → (text) => boolean`, exported by `@org-os/show-rule/private-fields`. It reads any string as
written, entity-decoded and percent-decoded, NFC, with accents also folded. It finds each name of two words or more:
- with its words apart, or joined by any separator (spaces of any kind, `-`, `_`);
- run together;
- in either order.

It also finds each handle and each never-show word, one word included. What the allow list allows passes, as the
hit is written. Its tests hold every form once (`show-rule/test/name-finder.test.mjs`).

The engine's three callers keep no matching of their own: the title rule (`titleRuleOf`, `nameRules.ts`), the item
rule (`itemMayShow`, `wallCore.ts`) and the file gate (`gate.ts`). `pageNameProblems` and `nameHits` call it and only
say where. The page check is as strict as the title rule (accents folded, either order, handles): the one change of
behaviour, ruled yes.

**Not yet:** the Hub's `sanitise.ts` keeps an older handle check of its own beside the matcher (A2 12).

The show rule is at 0.2.0 and the engine needs it at that version (E); its file is released first, by Luiz, and the
engine's install proof downloads that file by its sha256.

## 2. One list handed in

Names and handles, plus never-show words, in one names file: a line `never: <word>` is a word that must never show, one
word included (`nameRules.ts`). One file, one flag (`--names`), and an empty file is still a list. A refused build says
which line of the list it met, by its number, never its words.

In the Hub the list is the instance's people file, and the portal file's `names.deny` words are never-show words too:
since 0.4.0's last commits the Hub's gate takes them and its allowances, so they are looked for in every file of the
set, not only the page and the model (`admin/server/portal/site.ts`).

A one-word name is not looked for unless it is written as a never-show word. The command's count line says how many
names and handles were looked for, which is said even when it is nought (`checked against 0 names`, for an empty list);
how many never-show words, only when there are any; and how many one-word names were left out, only when any were
(`namesCheckedLine`, said by `portals build` and `portals tile`).

## 3. Where the matcher is asked

**(a) Per item, before it is drawn.** `itemMayShow(may, item)` is asked of every item of a board that reads words
people wrote, in the board's last step (`wallCore.ts`). It reads every string the item carries, drawn or not: title,
words and meta; the names it is drawn under; its card fields; every address of its record, percent-decoded; each
subject and label. An item it refuses is left out and counted on that board's own line, never named.

One record has one answer on every board of a page: when a later board's check refuses a record an earlier board drew,
the page is drawn once again with that record left out everywhere, and the build says how many records that left out.
A board records as drawn only what it draws: a notes board up to its limit, a collections board what its subjects and
limit keep (`recordPasses`, 0.4.1).

**(b) Per file, at the gate.** See part 4.

**(c) Two items side by side** (`memory.ts`, `besideIn`). The page check reads a page with every tag as a space, on
purpose, so an item ending in a first name drawn near one opening with the last name makes the name though each passed
(a). When the gate refuses a page built in memory:
- for each hit in the page's text, and each way of cutting it into a head and a tail, every item with a string that
  ends in the head (and is no hit itself) is paired with every other item with a string that begins with the tail;
  a pair whose two strings, joined by a space, make the hit is a pair that hits. Only items read from words people
  wrote (notes and records) are paired.
- Each round leaves out the second item of every pair that hits, and the page is built again; what this leaves out
  has its own number in the build's line.
- When no pair hits, the gate's own refusal stands, as it was: a board title or the group's own words beside an item
  are the group's to change (ruled 17 Dec 2026).
- After three rounds a page still refused is said to be a fault of the rule, not of the file, and nothing is written.
- Test: two invented notes, one ending in an invented first name and the next opening with the last; the page is
  drawn with the second left out and a count of one (`v2.sidebyside.test.ts`).

**Not yet:** side by side is the in-memory build's: the command and the browser have it; the Hub's builds do not. A
refusal it cannot resolve names no pair.

## 4. One gate where files are written

`gateSet(set, gate)` (`gate.ts`) reads every file of a set that it can decode as text (UTF-8, no NUL), not a list of
endings, and skips only the package's own shipped assets, proven byte-equal to the package's copy by sha256 (A). It
counts the files it did not read as text, and every gating path that prints a line says that number. A path in the
set that is absolute or has `..` is refused; a symbolic link in a folder read for the gate is refused (`site.ts`).

Where each build is gated:
- **The command** (`portals build`) builds the whole set in memory (`buildInMemory`), gates it, and only then writes
  it, into a fresh folder moved into `<out>/site` in one move (`gateWrite.ts`). A refused build leaves nothing; an
  `<out>/site` already there is refused, never replaced.
- **The browser** (`@org-os/portals/browser`) builds the same set in memory and hands it back after the page check.
- **The Hub's build** writes into a fresh folder, never the out folder itself, gates every file there before anything
  moves, then moves the folder
  into `out` in one move; a refused build leaves nothing (`admin/server/portal/site.ts`). A page in one of the six
  looks is made in memory by the engine (`buildSite` into a `memoryFolder`, 0.4.1) and written into that fresh folder
  whole; the Hub's own skins are written through a folder over its disk, as their page is the app's. What the Hub adds
  (the Function beside a site that is not static, the members' seal) is in the folder before the gate.
- **The GitHub Pages stage** makes its addresses relative in a fresh folder and gates the result before the one move
  (`githubPages.ts`).
- **A tile** is packed from one read of the build: the gate reads those bytes and the tile's own record, and exactly
  those are written (`packTile`). Every tile gates: the command's `portals tile` always needs `--names` (an empty file
  is a list) and is refused without it before anything is read (0.4.1); the Hub's tile verb hands `--names`, else the
  instance's people file, and refuses with neither. The tile asks for its list first (reading the names file), then its
  out folder, before it reads the build.

A page that draws groups read from their pages with no `leave_off` is refused, in a public build, from its file alone,
before anything is read: by the command and the browser (0.4.1). The Hub warns at build and refuses at publishing.

**Not yet:**
- The Hub's builds are gated on disk, in their fresh folder, not as a set in memory, and its own skins are built there;
  side by side is not theirs.
- The Hub opens its index and reads its settings before it reaches its names check, so "asked before anything is
  read" holds for the command and the browser only.

## 5. What a build would hold back, asked before building

`wouldHoldBack(config, { names, index, preview }) → [{ board, source, why }]` (`wallCore.ts`, exported by the
browser entry) answers without building: boards held back without a names list, boards a preview leaves out with no
index, and a page that cannot be published without `leave_off`.

**Not yet:** nothing in the engine or the Hub calls it: the website is its intended caller, and the Hub still keeps
its own list of the sources people write (`writtenSourcesOf`). It is the same rule the builds use, not the gate's
answer, and it has no flag for a page check.

## Proofs

- The byte proof against 0.3.2, with no allowance, is identical for pages with no hit (0.4.0, run on GitHub).
- Its made-to-fail twin puts a listed name in `api/portal.json` only: the build refuses and the out folder is as it
  was.
- `admin/tests/portal/v2.writers.test.ts` reads every module of the engine's source and the Hub's portal server, and
  fails, naming the module, when one that writes a file (`writeFileSync`, `cpSync`, `appendFileSync`, `renameSync`,
  `mkdirSync`, `unlinkSync`) is not on its list, each with its reason. The list is exact: a module that stops writing
  leaves it too.
