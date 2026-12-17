# Both sides: 0.6.0's design (a draft)

A text draft for the product architect's read, 17 Dec 2026 (portals lead, w5:p6S). **No code is written from it.** It is
built on 0.4.1 (`release/portals-041-2`, 802254ee), with 0.5.0's LOOK.md taken as given.

Luiz's words of 17 Dec: connect both sides. That means the network on AT Proto, and what a group keeps off it (its
collections, its org-os instance, its repositories), with boards open to what is already active there.

Its input:
- the boards library's `BOTH-SIDES.md` (w5:p89): its side table, the four gaps (a)–(d), and section 5 as corrected from
  swarm A6;
- the elements tab's `ELEMENTS.md`, section 8: the two-sided card, and posts;
- the architect's rulings of 04:31Z, 04:43Z, 04:45Z, 04:52Z, 04:53Z and 05:14Z.

Every group, address and record named here, or in the pictures and the gallery's world, is invented.

**What 0.6.0 is not.** It reads only the group's own account and the sources its own file names. Somebody's posts are
not in it, even when they come as a feed, and the posts source with its three forms is 0.7.0's. Lists, starter packs and
mentions are not in it either (section 6).

## 1. The sources, by side and by host

A **source** is one place a board reads, named in the portal file under `source:`. It is read once, at build, by one
reader. A **side** is where that place is:
- **on** the network: an AT Proto repository, read from the owning DID's own host;
- **off** it: anywhere else.

The side goes by the **host** the reader read (ruled 04:45Z), not by the kind of source, because `repository` has a host
on each side. **Every reader names its host class, and a reader whose host class is not in this table fails the build**,
so a new reader must say its side before it can run.

| Host class | Side | Mark (05:14Z) |
|---|---|---|
| a DID's own host (PDS), read with `listRecords`/`getRecord`, the DID resolved through PLC or `did:web` | on | round |
| the network's index (a snapshot of its members' own records) | on | ring (round, hollow) |
| `api.github.com`, `raw.githubusercontent.com` | off | square |
| the address the file names (a calendar's, a feed's) | off | square |
| the instance's own folder on disk; the portal file itself | off | square, hollow |

