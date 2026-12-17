# The engine's 0.4.0: one matcher, one gate (design note)

> Where this note and the code differ, the code and the README are what is true; this note is corrected in 0.4.1
> (swarm A2, ruled 17 Dec 2026).

LD-2026-084 point 1. Branch `release/portals-04-1`, on 0.3.2's tip. Read whole and accepted by the product architect
(16 Dec 2026, 23:45Z), with three answers and five conditions (A–E), written in below. 0.4.0 is the matcher and the
gate only (D): what was "beside the gate" is 0.4.1, on its own branch.

## 1. One matcher, in the show rule

`nameFinder(list) → (text) => boolean`, exported by `@org-os/show-rule/private-fields`. It reads any string as
written, entity-decoded and percent-decoded, NFC, with accents also folded. It finds each name of two words or more:
- with its words apart, or joined by any separator (spaces of any kind, `-`, `_`);
- run together;
- in either order.

It also finds each handle and each never-show word, one word included. Whatever the allow list allows, it lets pass.
Its tests hold every form once.

Three callers, none keeping any matching of its own:
- the title rule (`titleRuleOf`);
- the item rule (today `noteMayShow`);
- the file gate.

`pageNameProblems` and `nameHits` become thin callers that only say where. The show rule goes to 0.2.0 and the engine
needs it at that version (E): it is released first, by Luiz, and the engine's install proof installs it from its
release file.

One change of behaviour, named and ruled yes: the page check becomes as strict as the title rule is today (accents
folded, either order, handles).

## 2. One list handed in

Names and handles, as today, plus never-show words, in the one names file (ruled): a line `never: <word>` is a word
that must never show, one word included. One file, one flag, and an empty list is still a list. In the Hub, the never-
show words are the portal file's `deny` list, which the page check already reads.

A one-word name stays not looked for unless it is written as a never-show word. The count line says three numbers:
names and handles looked for, words that never show, and one-word names not looked for.

## 3. Where the matcher is asked

**(a) Per item, before it is drawn.** One function, `itemMayShow(item)`, is asked once in a board's last step for every
item of a written source: account, index, library, certified, shelves, calendar, funding and repository. It reads
every string the item carries, drawn or not:
- title, words and meta;
- the names it is drawn under;
- its card fields;
- every address of its record, percent-decoded;
- each subject and label.

Its answer is kept by the record's address, so one note gets one answer on every board and every page. An item that
fails is left out and counted, never named.

**(b) Per file, at the gate.**

**(c) Two items side by side.** The page check reads a page with every tag as a space, on purpose. So an item ending in
a first name, drawn just before one opening with the last name, makes the name though each passed (a). Then:
- The builder keeps, for each page, the strings it drew: board titles, subjects, labels and items.
- When the gate refuses a page, the matcher is asked which items end with the start of a listed name (its head) and
  which begin with its end (its tail); every item that begins with a tail, against every item that ends with that name's
  head (not only the one drawn before it), is a pair. So it may leave out more than the neighbour, never less.
- Each round leaves out the later item of EVERY pair that hits (B), and the page is drawn again. What this leaves out
  has its own number in the build line.
- A board's title beside an item is not resolved: a title is the group's own words, and the page stays refused, so the
  group changes its title or its list (ruled 17 Dec 2026; the clause that left out the earlier item instead is struck).
- After three rounds, or when no pair hits, a refusal is a bug, and the refusal says so.
- The gate names a pair by position, never by the name.
- Test: two invented notes, one ending in an invented first name and the next opening with the last. The page is
  drawn with the second left out and a count of one.

## 4. One gate where files are written

`buildInMemory` becomes THE builder. Every build makes its whole set of files in memory, name to bytes. The gate reads
every file that holds words before anything is written:
- `.html`, `.json`, `.txt`, `.xml`;
- the well-known file;
- a tile's files before they are packed.

Which files it reads (A): every file it can decode as text (UTF-8, no NUL), not a list of endings; it skips only the
package's own shipped assets, proven byte-equal to the package's copy by hash.

Only then does it write, in one move:
- **To disk** (the command and the Hub): into a fresh sibling folder, then renamed into `<out>/site`. A refused build
  leaves nothing, and `<out>` holds only what it held before. An `<out>/site` that is already there is refused, never
  replaced (ruled).
- **To a tile** (`portals tile`): the gated set is what gets packed.
- **To memory** (the browser and the Hub's preview): the set is handed back only after the gate.

The Hub:
- It hands its people file to the gate before reading anything, so "asked first" holds there too.
- What it adds goes into the set before the gate, so it passes the gate too: the Function beside a site that isn't
  static, and the members' seal.
- Its GitHub Pages step (since 0.3.2 it makes addresses relative) rewrites the set before the gate rather than files
  after it. It changes addresses only, and the gate still reads the result.

A page that reads groups with no `leave_off` is not the gate's to refuse in 0.4.0: its build is written and warns that
it cannot be published, and the Hub's publishing refuses it. A public build refusing it, a preview only, is 0.4.1's.

Writers that go: `build.ts`, `site.ts`'s and `look.ts`'s writes, the command's `mkdirSync`, and
`tile/snapshot.ts`'s writes, which move behind the gate. Writers that stay: `new` and `beginFrom`, which each write one
portal file. That file is the group's own words, not a built page.

## 5. What a build would hold back, asked before building (for the website)

`wouldHoldBack(file, given) → [{ board, source, why }]`. It is the gate's own answer, asked without building. It covers:
- boards held back without a names list or a page check;
- boards a preview leaves out with no index;
- a page that can't be published without `leave_off`.

The website then stops keeping its own copy of `WRITTEN_SOURCES`, and the command's refusals are built from the same
answer.

## Proofs

- The byte proofs stay identical for a page with no hit, against 0.3.2, with no allowance.
- A new made-to-fail twin: one file that isn't html (`api/portal.json`) holds a listed name. The build must refuse, and
  the out folder must be as it was.
- A test reads every module of the build path and fails on any `writeFileSync`, `cpSync`, `appendFileSync`,
  `renameSync`, `mkdirSync` or `unlinkSync` outside the gate, `new` and `beginFrom`, naming the module. That way a new
  writer has to be a decision.

## 0.4.1, on its own branch (D): what was beside the gate

- Calendar and repository boards read through the guarded reader.
- The browser reader's body read races the abort.
- The snapshot: its "no index" sentence, the README on its files, and an invented sample.
- `new` says when placeholder words are still there; the README says how to make a names list.
- `publish` keeps the kept form of the address.
- An encoded dot at an address's end.

Before any release question, every pilot rebuilds its page and reports the drawn and left-out counts before and
after, counts only (C). At READY, the brief's checklist (1–10, A–K, and the U, V and Q leads) is answered item by
item: closed by the gate, moved to 0.4.1, or not done and why.

## Departure, accepted for 0.4.0 (p7D, 17 Dec 2026)

Three modules of the engine still write files: `build.ts`, `site.ts` and `look.ts`, the Hub's build of a look. They
write into the fresh folder the Hub's gate reads before the one move into `out`, so nothing they write leaves ungated.
Building the Hub's look in memory, as the command does, is 0.4.1's first item. The writers test names all three.
