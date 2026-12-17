# Adding a board

What a new kind of board, or a new thing an existing board reads, must declare before it is drawn on anybody's page. Read off
how the last two were added: a group's reading lists on a `links` board and its datasets on a `cards` board (line e, 16 Dec
2026, commits `f4737a34` to `347363b2`), and `reads: needs` (0.3.1, item C). Each step is its own commit, its test first and
seen to fail. A test names every file below; if one moves, this page moves with it.

## 1. A reader, pure, in a file of its own

`src/sources/<name>.ts`. It is handed the records (or the way to list them) and reaches nothing itself; it returns what it
read, not what a page may draw. Its head says where its record types were read at source (repository and commit), what it
reads, field by field, and what it leaves. Only records in the group's own account; never a person's words, name or picture
from another address. A bound on how much it reads, and it says when it stopped. *Reading lists: `src/sources/readingLists.ts`;
datasets: `src/sources/datasets.ts`.*

## 2. The file's word for it

`src/shape.ts`. A new kind joins `BOARD_KINDS` and `VARIANTS_OF` (`src/model.ts`; its first variant is the one a file gets
when it names none, and `LOOK_VARIANTS` if the six looks draw it otherwise) and `SOURCES_OF` (which sources it may read: any
other is refused in the file's own place). A new thing to read on an account is a **word** in `ACCOUNT_READS`, never a record
type's name: no portal file holds a working type name (0.3.1, C). Say whether it may have a page of its own (`PAGED`) and
whether a members' board may be it (`MEMBER_KINDS`).

## 3. Its words

`src/words.ts`: its heading in `headings` (what a board is called where its file gives none), and every sentence it draws,
in every language the engine has. A group's own words are drawn as written; the engine's never appear in English on a page
in another language.

## 4. Admitting it

`src/membrane.ts`: a reason in `Why` (`src/model.ts`) and its rule in `RULES_IN`, which returns only the fields a page may
draw. `admit` is the only maker of what a board draws. If what it reads is words somebody wrote, its source joins
`WRITTEN_SOURCES` (`src/wallCore.ts`): a page that draws it is built only with a names list, and every title, word and link
it draws goes through the one name rule (`noteMayShow`) before the board's limit is counted. No amount, unless the group's
own; no person. The reason ships with the show rule's wording where the show rule has one: never rewritten.

## 5. Wiring and drawing

`src/wallCore.ts` reads it through its source and asks for the name check before anything is read; what the check leaves
out is counted in the build's words, never named. `src/page/WallPage.tsx` draws each variant (and decides `TEXT_FIRST`:
whether a row leads with its text). These two are the portals lead's: bring a change in them through the architect first.
Anything a board fetches or copies for an item (a picture, a preview, a page it opens) happens after leave-off and the
membrane have dropped what they drop: an item a group asked to be left off, or one the membrane leaves out, is never read,
and its picture is never opened. The gallery's build test (`tests/v2/gallery.build.test.ts`) gives the invented world a
leave-off list with one such item, whose picture is not there, so a board that read it first fails it.
Nothing a page did not draw before may change by a byte: the byte proofs stay as they are, or the commit names the
difference and its Fixed line says why.

## 6. Its tests

A test for the reader, one for the file's word (and each refusal), one for what admitting lets through and nothing else,
one for the drawing in each variant, and its source added to what the write test reads (`tests/v2/v2.write.test.ts`) and to
the names test (`tests/v2/v2.namesneeded.test.ts`) when it is written. Requests never leave the machine
(`tests/v2/no-network.setup.ts`).

## 7. The boards library

The new kind joins `gallery/boards.yaml`: its family, one sentence of what it is for, what it reads (every source
`SOURCES_OF` gives it, and no other), what it never shows (the engine's own sentence where `words.ts` has one), its mark
(**ready**, **thin** with one line of what is wrong, or **stub**), and the one entry of portal-file lines the gallery draws. The
invented world (`gallery/world/`) gains what it needs to draw it: invented names, hosts under `.example`, no amount, no real
group. Then `npm run gallery:doc` writes `docs/BOARDS.md`. Until all of this is done, `tests/v2/gallery.library.test.ts` and
`tests/v2/gallery.build.test.ts` fail: a kind the model has and the library does not say is never drawn on a page by surprise.

## 8. A starter, if one should carry it

`starters/<starter>.yaml`, its board in the place a reader meets it, with a lead in plain words; the starter's own
`# waits for the engine` line goes when the board comes. The README says what the board reads, and the CHANGELOG has its line.