| Source | Side, host | What is read | Through | Never read |
|---|---|---|---|---|
| `account` (today) | on, its PDS | by a word: `reading-lists`, `datasets`, `needs` | the guarded account reader | another account's records; the person collections |
| `account: events` **(new, A i)** | on, its PDS | `community.lexicon.calendar.event`: name, day, mode, the first https link | the same reader | `locations[]`, RSVPs (other people's records), Smoke Signal's own methods |
| `account: documents` **(new, A iii)** | on, its PDS | `site.standard.document`: title, description, day, its web address | the same reader | the body (Leaflet's blocks, any content); an entry marked draft or not public |
| `index`, `certified`, `library: { name }` (today) | on, the index | as today | the index reader | as today |
| `repository` GitHub (today; several, **new b**) | off, GitHub | address, licence, latest release | the guarded reader | code, issues, contributors; a private repository stops the build |
| `repository` Tangled **(new, A ii)** | on, the owner's and the repo DID's hosts | `org.tangled.repo.manifest`: name, description, website | the guarded account reader | a manifest whose visibility is not public stops the build; no licence, no release (it has none) |
| `calendar` (today) | off, its address | name, day, link | the guarded reader | as today |
| `instance` **(new, a)** | off, GitHub | an org-os instance's shape: its parts and their counts, its networks, its portal's link, what is missing | the one reading core (section 7, question 2) | members, finances, funding, `private/`, `memory/`: an allow-list of paths, never a deny-list |
| `feed` **(new, e)** | off, the site's own host | RSS `item` / Atom `entry`: title, link, day | the engine's own narrow reader (section 4) | `description`, `content`, `summary`, `author`, `enclosure`, any image |
| `list`, `shelves`, `library: { own }`, `development`, `portals`, `members`, `funding` (today) | off, the file or disk | as today | as today | as today |
| `space` (today) | never read by a build | – | – | – |

**The index and standard documents, checked at source.** The portals repository's `index/config.json` (main, da112c1)
follows only the network's, the federation's, Certified's and open-social's types: no `site.standard.document`. So the
rule that drops drafts lives in one place, the engine's documents reader. If the index ever follows the type, the same
rule goes there in the same release, with a test there.

**A feed is a site's, never an account's.** A file names its own site's RSS or Atom. An address that is an app's page for
an account's posts (for example a profile's RSS on `bsky.app`) is refused in one sentence that names 0.7.0's posts source
(section 7, question 6).

## 2. The order of every read

For every new source, one board's reading goes in this order:

1. **The file alone.** Every refusal that needs no read comes first (the shape, the address forms, a missing names list
   for a written source), as 0.4.1 does it.
2. **The leave-off list,** before any fetch:
   - a repository, feed, calendar, instance or account on the list given is **neither read nor drawn**, as a left-off
     item's picture is in 0.4.1;
   - for a feed's entries, the entry's link is judged too, after the read and before the membrane.
3. **The guarded reader:**
   - https only;
   - the host rule (no private, local or reserved address);
   - no redirect followed;
   - one deadline for the whole read, and a byte cap counted off the stream.

   A Tangled or events read resolves the DID first, through the same guard.
4. **The membrane:** one rule per source, fields picked one by one and never spread. An entry that fails it leaves no
   trace.
5. **The one gate.** Every word a new source brings is drawn on the page, and the names check and the page check read
   the page, as for any written source. New written sources:
   - `account: events` and `account: documents` (the account is already one);
   - `feed`;
   - a Tangled manifest's description;
   - `instance` (its part names are someone's words).

   A build with a names list and no page check refuses before anything is read, as in 0.4.1.

## 3. A file that names none of it

**The data: no allowance.** A file whose boards name no new source and no second source builds the same model, the same
`api/portal.json` and the same words as 0.5.0, with no allowance.

**The marks: one named difference, because the rule of 05:14Z changes every look page.** Today a board's "Read from" mark
is chosen by its `data-from`, which holds five kinds. Two of them mix the sides:
- `other` is both an account (on) and a calendar, repository, folder or co-fund (off);
- `library` is both a library read through the index (on) and the group's own library on disk (off).

So round-on and square-off cannot be drawn without telling them apart in the page. The named difference is:
- on every look page, `data-from="other"` and `data-from="library"` on a From line become the reader's name (`account`,
  `calendar`, `github`, `folder`, `funding`, `portals`, `own`, `library`), and nothing else in the HTML changes;
- `wall.css` changes exactly as its source does, and each page's link to it.

The byte proof against 0.5.0 allows exactly those, the way proof-041-2 allowed 0.4.1's sheet. If the architect wants no
allowance at all, the mark change becomes its own version (section 7, question 1).

## 4. Each new source: refusals and fallbacks

Every refusal names the file's place (`<file>: boards[i].source…`) and never a name, a title or a list's words. A source
that cannot be read stops the build, as a repository that does not answer does today. A source that answers with nothing
draws the board's waiting line or leaves the board out and says so, as today, and never makes up an item.

- **`account: events`:**
  - Kept: what is coming from the build's day (0.4.1's `now`), soonest first, capped by the source's limit (1–50, ten
    where none).
  - A cancelled event is dropped. The lexicon's status values are read at source before code.
  - An event with no https link is drawn without one.
  - The calendar and calls kinds draw it as they draw an `.ics` event today.
- **`account: documents`:**
  - A notes board draws a document by its title, day and web address, made of the publication's base and the
    document's path, https only.
  - Dropped and counted in the build line: a draft or not-public entry (which fields mark that is read at source before
    code), one with no title, and one whose address cannot be made.
  - A notes board with no word reads exactly what it reads today.
- **`repository`, several (b):**
  - a list, capped at twelve, each held to its host's form;
  - one that is private or does not answer stops the build at its own place, `…repository[j]`;
  - a bare `owner/name` stays GitHub's, so every file written today means what it meant.
- **`repository` on Tangled (A ii):**
  - Read from the owner's host, then the manifest from the repo DID's host. The live namespace (`org.tangled.*`) and the
    repo's own DID are verified at source before a line is written, as ruled.
  - A visibility that says anything but public stops the build.
  - The board draws the lines Tangled has (name, description, website). Absent lines are absent, never "none".
- **`instance` (a):**
  - `instance: owner/name`, a public GitHub repository holding an org-os instance.
  - It reads the tree once and only the files on its allow-list, picked field by field.
  - It is not an instance (no `federation.yaml` and no `data/`): refused in one sentence.
  - A part that is missing is said as missing, which is what the door shows.
  - **The limit:** GitHub answers 60 reads an hour without sign-in. The build line says how many it spent. A file whose
    sources would need more than a set number (40) is refused before reading, and an answer saying the limit was met
    stops the build with a sentence to wait.
- **`feed` (e):**
  - **Refused, in one sentence naming the file's place:**
    - an address that is not https;
    - an answer that is not RSS 2.0 or Atom;
    - a document with a `DOCTYPE` or any entity declaration. Only the five built-in entities and numeric ones are
      expanded;
    - an answer over the byte cap.
  - **Dropped:** an entry with no title, and a link not on the feed's own host or a host the file names.
  - CDATA is text. Newest first, capped by the limit.
