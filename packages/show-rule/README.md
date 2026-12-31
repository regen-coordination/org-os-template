# @org-os/show-rule

What a page may show, from records that are already public (STEP-C §3; line c). It leans on the floor
(`packages/toolkit-framework/src/floor-lists.mjs`) and keeps no list of its own; it never draws, reads a source or
fetches. A library's record comes in two editions of the types: `inFileNames` (`src/edition.mjs`) gives either one in the
file's own names, through the toolkit's one map (`packages/toolkit-framework/src/record-map.mjs`). `NETWORK`, the network's lexicon authority, is held once in `src/namespace.mjs`.

Tests: `npm test` here (node's runner, under the toolkit's no-network setup).

## The amount check (0.2.1)

`statesAmount(title)` says whether a title states an amount of money, by the patterns exported read only as `AMOUNTS`. A
title is read as written and without the characters that cannot be seen (`withoutUnseen`), each also in its NFKC form, and
states an amount if any reading does. Known, not changed in 0.2.1: digits of other scripts (Arabic-Indic, Devanagari and
the like) are not read as digits, since NFKC does not fold them (full-width and mathematical digits it does fold, and they
are read); currency words are a closed list.

## The one verdict on a library's record (0.3.0)

`recordProblem(record, { finder, shown, leaveOff })` (`src/record.mjs`) says why a library's entry is kept back from a
public plane, or null: a name on the people list, a handle or a word that must never show (`KEPT_NAMED`); a title stating
an amount (`KEPT_AMOUNT`); a caveat that asks to be asked first (`KEPT_ASK_FIRST`); a group that asked to be left off, or
may have (`KEPT_LEFT_OFF`, `KEPT_ASK_LEFT_OFF`); a title or summary that is not plain text (`KEPT_NOT_TEXT`). A reason
never says what it found. It reads no file: the library hands it the people list's finder (`nameFinder`). `thingOf` gives a record's addresses and
accounts as the leave-off rule reads them. Whether an entry was reviewed is a second answer, a mark (`reviewMarkOf`), never a reason to keep it back. `isNoteKind` and
`NOTE_KINDS` name the six note kinds in either edition's spelling. The leave-off rule reads a host's trailing dot as the
same host; a port still counts. All of it from the index; the names exported by path are as in 0.2.1.

## What a page may draw: standard.site (0.5.0)

`mayDraw` admits two more collections: `site.standard.document`, a post people wrote in their own tools, and
`site.standard.publication`, which a post names, read for its name and address. A page that draws them is the portals
engine's Writing board (0.4.8). Neither is a members' board's: `mayDrawForMembers` is as it was.

## What a page may draw: a group's own posts, photos, books, lists and datasets (0.5.0)

`mayDraw` admits ten more collections, each by its exact name: `app.bsky.feed.post` (a group's own posts, for a News
board); `social.grain.gallery`, `social.grain.photo` and `social.grain.gallery.item` (its photo galleries, for a Photos
board); `buzz.bookhive.book` (its shelf of books, for a Reading board); `network.cosmik.collection`,
`network.cosmik.card`, `network.cosmik.collectionLink` and `network.cosmik.collectionLinkRemoval` (its reading lists);
and `cx.vmx.matadisco` (its datasets). The last two kinds were read by the portals engine before the show rule named
them; from 0.5.0 the engine asks. A like, a repost, a follow or any near name is not admitted. None is a members'
board's: `mayDrawForMembers` is as it was.

## The amount rule over a longer text (0.5.0)

`statesAmount` reads a title, and refuses one longer than 300 UTF-16 units: nobody can tell what it states.
`statesAmountInText` reads a longer text, a post's or a description, in windows of 300 units (`TEXT_WINDOW`, read each
exactly as a title is), each starting 150 after the last (`TEXT_OVERLAP`): every stretch of 150 units lies whole inside
one window, and the longest amount the rule describes in ordinary writing is a few dozen. It keeps a text out where it
cannot tell: longer than 24,000 units (`TEXT_LONGEST`), or holding a run of more than 100 digits, separators and spaces
(a number with no end in sight). A 300-character post of emoji, longer than a title in units, is read and not refused
for its length.

## An entry of a people file that nobody can read (0.6.0)

`namesOf` and `handlesOf` read a people file for the matcher. An entry with no full name, title, alias or handle that can
be read, such as one written with `name:`, would protect nobody and say nothing, so both now throw: the message gives the
entry's place in the list and where a name goes, never what the entry holds. An entry with a handle and its name under
`name:` stops too, unless a name stands under `full_name`, `title` or `aliases`: the name written there would not be
looked for. A plain line of text in the list is read as a
name, or as a handle where it starts with `@`. A name of one word is readable and, as before, not looked for.

## Published as `@org-os/show-rule`

This folder's package file stays private and exports the source, so the Hub never sees built files. The published package
is written by `npm run build:dist` into `dist/` (ignored by git) and packed from there (`npm pack ./dist`), never from this
folder. It is the source's files as they are, with their types (`leave-off` and `private-fields` get theirs from their
JSDoc), the repository's MIT LICENSE, and a package file of its own: version 0.6.0, no dependencies, Node 22.13 or later,
the index and `namespace`, `caveat`, `edition`, `leave-off` and `private-fields` by name.

The floor's lists and the editions' record map have one home, toolkit-framework (`src/floor-lists.mjs`,
`src/record-map.mjs`); both import nothing. The published show rule carries them in `floor/`: the build copies them at the
commit it names, in their first line and at the end of the published README, and its seam (`floor.mjs`) leads there
instead of to toolkit-framework. They are generated, never edited there. The commit named is HEAD's, or `DIST_COMMIT`
when it is set: a proof that runs on a never-merge commit above the one it proves names the proved commit, the one a
reader can find, and the build refuses unless that commit holds this source and the floor's two files as they are. The build refuses if either file imports
anything, if either differs from that commit, or if any other source file leaves this folder. `test/dist.test.mjs` builds
into a temporary folder and holds the copy to its source, the floor's values to toolkit-framework's, and the types to a
strict check.
