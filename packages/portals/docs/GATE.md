# The engine's 0.4.0: one matcher, one gate (design note, for the product architect's read before code)

LD-2026-084 point 1. Branch `release/portals-04-1`, on 0.3.2's tip (not 0.3.1's, so the page-under-a-path fix stays).
This note is the first commit; nothing else is written until it is read.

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
needs it at that version; publishing it is Luiz's act, and it comes before the engine's.

One change of behaviour, named: the page check becomes as strict as the title rule is today (accents folded, either
order, handles).

## 2. One list handed in

Names and handles, as today, plus never-show words. The page check already takes a `deny` list; nothing gives it one
yet. Options for how a group writes it:
- **(a)** a second file, `--never <file>`;
- **(b)** marked lines in the one names file, where a line starting with `!` is a word that must never show.

**I recommend (b):** one file, one flag, and an empty list is still a list. The Hub's people file gains the same thing
as a `never:` list.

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
- The builder keeps, for each page, the strings it drew in order: board titles, subjects, labels and items.
- When the gate refuses a page, it asks the matcher over each adjacent pair of those strings, joined by a space.
- The later string of the first pair that hits is left out and counted. If that string is a board's title, the earlier
  item goes instead. The page is then drawn again.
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

Only then does it write, in one move:
- **To disk** (the command and the Hub): into a fresh sibling folder, then renamed into `<out>/site`. A refused build
  leaves nothing, and `<out>` holds only what it held before. The open question is an `<out>/site` that is already
  there: refuse it, as now, or replace it whole in the same move. I recommend refusing.
- **To a tile** (`portals tile`): the gated set is what gets packed.
- **To memory** (the browser and the Hub's preview): the set is handed back only after the gate.

The Hub:
- It hands its people file to the gate before reading anything, so "asked first" holds there too.
- What it adds goes into the set before the gate, so it passes the gate too: the Function beside a site that isn't
  static, and the members' seal.
- Its GitHub Pages step (since 0.3.2 it makes addresses relative) rewrites the set before the gate rather than files
  after it. It changes addresses only, and the gate still reads the result.

A build that can't be published (a page that reads groups, with no `leave_off`) gives no public files: the gate
refuses the set, with the sentence it gives today.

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

## Beside the gate (from the brief, not designed here)

- Calendar and repository boards read through the guarded reader.
- The browser reader's body read races the abort.
- The snapshot: its "no index" sentence, the README on its files, and an invented sample.
- `new` says when placeholder words are still there; the README says how to make a names list.
- `publish` keeps the kept form of the address.
- An encoded dot at an address's end.

At READY, the brief's checklist (1–10, A–K, and the U, V and Q leads) is answered item by item.

## Before code, three calls

1. The names-list form: (b) marked `!` lines, as recommended, or (a) a second file.
2. The page check made as strict as the title rule (accents, either order, handles): yes or no.
3. An `<out>/site` that is already there: refused (recommended) or replaced whole.
