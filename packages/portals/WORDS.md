# The portal page's words

Every word the portals engine draws on a page, in English: the list a translation fills in. They are in one module,
`packages/portals/src/words.ts`, one entry per language. A portal file picks its language with `lang:` at its top;
without it, a page is in English. A language the engine has no words in is refused by name, never drawn half in English.

What is not here is never translated: a group's own text (its page's title, headline and description, its boards'
headings and leads, the line it gives for being left off), the titles of notes, and the names of groups and libraries.

Nor is the text a starter, or *Begin from this*, writes into a new portal file (its first headline, headings and
leads): it is English written into the group's own file, and from then on the group's own text. A language's starters
are a later step.

**How to read this list.**

- A name with a dot is one part of a group of words: `card.library` is the word *Library* on a note's card.
- A name with brackets after it is a **sentence**: it is written whole, with its values, and a translation writes the
  whole sentence in its own order. It is shown with the values it is given on a page: `notesCount(1)` is *1 note*,
  `notesCount(12)` *12 notes*. Some sentences have a part drawn apart, a link or an element: it is shown in square
  brackets (`[who]`), and a translation puts it where its sentence needs it.
- Dates and numbers are the language's too: the months, *No date*, and how a number is written (`number`).
- Six of the words are the **show rule's**, written by `packages/show-rule` and only imported here (marked
  "the show rule's"): a translation of them is the show rule's to make, in the same words everywhere they are used.
- "Read out" is said to a screen reader and not shown.