- **Two sources on one board (c):**
  - `sources:` with exactly two entries, one from each side, only for the eight kinds that already take both.
  - Each source is read through its own rule (none is shared or loosened), and its items keep the "where it came from"
    field 0.4.1 added, never drawn.
  - **The two-sided card:** the name, then two halves that never change places (left its account, right what it keeps
    elsewhere), each with its mark, words, one line and a day.
  - A side with nothing says "None is named." with a hollow mark, so a gap is not read as a fault. On a phone the
    halves stack, and `rows` is the same as a table with a column for each side.

## 5. How it is shown to work

- **Byte proof against 0.5.0,** today's fixtures: no difference but section 3's named one, exactly.
- **The side table is total.** A test lists every reader in the engine and fails if one names no host class or a class
  not in the table.
- **Each new reader, offline,** through the gallery's invented world (its fetch answers; nothing reaches a real host):
  - a private host, a redirect and an over-cap answer refused;
  - a left-off address never fetched: a fetch that fails if called, as `v2.pictureoff` does;
  - a field the membrane does not pick, planted in the answer, found in no file of the build:
    - a feed entry's body;
    - an event's location;
    - a document's content;
    - a manifest's private field.
- **The gate over each new written source:** a listed name in a feed title, an event name, a document title and an
  instance's part name is each refused by the page check, with the line saying the board's place, never the name.
- **The feed reader's hostile cases:**
  - a `DOCTYPE`;
  - an entity declaration, including nested expansion;
  - CDATA that holds markup;
  - an entry with a body and no title;
  - a link to another host;
  - over the size cap and over the item cap.
- **The marks:**
  - a drawn check in Chrome: round, ring and square by shape, not colour;
  - the hollow mark on a side with nothing;
  - the card's halves stacking at 320 and 390 px, in every theme, light and dark.
- **The install proof:** one starter page whose file names a feed and two repositories, through the stand-in, built by
  the installed command.

## 6. What the pictures show that 0.6.0 does not give

| Piece | When |
|---|---|
| round, ring and square marks; the two-sided card; a table with a column for each side; a tool's "last said / last released" (`runs` reading two sources) | **0.6.0** |
| several repositories in rows; events on calendar and calls; documents on notes; a feed on notes and latest; an instance on facts and standing | **0.6.0** |
| posts: the account's own, a list's, a custom feed; where a post's link goes | 0.7.0 |
| lists and starter packs as a "who is here" board; mentions of the group across the network | a question for Luiz first |
| boards grouped by place; the river down the side; the map in the header | after 0.6.0 (arrangements) |
| essays by year; an index by letter; the week as days in a row | later (variants) |
| the firehose; search | not taken |

## 7. Questions before code, each with my recommendation

1. **The marks' byte difference** (section 3). Is the change to `data-from` and the sheet allowed as one named difference
   in 0.6.0? Or must 0.6.0 be byte-identical with no allowance, the marks then being their own version first? *Mine:*
   one named difference in 0.6.0, exact in the proof, as 0.4.1's sheet was. The marks and the sources that need them
   belong together.
2. **Where the instance's one reading core lives.** *Mine:* in the engine, `src/sources/instance.ts`, pure (fetch given
   to it), exported on its own path as `./site` is. The org-os door imports it from the released package, so the engine
   never depends on the website's code.
3. **How a Tangled repository is written in the file.** *Mine:* as its page's address, the one a person copies from the
   browser (`https://tangled.org/<handle>/<repo>`). A bare `owner/name` stays GitHub's.
4. **Tangled's read path.** *Mine:* the owner's and the repo DID's own hosts, as events are read. The AppView stays a
   fallback that is not built.
5. **Which kinds draw a feed.** *Mine:* `notes` and `latest`, as p89 reads it. p8A draws the rows.
6. **An app's account feed named as a feed.** *Mine:* refused in one sentence pointing to 0.7.0, judged by a short named
   list of such address patterns. A general rule can't tell a person's site from a group's.
7. **An event's place.** *Mine:* `locations[]` stays out in 0.6.0. An address there can be someone's home.
8. **The order within 0.6.0.** *Mine:* p89's:
   1. (d), the marks and the side table;
   2. (b) with (A ii);
   3. (e);
   4. (a), after p84's core has its tests;
   5. (A i) and (A iii);
   6. (c) last, since it builds on the "where it came from" field and the table.
9. **The instance limit.** *Mine:* a cap of 40 API reads per build, refused before reading, the build line saying how
   many were spent. No sign-in is ever asked for.