| Name | English | Where it shows |
|---|---|---|
| `lang` | “en” | not drawn: the page's lang |
| `number` | `number(1607)` → “1,607” | every count on the page (1607 → "1,607") |
| `day` | `day("2026-12-03")` → “3 Dec 2026” | every date on the page |
| `dayNoYear` | `dayNoYear("2026-12-03")` → “3 Dec” | a day in a ledger, under its month |
| `month` | `month("2026-12")` → “December 2026”<br>`month("")` → “No date” | a ledger's month heading; with no month, the heading of lines with no date |
| `readTime` | `readTime("2026-11-28T04:22:00Z")` → “28 Nov 2026, 04:22 UTC”<br>`readTime("x")` → “date unknown” | when a reading was made, in the foot and the counts at the top; the words for a time that can't be read |
| `when` | `when("reviewed", "3 Dec 2026")` → “reviewed 3 Dec 2026” | a date with what it is of, in tiles, rows and tables: the word is from "dated" below |
| `dated.reviewed` | “reviewed” | what a date is of, before it ("reviewed 3 Dec 2026") |
| `dated.first read` | “first read” | what a date is of, before it ("reviewed 3 Dec 2026") |
| `dated.posted` | “posted” | what a date is of, before it ("reviewed 3 Dec 2026") |
| `dated.read` | “read” | what a date is of, before it ("reviewed 3 Dec 2026") |
| `headings.picture` | “What it looks like” | a board's heading, where its file gives none |
| `headings.offer` | “What it gives your group” | a board's heading, where its file gives none |
| `headings.standing` | “Standing” | a board's heading, where its file gives none |
| `headings.with` | “Its other pages” | a board's heading, where its file gives none |
| `headings.build` | “If you build” | a board's heading, where its file gives none |
| `headings.fund` | “If you fund” | a board's heading, where its file gives none |
| `headings.cards` | “Projects” | a board's heading, where its file gives none |
| `headings.list` | “More” | a board's heading, where its file gives none |
| `headings.links` | “Links” | a board's heading, where its file gives none |
| `headings.latest` | “Published lately” | a board's heading, where its file gives none |
| `headings.facts` | “At a glance” | a board's heading, where its file gives none |
| `headings.work` | “What it works on” | a board's heading, where its file gives none |
| `headings.networks` | “Networks” | a board's heading, where its file gives none |
| `headings.needs` | “What it needs” | a board's heading, where its file gives none |
| `headings.calls` | “Calls and ways in” | a board's heading, where its file gives none |
| `headings.calendar` | “Coming up” | a board's heading, where its file gives none |
| `headings.joining` | “Joining” | a board's heading, where its file gives none |
| `headings.map` | “Map” | a board's heading, where its file gives none |
| `headings.members` | “Members” | a board's heading, where its file gives none |
| `headings.knows` | “What they know” | a board's heading, where its file gives none |
| `headings.asks` | “Asked and offered” | a board's heading, where its file gives none |
| `headings.record` | “The record” | a board's heading, where its file gives none |
| `headings.collections` | “Collections” | a board's heading, where its file gives none |
| `headings.globe` | “Where they are” | a board's heading, where its file gives none |
| `headings.runs` | “What it runs on” | a board's heading, where its file gives none |
| `headings.writing` | “Writing” | a board's heading, where its file gives none |
| `headings.news` | “News” | a board's heading, where its file gives none |
| `headings.photos` | “Photos” | a board's heading, where its file gives none |
| `headings.books` | “Reading” | a board's heading, where its file gives none |
| `headings.libraries` | “Libraries in this collection” | a board's heading, where its file gives none |
| `headings.notes` | “Notes” | a board's heading, where its file gives none |
| `headings.cites` | “Cited” | a board's heading, where its file gives none |
| `headings.add` | “Put notes in this collection” | a board's heading, where its file gives none |
| `headings.pools` | “Funders and pools” | a board's heading, where its file gives none |
| `skipPortal` | “Skip to the portal” | the hidden first link, for a keyboard or a screen reader |
| `skipTable` | “Skip to the table” | the same, on a board's own page |
| `foot.howH` | “How this page is made” | the foot of the page: how it is made, what it read, what it left out |
| `foot.howP` | “A portal is what a group or a network chooses to make visible. This one is a file: boards, each read from a source, in a variant, in a theme.” | the foot of the page: how it is made, what it read, what it left out |
| `foot.readH` | “Read from” | the foot of the page: how it is made, what it read, what it left out |
| `foot.leftH` | “Left out” | the foot of the page: how it is made, what it read, what it left out |
| `own.skip` | “Skip to the page” | a page with its own look: read out: the link to the page's main part |
| `own.library` | “Library” | a page with its own look: the library's heading, where the file gives none |
| `own.card` | “Card” | a page with its own look: what an item is, on its own page |
| `own.link` | “Link” | a page with its own look: what an item is, on its own page |
| `own.showEverything` | “Show everything” | a page with its own look: on a subject's page, the way back to the whole library |
| `own.count` | `count(5, 7)` → “5 cards and 7 links” | a page with its own look: how many the library draws |
| `own.firstOf` | `firstOf(50, 63)` → “The first 50 of 63” | a page with its own look: the same, where there are more than the page draws at once |
| `own.reviewed` | `reviewed("30 Dec 2026")` → “Reviewed 30 Dec 2026.”<br>`reviewed("30 Dec 2026", "Reviewed by us")` → “Reviewed by us, 30 Dec 2026.” | a page with its own look: an item's review; the second where the file gives `words.reviewed` |
| `own.aiReviewed` | `aiReviewed("30 Dec 2026")` → “Drafted with AI. Reviewed 30 Dec 2026.” | a page with its own look: the same, of an item drafted with AI; with the file's `words.ai_reviewed`, those words and the day |
| `own.parts.sources` | “Sources” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.known_tensions` | “What goes wrong” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.toolkit_usage` | “How the word is used here” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.adjacent_meanings` | “Near meanings” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.important_distinctions` | “What it is not” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.evidence` | “Evidence” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.not_for` | “Not for” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.context` | “Context” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.scale` | “Scale” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `own.parts.failure_modes` | “What goes wrong” | a page with its own look: a part's heading on an item's page, where the file's `words` give none |
| `leaveOff.text` | “Is your group here and would rather not be? Ask to be left off this page.” | the last line of a page whose file gives `leave_off`, where it gives no words of its own for it |
| `leaveOff.link` | “Ask to be left off this page.” | the part of that line that is the link |
| `back` | `back("Riverbend")` → “← Riverbend” | the link back to the portal, at the top of a board's own page |
| `notesCount` | `notesCount(1)` → “1 note”<br>`notesCount(12)` → “12 notes” | under the heading of a board's own page |
| `linesCount` | `linesCount(1)` → “1 line”<br>`linesCount(12)` → “12 lines” | the same, where its lines are not notes |
| `wholeTable` | `wholeTable("Collections")` → “Collections, the whole table” | read out for a board's own table |
| `boardHeads.0` | “What” | the heads of a board's own table |
| `boardHeads.1` | “Whose” | the heads of a board's own table |
| `boardHeads.2` | “Subject” | the heads of a board's own table |
| `boardHeads.3` | “Kind” | the heads of a board's own table |
| `boardHeads.4` | “When” | the heads of a board's own table |
| `boardHeads.5` | “It says” | the heads of a board's own table |
| `postedAnUpdate` | “posted an update” | a line of the record, where a group posted an update |
| `variants.rows` | “Rows” | the switch between a board's drawings |
| `variants.cards` | “Cards” | the switch between a board's drawings |
| `variants.map` | “Map” | the switch between a board's drawings |
| `variants.globe` | “Globe” | the switch between a board's drawings |
| `variants.flat` | “Flat map” | the switch between a board's drawings |
| `variants.stream` | “Stream” | the switch between a board's drawings |
| `variants.ledger` | “Ledger” | the switch between a board's drawings |
| `variants.tiles` | “Tiles” | the switch between a board's drawings |
| `variants.grid` | “Grid” | the switch between a board's drawings |
| `variants.table` | “Table” | the switch between a board's drawings |
| `graph` | “Graph” | the same switch, for the ties drawn as a graph |
| `variant` | “Variant” | the switch's label |
| `drawAs` | “Draw as” | the switch's label, in the older themes |
| `inShelf` | `inShelf([the subject])` → “ in [the subject]” | in a record line: the subject a note is under; the subject is a link there |
| `readOn` | `readOn("3 Dec 2026")` → “read 3 Dec 2026” | when a group's page was read, on its card and in a record line |
| `datedOn` | `datedOn("3 Dec 2026")` → “dated 3 Dec 2026” | the date a note gives itself, in a record line |
| `openNote` | “Open the note” | the link to a note, after an arrow |
| `openNoteLabel` | `openNoteLabel("Soil one")` → “Open the note: Soil one” | the same link, read out with the note's title |
| `more` | `more(12)` → “12 more” | the fold under the first eight of a record |
| `viaLibrary` | “via its library” | a record line: how a note came |
| `viaCertified` | “via Certified” | a record line: how an update came |
| `noteBy` | `noteBy([who], [via], "claim", [when])` → “[who] [via] added a claim[when]”<br>`noteBy([who], [via], "entry", [when])` → “[who] [via] added an entry[when]” | a record line for a note: who, how it came, what it added, when; [who], [via] and [when] are parts drawn apart |
| `updateBy` | `updateBy([who], [via], [when])` → “[who] [via] posted an update[when]” | a record line for an update: who, how it came, when |
| `readItWhere` | “Read it where the group published it” | the link from an update to where the group published it, after an arrow |
| `readFrom.certified` | “read from Certified” | read out only, on a line of a record that mixes two readings |
| `readFrom.index` | “read from the network index” | read out only, on a line of a record that mixes two readings |
| `postingLately` | “Posting lately” | the side of a record: the groups that posted |
| `postingP` | “Groups post updates on their work to their own accounts. This page reads them, newest first.” | the same side, under them |
| `howLineH` | “How a line reads” | the same side: how to read a line |
| `howLineP` | “Who, via the account or library it came through, what they did, and when. Where a record was read is not who confirmed it.” | the same side, under it |
| `aboutIt` | “About it” | the button that opens a note's card |
| `aboutNote` | `aboutNote("Soil one")` → “About this note: Soil one” | the same button, read out with the note's title |
| `card.library` | “Library” | the names of the facts on a note's card |
| `card.subject` | “Subject” | the names of the facts on a note's card |
| `card.kind` | “Kind” | the names of the facts on a note's card |
| `card.how` | “How” | the names of the facts on a note's card |
| `card.review` | “Review” | the names of the facts on a note's card |
| `card.caveat` | “Caveat” | the names of the facts on a note's card |
| `madeFrom` | `madeFrom([host])` → “made from [host]” | a note's card: the site it was made from, which is a link |
| `close` | “Close” | the button that closes a note's card |
| `rowScrolls` | “Notes, in a row that scrolls” | read out for a row of tiles that scrolls |
| `viaTestAccount` | “via a test account” | under a tile read from a test account |
| `readFromLine` | `readFromLine([where], [when])` → “Read from [where][when]” | a board's head: where it was read from (from "from" below) and when |
| `kindsOfSupport.0.0` | “Li” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.0.1` | “Land and living things” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.1.0` | “Ma” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.1.1` | “Tools and equipment” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.2.0` | “In” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.2.1` | “Knowledge” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.3.0` | “Ex” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.3.1` | “Skills and know-how” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.4.0` | “So” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.4.1` | “Relationships” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.5.0` | “Fi” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.5.1` | “Money” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.6.0` | “Cu” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.6.1` | “Culture and story” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.7.0` | “Sp” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsOfSupport.7.1` | “Care and spirit” | the eight kinds of support, on an Asked and offered board: a two-letter mark and its words |
| `kindsLabel` | “The eight kinds of support” | read out for that list |
| `waiting` | “Waiting” | a board that has nothing to show yet, before its file's sentence |
| `preview.mark` | “A preview” | a preview's mark, first on its page; never on a public page |
| `preview.note` | “Not published: this page is looked at before it is, and may show what a public page leaves out.” | under the preview's mark |
| `show` | “Show” | the filter of a record that mixes notes and updates |
| `filters.all` | “All” | the filter's choices |
| `filters.updates` | “Updates” | the filter's choices |
| `filters.notes` | “Notes” | the filter's choices |
| `find.subject` | “Subject” | the table's filter by subject |
| `find.allSubjects` | “All subjects” | its first choice |
| `find.kind` | “Kind” | the table's filter by kind |
| `find.allKinds` | “All kinds” | its first choice |
| `find.label` | `find.label("Collections")` → “Collections, a table” | read out for a board's table |
| `find.heads.0` | “Note” | the heads of a board's table |
| `find.heads.1` | “Kind” | the heads of a board's table |
| `find.heads.2` | “Subject” | the heads of a board's table |
| `find.heads.3` | “Library” | the heads of a board's table |
| `find.heads.4` | “When” | the heads of a board's table |
| `find.heads.5` | “It says” | the heads of a board's table |
| `allInTable` | `allInTable(1607)` → “All 1,607, in one table” | the link from a board to its own page |
| `standing` | “Standing” | read out for a project's scale of standing |
| `steps.idea` | “idea” | the four steps of that scale |
| `steps.built` | “built” | the four steps of that scale |
| `steps.in-first-use` | “in first use” | the four steps of that scale |
| `steps.open` | “open” | the four steps of that scale |
| `today` | “Today” | a project's card of what it does today |
| `next` | “Next” | a project's card of what it does next |
| `alongside` | “Works with the same accounts · not read by this page yet” | the second row of a What it runs on board |
| `beginFrom` | “Begin from this” | the link on a group's card to begin a page from it |
| `turnTo` | “Turn to” | beside the globe: the groups it turns to |
| `mapOf` | `mapOf(1)` → “A map of 1 place”<br>`mapOf(9)` → “A map of 9 places” | read out for the map |
| `pointed` | `pointed(7, 9)` → “7 of 9 have a point on the map, to about 10 km.” | under the map |
| `noPoint` | `noPoint(2)` → “2 with no point on the map” | the fold of groups with no point |
| `groupsLinks` | `groupsLinks(1, 1)` → “1 group, 1 link”<br>`groupsLinks(5, 3)` → “5 groups, 3 links” | read out for the older drawing of ties |
| `noLinks` | “No links published between these groups yet.” | under that drawing, with no links |
| `linksBoth` | `linksBoth(2, 3)` → “2 of 3 links published by both sides (solid); the rest by one side (faint).” | under it, with links |
| `tiesScroll` | “The drawing, which scrolls sideways where it is wider than the page” | read out for the drawing of ties that scrolls |
| `tieWords` | `tieWords(2, 1, 1)` → “names 2 · named by 1 · 1 both sides” | each group of the ties: whom it names and who names it; read out, and in the ledger |
| `tiesCaption` | `tiesCaption(5, 4, 2)` → “5 ties between 4 groups; 2 said by both sides.”<br>`tiesCaption(1, 2, 0)` → “1 tie between 2 groups; none said by both sides yet.” | under the drawing of ties |
| `tieKey.publishes` | “publishes on its own account (larger: more ties)” | the key under the drawing of ties |
| `tieKey.named` | “named by a group, publishes nothing yet” | the key under the drawing of ties |
| `tieKey.notes` | “publishes notes to the index” | the key under the drawing of ties |
| `tieKey.both` | “named from both sides” | the key under the drawing of ties |
| `tieKey.one` | “named from one side, toward the one named” | the key under the drawing of ties |
| `noTies` | “no ties yet” | a group in the ledger with no ties |
| `tieRow` | `tieRow("Alder", "Birch", true)` → “Alder and Birch”<br>`tieRow("Alder", "Birch", false)` → “Alder names Birch” | a tie as a row |
| `bothSay` | “both sides say it” | under it, said by both |
| `oneSays` | “one side says it” | under it, said by one |
| `portalNav` | “The portal” | read out for the top's links |
| `members` | “Members” | the top's link to the members' sign-in |
| `menu` | “Menu” | read out for the top's menu on a phone |
| `says.notes` | “publishes notes” | read out for a group of the ties: what it publishes (not said for "publishes") |
| `says.some` | “publishes” | read out for a group of the ties: what it publishes (not said for "publishes") |
| `says.none` | “publishes nothing yet” | read out for a group of the ties: what it publishes (not said for "publishes") |
| `edge.both` | “both published” | not drawn: written by the index on a tie and read back by the page |
| `edge.one` | “one side published” | not drawn: written by the index on a tie and read back by the page |
| `fromATest` | “, from a test account” | after the name of an account the file says is a test, wherever its name is |
| `from.certified` | “Certified” | where a board was read from: in its head and in the foot |
| `from.certifiedAndLibraries` | “Certified and libraries” | where a board was read from: in its head and in the foot |
| `from.own` | “this group’s own library” | where a board was read from: in its head and in the foot |
| `from.library` | “a library’s own files” | where a board was read from: in its head and in the foot |
| `from.index` | “the network index” | where a board was read from: in its head and in the foot |
| `from.shelves` | “libraries, each read in its own place” | where a board was read from: in its head and in the foot |
| `from.pages` | “their public pages” | where a board was read from: in its head and in the foot |
| `from.file` | “this portal’s file” | where a board was read from: in its head and in the foot |
| `from.folder` | “the group’s own folder” | where a board was read from: in its head and in the foot |
| `from.calendar` | “a public calendar” | where a board was read from: in its head and in the foot |
| `from.account` | “its own account” | where a board was read from: in its head and in the foot |
| `from.repository` | “a public repository” | where a board was read from: in its head and in the foot |
| `from.funding` | “parties’ public pages” | where a board was read from: in its head and in the foot |
| `from.portals` | “other portals” | where a board was read from: in its head and in the foot |
| `from.project` | “the project record” | where a board was read from: in its head and in the foot |
| `from.writing` | “the accounts that wrote them” | where a board was read from: in its head and in the foot |
| `from.news` | “the accounts that posted them” | where a board was read from: in its head and in the foot |
| `from.photos` | “the accounts that made the galleries” | where a board was read from: in its head and in the foot |
| `from.books` | “its own account, on Bookhive” | where a board was read from: in its head and in the foot |
| `through` | `through("the network index", "28 Nov 2026, 04:22 UTC")` → “the network index, through the network’s reading, 28 Nov 2026, 04:22 UTC”<br>`through("the network index")` → “the network index, through the network’s reading” | the foot: a source read through the network's reading, and when |
| `theReading` | `theReading("28 Nov 2026, 04:22 UTC")` → “the network’s reading, 28 Nov 2026, 04:22 UTC” | the foot: the network's reading, where only the counts come from it |
| `leftOut.asked` | “Groups that asked to be left off” | the foot: what is never drawn from the sources it read |
| `leftOut.tests` | “Accounts Certified marks as tests” | the foot: what is never drawn from the sources it read |
| `leftOut.updates` | “What a group wrote in an update” | the foot: what is never drawn from the sources it read |
| `leftOut.closer` | “Where a group is, closer than about 10 km” | the foot: what is never drawn from the sources it read |
| `leftOut.notPublic` | “Notes not marked for public use” | the foot: what is never drawn from the sources it read |
| `counts.certifiedLabel` | “Certified accounts” | a count at the top |
| `counts.librariesLabel` | “Libraries” | a count at the top |
| `counts.indexLabel` | “The network index” | a count at the top |
| `counts.accountsRead` | `counts.accountsRead(1)` → “account read”<br>`counts.accountsRead(4)` → “accounts read” | under a count at the top |
| `counts.notes` | `counts.notes(1)` → “note”<br>`counts.notes(4)` → “notes” | under a count at the top |
| `counts.collections` | `counts.collections(1)` → “collection”<br>`counts.collections(8)` → “collections” | under a count at the top |
| `counts.certifiedText` | `counts.certifiedText(12, 3)` → “12 updates on their work. 3 name a country.”<br>`counts.certifiedText(1, 1)` → “1 update on their work. 1 names a country.” | beside the count of Certified accounts |
| `counts.librariesText` | `counts.librariesText(1)` → “From 1 library, each note in its own place.”<br>`counts.librariesText(3)` → “From 3 libraries, each note in its own place.” | beside the count of notes |
| `counts.indexText` | “Their profiles, links and notes.” | beside the count of the index |
| `counts.readWhen` | `counts.readWhen("28 Nov 2026, 04:22 UTC")` → “read 28 Nov 2026, 04:22 UTC” | when a count was read |
| `counts.onPage` | “on this page” | under a board's count at the top |
| `counts.read` | “read” | the same, for groups read from their pages |
| `counts.inOwnWords` | `counts.inOwnWords(true)` → “in its own words”<br>`counts.inOwnWords(false)` → “in their own words” | the same, where each one quotes itself |
| `counts.readFromPage` | `counts.readFromPage(true)` → “Read from its public page.”<br>`counts.readFromPage(false)` → “Read from each one’s public page.” | beside it |
| `counts.notesFrom` | `counts.notesFrom(1607, 1)` → “1,607 notes from 1 library, each in its own place.”<br>`counts.notesFrom(3, 2)` → “3 notes from 2 libraries, each in its own place.” | beside the count of collections |
| `notesFromLibraries` | `notesFromLibraries(1, 1)` → “1 note from 1 library”<br>`notesFromLibraries(48, 2)` → “48 notes from 2 libraries” | beside each subject of a Collections board |
| `firstReading` | `firstReading("28 Nov 2026, 04:22 UTC")` → “This is the first reading of the network (28 Nov 2026, 04:22 UTC): nothing has an order of publishing yet. Until the next reading, these are the notes by the date each gives itself.” | the lead of Published lately, the first time a network is read |
| `kindOf` | `kindOf("xyz.regencoordination.kb.claimEvidence")` → “claim”<br>`kindOf("org.example.kb.resource")` → “resource” | a note's kind, by its record's type: on its card and its row |
| `relation` | `relation("memberOf")` → “member of”<br>`relation("hasMember")` → “has member”<br>`relation("peerOf")` → “peer of” | what a link says, on a Networks board |
| `certifiedProfile` | “its Certified profile” | beside a group read from its Certified profile |
| `funding` | `funding("call", "2027-01-31", "example.org", "2026-12-01")` → “open call, closes 2027-01-31 · read · from example.org · 2026-12-01”<br>`funding("pool", –, "example.org", "2026-12-01")` → “pool · read · from example.org · 2026-12-01” | under a funder, a pool or a call |
| `howRead.site.0` | “read on its public site” | how a collection's note was read: on its card, and in a record line |
| `howRead.site.1` | “via its public site” | how a collection's note was read: on its card, and in a record line |
| `howRead.files.0` | “read from its own files” | how a collection's note was read: on its card, and in a record line |
| `howRead.files.1` | “via its own files” | how a collection's note was read: on its card, and in a record line |
| `howRead.account.0` | “read from its own account” | how a collection's note was read: on its card, and in a record line |
| `howRead.account.1` | “via its own account” | how a collection's note was read: on its card, and in a record line |
| `howRead.test.0` | “read from a test account” | how a collection's note was read: on its card, and in a record line |
| `howRead.test.1` | “via a test account” | how a collection's note was read: on its card, and in a record line |
| `howIndex` | “read from the network index” | the same, for a note read from the network index |
| `repository.address` | “Repository” | a project's repository board |
| `repository.licence` | “Licence” | a project's repository board |
| `repository.none` | “no licence file” | a project's repository board |
| `repository.release` | “Latest release” | a project's repository board |
| `unreviewed` | “unreviewed” | the mark of a note nobody has reviewed (the show rule's word) |
| `unclear` | “its record says reviewed and drafted with AI” | the mark of a note reviewed and drafted with AI (the show rule's sentence) |
| `reviewedSaid` | “its record says reviewed” | a card's review, where only the record says so |
| `caveatMark` | “caveat not yet written” | the mark in a table's row, of a note shared with a caveat nobody has written (the show rule's) |
| `caveatWritten` | “with a caveat” | the mark of a note with its own caveat (the show rule's) |
| `caveatUnwritten` | “Shared with a caveat its keepers have not yet written.” | a note's card, the standard sentence (the show rule's) |
| `unwrittenOn` | `unwrittenOn(1, 1)` → “The one note here is shared with a caveat its keepers have not yet written.”<br>`unwrittenOn(1, 4)` → “1 of 4 notes here is shared with a caveat its keepers have not yet written.”<br>`unwrittenOn(2, 4)` → “2 of 4 notes here are shared with a caveat their keepers have not yet written.” | once on a board: how many of its notes have a caveat nobody wrote (the show rule's) |
| `noAccount` | “no account yet” | a member with no account yet |
| `publishingNoWords` | “publishing · nothing in its own words yet” | a member that publishes, but nothing of itself |
| `accountNothing` | “account · nothing published yet” | a member with an account and nothing on it |
| `notesN` | `notesN(1)` → “1 note”<br>`notesN(5)` → “5 notes” | a subject of a What they know board |
| `inCollection` | `inCollection(1)` → “1 note in this collection”<br>`inCollection(5)` → “5 notes in this collection” | a library of a collection |
| `memberOf` | “member of” | a network a group is a member of, where the index says both sides state it |
| `memberOfOwnWord` | “says it is a member (the network does not say so)” | a network a group says it is a member of, where the index says only the group states it |
| `theIndex` | “the index” | not drawn: the name the index goes by |
| `toMetadata` | “The link leads to this dataset's metadata.” | a dataset's card on a Datasets board: where its link goes, since a dataset's record gives no page for people |
| `newestOfRead` | `newestOfRead(1000)` → “The newest of the first 1,000 datasets read from the account: it holds more than were read.” | once on a Datasets board, where the account holds more datasets than a page reads: never all, never a total |
| `notVerified` | “not verified” | beside a post on a Writing board whose publication, or loose site, does not tie back to it: its site's well-known file, or its own page's link, does not name it |
| `postsNewestOfRead` | `postsNewestOfRead(1000)` → “The newest of the first 1,000 posts read from an account: it holds more than were read.” | once on a Writing board, where an account holds more posts than a page reads: never all, never a total |
| `seeThePost` | “Not all of this post is drawn here: see the post.” | on a post's card on a News board, once, where something of it is not drawn: a video, a picture with no alt or not kept, an embed of another kind |
| `seeTheGallery` | “Not all of this gallery is drawn here: see the gallery.” | on a gallery's card on a Photos board, once, where something of it is not drawn: more photos than the board draws, a photo left out or not kept |
| `galleryItemsOfRead` | `galleryItemsOfRead(1000)` → “The photos found among the first 1,000 gallery items read from an account: it holds more than were read.” | once on a Photos board, where an account holds more gallery items than a page reads: never all, never a total |
| `bookStatus.finished` | “Read” | on a book's card on a Books board: its status, one word |
| `bookStatus.reading` | “Reading” | on a book's card on a Books board: its status, one word |
| `bookStatus.wantToRead` | “To read” | on a book's card on a Books board: its status, one word (an abandoned book is never drawn) |
| `booksNewestOfRead` | `booksNewestOfRead(1000)` → “The newest of the first 1,000 books read from its account: it holds more than were read.” | once on a Books board, where the account holds more books than a page reads: never all, never a total |
| `timeRanOutMidList` | “The board's time to read ran out in the middle of a list: it draws what was read before then.” | once on a Photos or Books board whose minute ended in the middle of listing an account (0.4.9, N6): said in place of the line that the account holds more, which it never says then |
| `previewNoProfile` | “no profile on the account yet: this preview takes the group's name from the portal file, and a public page cannot be built until the account has one” | not drawn: said to whoever builds a preview of an account that has no organisation's profile (the command's output, the Hub's build message, a website's note beside its preview) |
| `namedOrdinary` | “This page is named from its account's ordinary profile, by the display name the account's holder set: it is not an organisation's own record.” | drawn once on a page whose own account is named by its ordinary profile's display name (0.4.3), after the boards; said once by the build |
| `noAccountName` | “it has no organisation's profile, and its ordinary profile has no display name: set a display name on the account, or publish an organisation's profile record (org-os publishes one); --preview builds the page without it” | not drawn: the refusal of a public build of such an account, after `account <did>:` |
| `listing` | `listing(true, false)` → “not listed in discovery (showInDiscover: false): the page is named from its account's ordinary profile, which is listed only where the file says listed: true, and it does not”; `listing(false, true)` → “listed in discovery (showInDiscover: true): the file does not say listed: false” | not drawn: said by `portals publish --dry-run` and `portals record` after the record, and in the Hub's GitHub Pages manifest |
| `ordinaryNeedsNames` | “publish --dry-run of a page named from its account's ordinary profile needs --names <file>, as its public build does: the display name is checked against it” | not drawn: the dry run's refusal without `--names` for such a page |
| `ordinaryNameHeld` | “the display name on its ordinary profile is not used: it holds a name on the names list, or states an amount. Change the display name, or publish an organisation's profile record (org-os publishes one); --preview builds the page without it” | not drawn: the refusal where the display name fails the names list or the amount rule; the name is never said |
| `addressOnly` | `addressOnly('https://riverbend.example/')` → “this portal gives an address only: the page is the group's to host at https://riverbend.example/, and nothing is sent anywhere” | not drawn: said by `portals publish --dry-run` of a file whose publish is an address alone, and by the Hub's GitHub Pages step when it refuses one |
| `addressOnlyNotPublished` | `addressOnlyNotPublished('https://riverbend.example/')` → “this portal gives an address only, so a publish has nowhere to send it: the page is the group's to host at https://riverbend.example/, and nothing is sent anywhere” | not drawn: said by `portals publish` when it refuses such a file |
| `wellKnownElsewhere` | `wellKnownElsewhere('https://riverbend.example/.well-known/site.standard.publication/commons', 'at://…/site.standard.publication/…')` → “this page is not at its domain's root, so the file that ties it to its record is not in this folder: it must be served at https://riverbend.example/.well-known/site.standard.publication/commons, outside this folder, by whoever holds the domain's root, as plain text holding at://…/site.standard.publication/…” (with no record yet: “…holding the record's at:// address, once a publish has written it”) | not drawn: said by `portals build`, `portals publish --dry-run` and `portals record` of a page whose address has a path, and in the Hub's GitHub Pages manifest |
| `recordPlan` | `recordPlan('create')` → “it would create the record: a new one on the account, its address then kept in the portal's file as publication:”; `recordPlan('update', 'at://…/site.standard.publication/…')` → “it would update the record at at://…: what it holds differs from this”; `recordPlan('again', …)` → “the account holds no record at the kept address: --apply writes it again; take publication: out of the file if the group deleted it”; `recordPlan('unchanged', …)` → “unchanged: the record at at://… already holds this, and nothing would be written” | not drawn: said by `portals record`, with or without `--apply` (0.4.6) |
| `recordDone` | `recordDone('create', 'at://…', 'portals/riverbend.yaml')` → “created the record at at://…; its address is kept in portals/riverbend.yaml as publication:”; `'update'` → “updated the record at at://…”; `'again'` → “wrote the record again at at://…” | not drawn: said by `portals record --apply` after a write that was read back |
| `recordProof` | `recordProof('https://riverbend.example/.well-known/site.standard.publication', 'at://…')` → “readers tie the page to its record at https://riverbend.example/.well-known/site.standard.publication, which must answer at://… as plain text: the next public build writes that file into its folder, since the page is its domain's root” | not drawn: said by `portals record --apply` after a write, for a page at its domain's root (below a path, `wellKnownElsewhere` is said) |
| `notSignedIn` | `notSignedIn('ATPROTO_APP_PASSWORD')` → “not signed in: ATPROTO_APP_PASSWORD holds no app password. Make an app password for the account on its server, give it in ATPROTO_APP_PASSWORD to this command, and run it again; nothing was contacted” | not drawn: `portals record --apply` with no app password in the environment |
| `recordElsewhere` | `recordElsewhere('at://…', 'https://blog.riverbend.example', 'https://riverbend.example')` → “the record at at://… is for https://blog.riverbend.example: an update would move it to https://riverbend.example. If the portal moved there, run it with --moved; if that record is another publication of the group's, such as its blog, take publication: out of the file: one publication per site, and a portal's record is its own” | not drawn: `portals record` where the record at the kept address names another address; with `--apply` and no `--moved` it refuses, nothing written (0.4.6) |
| `recordMovedFrom` | `recordMovedFrom('https://blog.riverbend.example', 'https://riverbend.example')` → “the record's address was moved from https://blog.riverbend.example to https://riverbend.example” | not drawn: `portals record --apply --moved` after the write |
