# Changelog

All notable changes to **org-os** (the framework) are documented here. The project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org) within a given line — but note the **2026-06-17 `0.x` pre-beta re-baseline** (see `[0.5.0]`), a one-time deliberate, non-SemVer renumbering of `3.5 → 0.5`.

For the policy that governs what counts as a version bump, see [`docs/VERSIONING.md`](docs/VERSIONING.md).

## [Unreleased]

### The portals engine 0.4.9

A Photos board: galleries a group made on Grain, `social.grain.gallery` with its photos (`social.grain.photo`) and items
(`social.grain.gallery.item`), each named in its file. It asks for the show rule at ^0.5.0, which decides that a page may
draw the three; the engine asks it for each before reading it and admits nothing past it.

Every page's stylesheet gains one rule in 0.4.9, `.wall-photo { aspect-ratio: auto; object-fit: contain; }`, used only
where a Photos board is drawn; nothing else of a page that draws no Photos or Books board changes but the generator line.

- **`kind: photos`** reads `source: { photos: { galleries, perGallery } }`: from 1 to 6 galleries, each by its at://
  address with its account's DID; `perGallery` from 1 to 24, twelve by default. Drawn as cards in the file's order,
  headed *Photos* where the file gives no heading. No starter has one.
- **Read:** each gallery's record on its own account; the account's gallery items, once a build, at most 1,000; those of
  the gallery that point to a photo on the same account, by position and then by when they were made; each photo's
  record, until the gallery draws `perGallery`. One deadline over the board's reads, each read stopped at it.
- **A card shows** the title, which leads to the gallery on grain.social; the description as plain text; the day; the
  photos in order, each with its alt text (the gallery's title where it has none) and its width and height; and a line
  to see the gallery where something of it is not drawn. Never a gallery's `location` or `address`; exif and story
  records are never read.
- **Pictures** are read by `com.atproto.sync.getBlob` from the account's own server only, never Grain's own addresses,
  and carried into the build as the page's own files: png, jpeg, webp, gif or avif, never svg, at most what the record
  says and never past 1 MB. The page's photos stop at 24 MB, all photos boards together; the rest are left out and
  counted.
- **Left out, counted by why, never named:** a self-labelled gallery, a mention, no title, a date to come or none, a name
  on the names list or an amount in the whole title or description (the gallery); a name or an amount in the whole alt
  text, a self-label, a photo not as its type says, one on another account (the photo). Cuts for display come after the
  check. A build without a names list is refused, as for every board of words somebody wrote.
- **Each text as drawn and as written.** The names check and the amount rule read a gallery's title and description and
  each photo's alt both as drawn (whitespace made one space, turning marks taken out) and as the record writes them. The
  amount rule reads the title as a title, and the description and each alt in overlapping windows (`statesAmountInText`),
  so a long description is no longer left out for its length alone.
- **Not for people who are not signed in.** The profile of each account a gallery is on is read first: where it asks not
  to be shown to people who are not signed in (`!no-unauthenticated`), or cannot be read, none of that account's
  galleries is drawn, said by each gallery's place. Only an account with no profile at all (the read answers 400, and
  the account's own list of collections holds none) is read as any other.
- **Pictures without their metadata** on the photos' own path, up to 1 MB: cleaned by the same remover as every picture
  a build copies, and named by the cleaned bytes.
- **One module for each guard.** The drawn-text function, the board's minute (one deadline and its hard stop), the
  profile check and the self-label check are now one module each, used by the Writing, News, Photos and Books boards
  alike, so a cure lands once; the picture cleaner already was. No board keeps a copy of any of them. Writing and News
  behave as before, but for a profile read the minute ran out on (below).
- **Members' portals** read it as a public board; `layer: member` is refused on it. The README says that pictures may
  show people, and that a public page shows a gallery only because the group's file named it.
- **A gallery is held to News's mention rule, the same module.** A gallery with more than 100 facets is left out, and so
  is one whose facets link to another account's profile or post on bsky.app, or to an `at://` address of another
  account: each counted, never named. Links to the gallery's own account, by its DID or a handle that names it back, stay.
- **A gallery not reached in time is said once by its place, never counted** as a gallery left out.
- **The profile check fails closed, on all four boards.** A profile answer whose value is not an object, or whose `uri` is
  not that account's own profile record (rkey `self`), is "could not be read", and nothing of the account is drawn.
- **Known:** an address written as bare text, with no link facet, is not read as naming another account, on Photos as on
  News; only the names check and the amount rule read those words.
- **Known:** a gallery the file names is shown whoever made it: the group answers for what its file names.
- **Known:** a place written in a gallery's title or description, or in a photo's alt text, is drawn as written; only
  the names check and the amount rule read those words.

A Books board: a group's own books on Bookhive, `buzz.bookhive.book`, read from the portal's own account only. The show
rule at ^0.5.0 admits the type; the engine asks it before reading.

- **`kind: books`** reads `source: { books: { limit, status } }`: `limit` from 1 to 50, twenty by default; `status`, where
  given, a list of `finished`, `reading` and `wantToRead`. The source names no account: it is the one the file's `about:`
  names, which must be a DID. Drawn as cards, headed *Reading* where the file gives no heading. No starter has one.
- **Read:** the account's profile first (the same check as every board); then its books, up to 1,000 records, the
  newest by `createdAt` first, up to `limit`. Records are read leniently: fields the type does not declare are passed
  over. One minute over the board's reads, the covers' too, each read stopped at it.
- **A card shows** the title, the authors (the record's tab-separated string as "A, B and C"), the status as one word
  (*Read*, *Reading*, *To read*), the cover, and a link to the book on bookhive.buzz only where its id is a short safe
  one. Never `stars`, `review`, `owned`, `startedAt`, `finishedAt`, `bookProgress` or `identifiers`.
- **The cover** is read by `com.atproto.sync.getBlob` from the account's own server, never a CDN: a png or jpeg, at most
  what its record says and never past 1 MB, kept only where it is the kind its record says, cleaned of its metadata as
  every picture a build copies, and carried as the page's own file. It shares the page's 24 MB with the photos boards.
  One that cannot be read, is larger or cannot be cleaned is not drawn, and counted; the book is kept.
- **Left out, counted by why, never named:** a book marked abandoned (always), one whose status the file does not list,
  one with no title, authors or Bookhive id, one with a self-label, and one whose whole title or authors hold a name on
  the names list or state an amount, read as drawn and as written, before the title is cut at 120 characters. A build
  without a names list is refused.
- **Members' portals** read it as a public board; `layer: member` is refused on it.
- **Known:** a book's cover is whatever picture the group's own account put on the book, cleaned of its metadata.

Across the boards, and the record command:

- **A profile read the board's minute ran out on is said as late,** in one wording on every board ("the board's time to
  read ran out"), and nothing of that account is drawn. Writing and News said it as a profile that "could not be read";
  now they say it as late, once, by the account's place; it is not counted as a post left out, since none was read.
- **One mentions guard for News and Photos.** The rule that leaves out a post with too many facets, or one that mentions
  or links to another account, is one module both boards use; News behaves as before.
- **A profile whose labels are not as their type says is one that could not be read,** and nothing of that account is
  drawn, on every board: read as strictly as a record's own labels are.
- **A board whose minute ends in the middle of a list says its time ran out,** never that the account holds more than
  was read (Photos, Books); Writing and News never say it then either.
- **A book dated in the future is undated:** it goes after the dated books, as one with no date does, so a date to come
  cannot put a book first. In a build, the future is what comes after the build's own day.
- **`portals record` leaves no temp file** beside the portal's file when writing it fails.
- **`portals record`: a first write that fails after sign-in** now also says, if the record is there, to add
  `publication:` with the address tried to the portal's file.
- **`portals record`: signing in as another account than the file's** is refused in one sentence: nothing was written,
  and nothing else is said about a record being made.

### The portals engine 0.4.8

A News board: a group's own short posts, `app.bsky.feed.post`, read from the accounts its file names. It asks for the
show rule at ^0.5.0, released before it, which decides that a page may draw such a post; the engine admits nothing past
it.

Portals 0.4.7 and show rule 0.4.0 (below) were built and not released: review found that the 0.4.7 Writing board
drew an account that asks not to be shown to people who are not signed in. 0.4.8 carries the Writing board with that
cured, and show rule 0.5.0 carries 0.4.0's two collections.

- **A picture is written to a built page only with its metadata removed.** EXIF (with its GPS tags and thumbnail),
  XMP, comments and text chunks are taken out of every picture a build copies (News, datasets), by a remover that knows
  JPEG, PNG, WebP and GIF, copying only what it understands (a JPEG ends at its first picture's end, inside a scan
  only its coded data; nothing after a PNG's end; a WebP's image chunks only; a GIF's loop alone); an AVIF, or a picture
  that is not what it says, is not kept, and is counted. The group's own pictures (a written item's `image`) are
  cleaned too; one that cannot be cleaned is not carried, and the build line names its file. A News picture's read sits
  inside the board's minute.
- **Only a profile that is not there is "no profile".** A profile read that fails otherwise (another error, or an
  account that cannot be described) is "could not be read", and nothing of the account is drawn. A link whose address
  cannot be decoded leaves its post out, counted, and never stops a build.
- **The amount rule reads a post's alts, its outside link's title and its tags too,** as the names check does.
- **ICC colour profiles are not copied** (they carry a creation date and a device); a picture is read as sRGB.
- **Known:** the mention rule reads `bsky.app` and `at://` links only; a link to an account on another client is drawn.
- **The cleaner is one module, `@org-os/portals/pictureClean`,** exported so the Hub cleans with it too.
- **Known:** an SVG the group keeps (a house mark or wordmark) is carried as the group wrote it: its own metadata and
  anything inside it are the group's to check.
- **A link to another account is left out as a mention is,** and a post with more than 100 links, mentions and tags
  is left out rather than drawn with its tail unread.
- **Every board's checks read the words as a browser shows them, and as written.** The names list and the amount
  rule read each text with every run of spaces, tabs and line breaks made one space, beside the text as written, on
  every board (`src/shown.ts`); what a page writes does not change.
- **The checks read a post as it is drawn and as it is written.** On the News and Writing boards the names list and the
  amount rule read each text both after drawing (whitespace made one space, turning marks taken out) and as the record
  writes it; an amount spread over line breaks is caught.
- **An account that asks not to be shown to people who are not signed in gives nothing.** The News and Writing boards
  read an account's profile first; one carrying `!no-unauthenticated`, or one that cannot be read, has none of its
  posts drawn, said by its place. 0.4.7 read no profile.
- **A post's text and a writing post's description are read by the amount rule for a longer text** (the show rule's
  `statesAmountInText`, in overlapping windows). Before, a text longer than a title in UTF-16 units (300) was left out
  as an amount for its length: 0.4.7 leaves out a description of more than 300 units so; 0.4.8 reads it.

- **`kind: news`** reads `source: { news: { accounts, limit } }`: from 1 to 5 accounts, by their DID or handle; `limit`
  from 1 to 30, ten by default. Drawn as cards, newest first by record key, headed *News* where the file gives no
  heading. No starter has one. A handle is read only where it is tied to its DID both ways; otherwise the build says to
  write the DID.
- **Read:** each account's posts, a page at a time, until it gives as many as the board draws, at most 1,000 records an
  account. Reposts are never read. The board asks the show rule before reading; its reads together have one minute, the
  rest left out and counted.
- **A card shows** the text as plain text, a link in it (https only) with its address; the day, which leads to the post
  on bsky.app; its pictures, each only with its alt, read from the account's own server and carried into the build as
  the page's own files (at most 512 KB, as a dataset's preview); an outside link by its title and host; and a line to
  see the post where anything of it is not drawn (a video, a picture without alt or not kept). Never a count of likes
  or reposts.
- **Left out before the limit, counted by why, never named:** a reply, a quote, a mention, a self-label, a date to come
  or none, a post with nothing to draw, a name on the names list (text, alt texts, an outside link's title, tags,
  addresses) and an amount in the text. A picture with no alt is left out of its card and counted; the post stays. A
  build without a names list is refused, as for every board of words somebody wrote.
- **Members' portals** read it as a public board; `layer: member` is refused on it.

### The Hub (admin), with 0.4.8

- **The Hub's own pictures are cleaned by the same module.** A png, webp or jpg in `house/` (the mark, a wordmark, a
  texture) and the older publish's share picture (`og_image`) are written into a built page cleaned of their metadata;
  one the cleaner cannot take apart is not carried (a share picture then leaves the page with no `og:image`), and the
  build's lines, and publish's, name its file. An SVG is carried as it is.

### The show rule 0.5.0

The show rule's package (`@org-os/show-rule`), to be released on its own before the portals engine that asks for it.

- **A page may draw a group's own posts, photo galleries, books, reading lists and datasets.** `mayDraw` admits
  `app.bsky.feed.post`, `social.grain.gallery`, `social.grain.photo`, `social.grain.gallery.item`,
  `buzz.bookhive.book`, the four `network.cosmik` reading list collections and `cx.vmx.matadisco`, by exact name. A
  members' board draws none of them.
- **The portals engine asks before it reads reading lists and datasets.** A collection the show rule does not list is
  not read and gives nothing. Each of these readings, and standard.site's two, is drawn by its own board only: an
  account board may not name one as its collection, and the account and index paths draw none of them.
- **The amount rule over a longer text.** `statesAmountInText` reads a post's text or a description in windows of 300
  units, each 150 after the last, so no amount lies across a boundary unseen; past 24,000 units, or with a run of more
  than 100 digits, separators and spaces, it keeps the text out. A title is read as before (`statesAmount`, refused past
  300 units).

### The portals engine 0.4.7 (built, not released)

A Writing board: posts people wrote in their own tools, standard.site's documents, read from the accounts that hold
them. It asks for the show rule at ^0.4.0, released before it, which decides that a page may draw such a document; the
engine admits nothing past it.

- **`kind: writing`** reads `source: { writing: { publications, accounts, limit } }`: publications by their at://
  address, accounts by their DID or handle, from 1 to 20 in all; `limit` from 1 to 50, twelve by default. Posts are drawn
  newest first, each once, as rows or as cards, headed *Writing* where the file gives no heading. No starter has one.
- **A named publication is read on its own account only** (a departure from what standard.site describes, said in the
  README): the documents there whose `site` is its address. A named account: every document on it.
- **A post shows** its title, its description (cut), its day, up to three tags, its link, its publication's name (or a
  loose post's site's host), and its writer by a handle verified both ways: never a display name, its contributors, its
  cover or its text. The account reader now reads a DID document's `alsoKnownAs` for it.
- **Verified, or marked "not verified":** a publication by its well-known file, once a build; a loose post by a
  publication of its account at that site, else by its own page's `link rel="site.standard.document"`, at most as many
  pages as the board draws. A post naming a publication on another account is checked by its own page too. A page
  vouches only by a link tag of its own in its head (never text in another tag's attribute), outside scripts, styles and comments, read at the post's own address (no
  query, no fragment). Titles are cut at 120 characters, a publication's name at 60, after the name check and the amount rule have read them whole. No other board draws either type:
  an account board may not name them. The board asks the show rule for each type it reads; a post from a publication
  on another account that asks not to be listed (`showInDiscover: false`) is not drawn; its reads together have one
  minute, a hard stop, the rest left out and counted.
- **Left out before the limit, counted by why, never named:** a self-label, a date to come or none, no title, no
  address, a name on the names list (title, description, tags, publication name or host, handle, address), and an
  amount in the title or description. A build without a names list is refused, as for every board of words somebody
  wrote. A named account or publication that cannot be read is said by its place, and the rest is drawn.
- **Members' portals** read it as a public board; `layer: member` is refused on it.

### The show rule 0.4.0 (built, not released)

The show rule's package (`@org-os/show-rule`), to be released on its own before the portals engine that asks for it.

- **A page may draw a post people wrote in their own tools.** `mayDraw` admits `site.standard.document`, and
  `site.standard.publication`, which a post names, read for its name and address. The portals engine's Writing board
  (0.4.7) is the page that draws them. A members' board draws neither: `mayDrawForMembers` is unchanged.

### The portals engine 0.4.6

The engine writes the portal's record. A public page has always made its `site.standard.publication` record; nothing
sent it.

- **`portals record <name>`** shows the record, the account, the server its DID document names, and whether it would
  create or update; **`--apply`** signs in with an app password read from `ATPROTO_APP_PASSWORD` only (never from the
  file, never printed) and writes it. `portals publish` is unchanged.
- **The first write** creates the record at a TID key and keeps its address in the portal's file as `publication:`, added
  at its end; later writes update the record at that key only when what the engine makes of it differs (it is read
  first, and swapped), and say `unchanged` otherwise. An update replaces only `url`, `name`, `description` and
  `preferences.showInDiscover`: every other field a record holds (an icon, a theme, labels, other preferences) is kept
  and named. Every write is read back and compared, and the session is closed after it. One publication per site: an
  update whose record names another address than the file's (the group's blog, a copied file) is refused unless
  `--moved`. A handle in `about:` counts only where its DID names it back. The file takes the address by a rename,
  and only if it has not changed since it was read; a first write that fails after sign-in names the address tried.
- **Refused before anything is sent:** a members' portal, a page built as a preview only, a file with no `publish.url` or
  no account in `about:`, a record the names list refuses, and a kept address on another account. With no app password,
  it says it is not signed in and contacts nothing.
- After a write it says where the file that ties the page to its record must answer; at a domain's root the next
  public build writes it. There is no delete: the README says how a group deletes its record itself.

### The portals engine 0.4.5

For a page that sits inside another site, such as a person's page in a folder of their own site. Nothing changes for a
file that uses none of it, but the generator line and the stylesheets' bytes.

- **`workings: false`** at the top of a portal file leaves off each board's switch between drawings, the line saying
  where it reads from, and the foot on how the page is made. Each board draws its one drawing, with everything it holds.
  The Hub's save holds the key as the file's.
- **`portals build … --under-path`** builds for a path under a host: no `_headers` and no `robots.txt`, which a server
  reads only at a domain's root, and the page as `index.html` alone, with no copy as `portal.html` (a board's own page
  leads back to `index.html`). A file whose publication is kept at a domain's root is refused with it.
- **The stylesheets a build ships carry no comments.** The engine's sheets keep their design notes, which quoted people
  by name, cited decision ids and named pilots, and every page shipped them. Every writer now takes them out, and the
  published package's own `assets/` sheets carry none either.
- **A list item's `href` may be `mailto:` one address**, with nothing after it. Any other scheme is still refused, and a
  page that was read keeps an `https://` address.
- **A public page's generator line names the version**: `portals 0.4.5`. The version is written once, in
  `packages/portals/src/version.ts`, and the published package file takes it from there.

### The library's pages and starters, after 0.3.0

Fixed, in the repository; the library's published 0.3.0 file is not affected (the starters and `docs/KMS.md` are not in it):

- **The two starters' quickstarts run as `docs/KMS.md` writes them.** Both now begin with `npm ci` in the repository,
  without which the clone does not start, and `starters/private.yaml` lists `org-os-federation-map`, without which
  `render pages --preview` is refused. The test now follows each quickstart line for line, from a fresh copy of the
  repository and with the library's own command; before, it ran the repository's command and passed where a reader's failed.
- **`starters/public-side.yaml` lists `org-os-federation-map` too.** Without it `render pages --preview`, `render map html`
  and a public plane's `publish.pages` were refused. A test holds every starter to the one list of what a library vendors.
- **`docs/SETUP-PATHS.md`'s example of a config with a `kms:` block clones.** It listed two packages and the clone refused
  it; it lists the four a library needs, and a test clones the page's own example.
- **`docs/KMS.md`'s steps for an existing instance work.** They said to vendor two packages, and `init` could not load; they
  name the four, and a test follows them.
- `docs/KMS.md` says what `--help` does (it said there was none), and where the library's version is written; no page of the
  documentation gives a number of tests any more.

### The library's published file, @org-os/kms 0.3.0 — 2026-12-21

- **`npm run build:dist` in `packages/org-os-kms`** writes the library a reader can install, `@org-os/kms` 0.3.0: it asks
  for the show rule (^0.3.0), the AT Proto core (^0.1.0) and js-yaml by name, and carries the toolkit framework, the
  federation map and one extension pack, `org-os-needs-offers`, unchanged under `carried/`, each with its LICENSE and the
  commit it was copied at. A `kms.yaml` that names another pack is refused in one sentence. The build refuses a shipped
  file that names a module outside the package, and a carried file that is not the commit's. Nothing in the source moves.
- **A pack's own list decides what of its types goes to a public plane.** The canon-to-plane projection and the plane's
  re-gate read a loaded gated pack's `public_fields` (for `org-os-needs-offers`: a need's subject, category, text, when,
  status and visibility), the list a record is already cut by. A field of the pack's type that is not on its list
  (`contact_route`, `intro_wanted`) stays home with no re-gate error. Before, a need went to the plane with its title and
  review state only, and the re-gate refused it. A hand list never widens a pack: a plane's `publish.public_fields`
  naming a field the pack keeps home (under the type, or under `"*"`) is refused at validate and at publish, in one
  sentence naming the field and the pack.
- **Two starters for the library**, `packages/org-os-kms/starters/private.yaml` and `public-side.yaml`, in the
  repository, not inside the library's file: each is a clone config, used with the repository's clone (`npm run
  clone:framework -- --config <it>`), with a quickstart in `docs/KMS.md` ("Two starters") and a test that runs it to its
  end. `org-os-kms --help` says where they are. The private one ends in a refused
  publish that says why; the public-side one ends in a dry publish from its plane that sends nothing.
- **A clone with a public plane scaffolds a card for the group's own shared notes, commented.** The canon's
  `data/kb/source-system.yaml` ends with a card `<canon>-shared` (claiming `repos/<canon>-shared/`, `public_use:
  ok-with-caveat`) and one comment saying what it is for. Until its lines are uncommented nothing under that folder goes to
  the public plane; then a need there goes with what its pack lists of it.
- **The command runs when called through a link to it**, as npm installs it (`node_modules/.bin/org-os-kms`). Before, its
  run guard compared the link's path with its own and did nothing, exiting 0: an installed `org-os-kms` was silent.

- **A public plane's policy reads the published library's carried pack.** `src/planes/kms-config.mjs` kept its own packs
  folder, which the build did not rewrite: with the installed library, `export`, `validate` and a plane's re-gate refused
  `org-os-needs-offers` as not carried. It now asks the library's one loader's folder. Found by the install proof.
- **`render map html` draws from the published library.** The map's built component
  (`org-os-federation-map/dist/federation-map.iife.js`, a tracked file) is carried as the commit holds it, and the page
  reads it there; before, the published library looked for it beside itself and had no map.

- **The library's README, profile and its bind description say "federation"** (upstream and downstream, with
  self-qualifying adoption). `federate add`, `federate check` and a contribute draft still report a namespace value
  that may be renamed; it is unchanged in 0.3.0.
- **A link in the published README that would leave the package** (its `docs/`, a sibling's page) goes to the repository
  at the commit the file names; a link to a file the package holds stays as it is.
- **Every LICENSE the published library carries is the commit's**: the build holds the repository's LICENSE with the
  carried paths and writes each copy (the package's and each carried folder's) from the commit, never the worktree.
- **A tree the build names that the worktree does not hold is refused**, in one sentence naming it; it was left out
  unsaid, while CARRIED.md still listed it.
- **A pack whose `public_fields` names a type it does not declare in `types` is refused when it loads**, in one sentence
  naming the pack and the type.
- **`org-os-kms --help` (and `-h`) prints a short usage**: each verb on its own line, and where the two starters are. With
  no verb the command prints the same usage on standard error and exits 1; before, both were refused as an unknown verb.
- **The library's own README and comments name no real group or network**; the README says the library is the way a
  community adopts the framework, and its pointer to a sibling folder the file does not hold is gone. The carried
  framework's own package name, `@regen-commons/toolkit-framework`, is unchanged.

Known, not changed: validate needs a public side; a library with none is checked by its preview.

### The show rule 0.3.0 — 2026-12-19

The show rule's package (`@org-os/show-rule`), released on its own before the library's file that asks for it by name.
The portals engine 0.4.4 asks for it at ^0.3.0, because the leave-off rule it imports changed here (a host's trailing dot is
the same host).

#### Added

- **The one verdict on a library's record.** `recordProblem` and its six reasons (`KEPT_NAMED`, `KEPT_AMOUNT`,
  `KEPT_ASK_FIRST`, `KEPT_LEFT_OFF`, `KEPT_ASK_LEFT_OFF`, `KEPT_NOT_TEXT`), with `namesIn`, `fromElsewhere` and
  `reviewMarkOf` and `thingOf` (a record's addresses and accounts, as the leave-off rule reads them), from the index. Pure: it reads no file; a reason never says what it found; a review is a mark, never
  a reason.
- **`isNoteKind` and `NOTE_KINDS`**: the six note kinds, as a record's collection names them or as a library's schema
  does.

#### Changed

- **The leave-off rule reads a host's trailing dot as the same host** (`example.org.` is `example.org`); a port still
  counts, as before.

### The library (org-os-kms): one way out, first step (L2, item 1)

Changed, on purpose (it stops a publish that worked):

- **An instance with no plane role is a private library and publishes nothing itself**, in plan mode, `--dry` and
  `--apply`, before anything is listed, minted or written (`refused: private-library`), with one sentence: "This
  library is private: it publishes nothing itself. To publish, name a public plane in kms.yaml, run `export` here, then
  `publish` in the plane." No setting turns it off. `lifecycle close` reports its `publish.plan` step as not run there,
  with the same sentence, and still names malformed source-system cards or public-use boundaries as a failure. Any
  instance that publishes today with no role stops publishing until it is split into a canon and a plane.
- **A public plane that sets `planes.regate: false` says so in every run's report** (`regate.line`, dry included):
  "published without re-gating against a canon: planes.regate is false". It is the one way left to publish without a
  canon beside the plane.
- **The bridge's site pages are a publish** (`src/content/docs/kb/<slug>.md`, item 2). In a private library and in a
  canon `bridge` writes no page and says why once (`report.pages`); its `data/*.yaml` rows are written as before. In a
  public plane it writes a page only for what `publish` selects (the floors and the instance gate), cut to the plane's
  public fields: a field nobody declared public, `notes` and the like stay home, and an entry's `body` is on the page
  only where the plane names it in `publish.public_fields`. An entry with no `public_use` no longer gets a page.
- **`articles` runs only in a public plane** (item 3). In a folder with no `kms.yaml`, in a private library and in a canon
  it is refused, dry or not, before anything is read or written, in one sentence. A site that called it from its own
  build adds a `kms.yaml` that says `planes: { role: public }` (with `instance`, `adapter: repo-data` and `target: .`).
- **The preview never sits where a plane publishes from** (item 4). `render pages --preview` is refused in a public
  plane (the command fails); `validate`, run in the canon, and `publish`, run in the plane (every mode, before anything is
  written), fail while the plane holds a `renders/preview` folder; every preview page asks once, in its head, not to be
  indexed (`<meta name="robots" content="noindex, nofollow">`) beside the band that already said it is a preview. A
  private library and a canon write their preview as before; public pages are unchanged.
- **The Hub offers publish only in a public plane** (item 5). In a private library and a canon the knowledge place's plan,
  its publication screen and the operations catalogue's "Publish the commons" say the sequence in plain words (name a
  public plane, export into it, publish from it; a canon's names its plane) instead of offering a command that ends in
  kms's refusal. The Hub reads the role as kms does (`server/knowledge/publish-offer.ts`, held equal to kms's
  `planeRole` by a test). A canon's sentence there is now the plain one, not kms's with its commands.
- **A piped report is never cut** (item 7). The `org-os-kms` command sets its exit code and lets its output drain:
  before, a failing run's report read through a pipe (as the Hub's operations read it) stopped at 65,536 bytes.
- **Export's report adds up** (item 6). It gains `counts` (`canon`, `goes`, `stays`, and `goes + stays = canon`, or
  export refuses) and `stays`: what stays home, by kind and reason, never by title; source cards and public-use
  boundaries are counted as control data, never published. Before, they were in no list.
- **A plane's rows follow its publish selection** (item 8). In a public plane `data/*.yaml` is a public repository's
  file, so the bridge writes a row only for what `publish` selects, cut to the plane's public fields, as its pages; the
  plain `bridge()` handed no selection writes no row and says so (`report.rows`). In a private library and a canon
  rows are written as before.
- **`.well-known/knowledge.json` lists only selected source cards** (item 9). Its `sources` are built from what the
  surface selected (the floors and the instance gate), not from the whole store: a card the gate refuses, or a held
  one, is in no public file.
- **Export runs the canon's own rules** (item 10). What leaves a canon passes its `publish.gate` and, with
  `publish.unreviewed: marked`, the unreviewed floor: the canon gate's editorial step (`publish: true` or `maturity:
  reviewed`) let through an entry nobody reviewed flagged `publish: true`, and a reviewed entry an agent wrote that
  names no reviewer and day. Each stays home, counted by its reason. `exportFromCanon` loads the gate (`org-os-kms
  export` calls it); `exportCommons` called without it on a canon that names one refuses before anything is written.
- **The one matcher, names** (L3, LIBRARY.md section 4). The library asks the show rule's one verdict, `recordProblem`
  (show rule 0.3.0), of every entry, last. An entry whose title, summary or body names somebody on the people list, a
  handle or a never-show word stays home, counted by reason (`stays` at export, `kept_back` at publish), never named.
  Names are read with the canon's `portal.people`: at export, which a canon naming no people file is refused (an empty
  file is a list of nobody; the clone, and so every new library the Hub opens, scaffolds one in the canon: a comment and
  no person, named in its `kms.yaml`, never in the plane), and at publish in a plane that finds its canon. A plane with `regate: false` never reads it,
  and its report says so (`names`). A people file named and not read refuses publish. The file never sits in a plane.
- **The one matcher, amounts** (L3). An entry whose title states an amount of money (the show rule's `statesAmount`;
  a title too long to read counts as one) stays home, counted by reason: at export, and at publish in every plane, one
  with `regate: false` included. `recordProblem` takes `finder: null` where names were read elsewhere.
- **The one matcher, the ask-first caveat** (L3). An entry whose caveat asks to be asked first (the show rule's
  `ASK_FIRST`) stays home, counted, at export and at publish in every plane. A long caveat is no reason: a library's page
  shows its caveat whole (the 280 cut is a card's).
- **The one matcher, the leave-off list** (L3). Who asked to be left off is read at export and at publish in every plane:
  `ORG_OS_NETWORK_LEAVE_OFF` first, else the file `kms.yaml publish.leave_off` names (relative to the library; in a public
  plane it must sit outside the plane's folder). An entry known by a listed account or site (its `url`, a web-address
  `source_lineage`, `sourceUri`/`viaUri`, its `did`/`account`) stays home; one near a listed site stays home as well,
  counted apart. A list named and unreadable refuses. **Changed for callers:** with no list named, a publish in a public
  plane or an export from a canon whose store holds any entry from elsewhere (a `sourceUri` that is not an `at://` record
  of the library's own account: `src/origin.mjs`, the page's "from a peer" line) is refused in one sentence; an empty list
  (`{"dids": []}`) is enough. Where every entry is the library's own, the report says no list was read. A private library's
  selection (the steward's preview) draws without a list, and closing says its publish step did not run. Where no list
  was read, the preview's index says so, and how many entries are from other groups.
- **The one matcher, the review mark** (L3). Review is a mark, never a reason to keep back: the show rule's
  `reviewMarkOf(record, kind)` says what an entry says of its review where it carries one (a maturity written,
  `ai_assisted: true`, or one of the six note kinds a portal draws, `isNoteKind`, whose maturity left out is no review);
  a review is a review maturity and a real past day (archived and deprecated are none). **Changed for callers:** the
  library's pages, lists and search draw Unreviewed wherever an entry carries a review and has no real one, with or
  without `publish.unreviewed: marked` (a deprecated entry still says Deprecated; an entry whose public use already says
  not yet reviewed keeps those words beside the mark). The surfaces that draw no mark (standard.site documents, Certified
  updates, `knowledge.json`'s sources, the bridge's site pages and `data/*.yaml` rows) take such an entry only with a real
  review, setting or not; one a person reviewed and an agent drafted goes, as it did under the setting. A review maturity
  with no day is now no review. A new library's own card (raw, drafted by init) stays off those surfaces until reviewed.
  Cards, organizations and other kinds with no maturity written are as they were. On the copies counted (counts only):
  one practice's public plane, 0 of 500 entries newly marked or held; one network library's canon, 419 newly marked
  Unreviewed and held from the mark-less surfaces (42 of them say a review maturity with no day); notes of the six kinds
  with no maturity written, 0 on both.
- **The one matcher, the private-field count** (L3). A private field on an entry that goes (the floor's
  `PRIVATE_FIELDS`, which every surface strips) is still stripped, and now counted: `publish` and `export` reports carry
  `private_fields`, by field, how many of the entries that go carried it; never which entry and never the value, and
  nothing where none did (`privateFieldCount`, `src/show.mjs`).
- **The one matcher, the two `.well-known` files** (L3). `knowledge.json` as it would be written and `dao.json` as it is
  copied pass the matcher as text (`wellKnownProblem`, `src/static/surface.mjs`) before anything is put or written, in
  `--dry` too: a hit refuses the run (`refused: well-known`) and names the file, never what it found. Where no people file
  is read (a plane with `planes.regate: false`) they are not checked, and the report already says names were read at export
  only. **Changed for callers:** only `knowledge.json`'s known keys (`KNOWLEDGE_KEYS`: `@context`, `type`, `name`,
  `description`, `domains`, `sources`, `did`, `geo`, `exchange`) are carried from the library's own file; any other key
  stays home. On the two copies counted, neither file had another key.
- **The one matcher, articles** (L3). `articles` is a publish and asks the one matcher for each article (its title and
  summary; never its authors, which go as written where the group set that). What it keeps back is counted in the
  report's `kept_back` by reason, never named, and written nowhere; if every article is kept back, nothing is written. A
  people file named and unreadable refuses. **Changed for callers:** a plane that reads no people file (`planes.regate:
  false`, or a canon not found) still asks the rest, and its report says `names` were not read (`ARTICLES_NAMES_NOT_READ`):
  articles are written in the plane, never exported from a canon, so nobody read them for names.
- **The one matcher, in the steward's preview** (L3). The preview, the steward's own view, says what the one matcher
  keeps back: its index counts them by reason ("Kept back from publishing by the one matcher: …", `previewKeptNote`),
  and each kept entry's own page says why. Nothing kept back, nothing said. The public side never draws a kept entry.
- **The one matcher reads names in everything that goes out** (L3, lead A). Names were read in an entry's title, summary and
  body only; now in every string of what goes out, nested and keys too: export reads the entry as the plane will carry it,
  publish reads it without its private fields, articles reads the article as written (its authors left out where the
  group set `authors: as-written`). A name in a private field, which never leaves, keeps nothing back. **Changed for
  callers:** the show rule's `recordProblem` takes `shown`, what will go out, beside the finder, and throws without it;
  the library's `mayShow(object, ctx, shown)` hands it.
- **A plane whose canon names no people file is refused** (L3, lead C). A public plane that finds its canon, and whose canon
  names no people file (`portal.people`), used to publish with no names read and say nothing. Export requires the file, so
  its absence now refuses publish (dry runs too) and articles, in one sentence (`PLANE_CANON_NO_PEOPLE`); an empty file is
  a list of nobody. **Changed for callers:** such a plane's `showContextFor` gives `{ problem }`.
- **A plane that does not find its canon says names were not read** (L3, lead D). A plane that re-gates but does not find
  its canon reads no people file; every run's report now says so, and why, in `names` (`NAMES_CANON_NOT_FOUND`). A run
  that applies is refused by the re-gate, as before.
- **A plane that cannot find its canon writes nothing** (L3, LIB4 lead E). A public plane that re-gates and does not find
  its canon used to write its static surface on a plain `publish` (only `--apply` was refused) and its bridge pages and
  rows, with names unread. **Changed for callers:** every run that writes is now refused there (`publish` without `--dry`,
  the bridge, `BRIDGE_CANON_NOT_FOUND`); a dry run plans and says names were not read. `ORG_OS_KMS_CANON` names a canon's
  real path for a copy of a plane that sits where `planes.canon_dir` cannot reach it (the Hub sets it for the one run in
  its copy); the canon must still name the plane, and the report's `regate.canon` says the variable named it.
- **The Hub's Close and publish reads the plane's canon, as its screen does** (LIB4 lead E). Close and publish runs kms in a
  copy of the library in the Hub's own folder, where a plane's relative `planes.canon_dir` reaches no canon, so the copy
  read no people file. The Hub now finds the canon from the library itself, as the screen does, and names its real path
  in `ORG_OS_KMS_CANON` for the copy's two kms runs only (closing and publish). What the screen shows and what Close and
  publish writes are the same selection.
- **A title or summary that is not plain text stays home** (L3, LIB4 lead F). A list, a map or a number as an entry's title
  or summary was read by neither the name rule nor the amount rule, and export wrote it as it was. The show rule keeps it
  back with its own reason (`KEPT_NOT_TEXT`), at export and at publish.
- **An ask-first caveat keeps an entry back whatever its public use** (L3, LIB4 lead G). The ask-first words were read only
  where `public_use` is `ok-with-caveat`, while a caveat is exported and published on eight schemas whatever it is. The
  show rule's verdict now reads them on any caveat an entry carries. `caveatOf`, what a portal draws, is unchanged: the
  portals engine takes `caveatOf` and `ASK_FIRST` and never the verdict, so no portal's bytes move.
- **From elsewhere is one test, in the show rule** (L3, LIB4 lead H). An entry is from elsewhere when its `sourceUri` or
  `viaUri` is not a record of the library's own account, or its `did` or `account` names another account. Before, only
  `sourceUri` was asked, so a library holding an entry that names another group by `did`, `account` or `viaUri` published
  without a leave-off list. A `url` or a web-address lineage alone still does not count: a library's own note links out.
  Where no list was read, the run now says how many entries carry a web address that no list was asked about (a source
  card's `url` counts). A page still draws its "from a peer" line from the entry's `sourceUri` only.
- **The two `.well-known` files are read for names as values** (L3, LIB4 S1). `dao.json` was read as its raw text, so a
  name written with a JSON escape was not found. Both files are now parsed and read through the show rule's own walker
  (`namesIn`, now exported), as entries are; a `dao.json` that does not parse is still read as its text.
- **A host written with a trailing dot is the same address** (show rule, LIB4 S2). `group.example.` and `group.example`
  name one host, but the leave-off list compared them as two, so a group that asked to be left off was shown under its
  dotted address. The dot is dropped before comparing; the port stays.
- **A Certified update draft passes the one matcher when it is written** (L3, LIB4 S3). A draft whose text names
  somebody on the people list, whose title states an amount, whose caveat asks first or whose group asked to be left off
  is not written; the run counts what it kept back by reason (`kept_back`), never names it. With no people file the drafts
  are written and the run says names were not read (`names`). Posting a draft stays a person's act.
- **What the people list keeps back refuses a portal's public build, never a drop** (the Hub). Since the library reads
  names in every string of what goes out (L3 lead A), an entry naming somebody on the people list was kept back before
  the portal's model was made, so a portal built without it, unsaid. Now a portal's own `allow` and `deny` go to the
  library's check for that portal's build (a name the portal allows is drawn, as before), and whatever is still held
  refuses every public build, people-free or not: by where it sits where the Hub's checks find it, else by how many. No
  held entry is written. The Hub's portal screen says how many entries were kept back for a name.
- **The Hub's publication screen asks the re-gate, as Close and publish does** (item I). A public plane holding something
  its canon would not publish today, or that cannot find its canon, is refused on the screen in the library's own
  sentence, and Close and publish refuses it (409) before any copy is made. Before, the screen offered it and closing then
  stopped (503). The two sentences are the library's (`REGATE_FAILED`, `REGATE_CANON_NOT_FOUND`), one place.
- **Every library command that can write refuses a flag it does not know** (item J). `publish`, `export`, `bridge`,
  `render`, `lifecycle`, `federate`, `promote`, `init`, `ingest`, `claims` and `certified` now refuse an unknown flag,
  naming it, exit 1, before anything runs, as `articles` already did. Before, `publish --dry-run` was taken as a plan
  run that writes the static files, and `publish --aply` as one too. `--dry-run` is now the same as `--dry` on every
  command with a dry mode, and `--dry`, `--apply` and `--preview` refuse a value. `promote` reads `--dir` as the folder
  it compares from when no `--from` is given (it was taken and not read). `validate` writes nothing and is unchanged.
- **A portal's public build refuses entries from elsewhere with no leave-off list** (the Hub, LIB5 K1). The library's
  check reads the same list the engine's public build does (`ORG_OS_NETWORK_LEAVE_OFF` first, else
  `publish.leave_off`), whatever the library's role. With no list and an entry from another group drawn, the portal's
  public build now refuses in the library's sentence, as a plane's publish does; a preview draws and says no list was
  read. The Hub's own screen still draws. In the Hub's portal build the list the keeper keeps on the Hub's screen is
  joined to it: off where either says off, and a list was read if either is there.
- **One 'what goes out' for an entry** (LIB5 K2). `publicRecordOf` (src/claims.mjs) gives the public record of an
  entry: a gated pack's type cut to its `public_fields`, a claim with its marks and publisher. The static files write
  exactly it, the AT record is made from the same source, and the name check reads it with the fields standard.site's
  settings name added, so a name in a claim field or in a configured standard.site field now keeps the entry back (it
  went out unread).
- **An author as written never carries a never-show word** (LIB5 K4). Where a group set `authors: as-written`, an
  article's authors go as written, people on the list included; an author that carries a word the people file says
  never shows (its `never:` list, and a portal's `names.deny` where one is handed) keeps that article back, counted.
- **`articles` in a plane that cannot find its canon writes nothing** (LIB5 K5), as `publish` and `bridge` already do:
  names would go unread. A dry run still plans and says names were not read; only `planes.regate: false` writes with
  names unread, and says so.
- **An organisation the name check keeps back is named nowhere** (LIB5 K3). In a portal's public build, an
  organisation the one matcher keeps back, for any reason, is no longer drawn as plain text where it is a home, a host,
  a part or a container. Its projects are drawn with no home (`home: { withheld: true }`: no Home row, no route text, a
  board frame "Home not shown"); an idea or a call whose home or host it is is not drawn; the build says both counts.
  For callers: `PortalProject.home` gains that third shape; `homeRefOf` and `homeWords` (app/src/portal/portal.ts)
  read it.
- **A portal's public build says what it keeps back, by reason** (LIB5 K6). One line per reason the name check kept
  entries back for (an amount, ask first, left off, not plain text), with a count and never a name: in the build's
  report and on the Hub's portal screen (`/api/portal` gives `keptBack`). Said, not refused; a name is still a refusal.
- **A portal's public build refuses where the library names no people list** (LIB5 K7). The one people file is
  `kms.yaml` `portal.people`; with none named, nothing was read for names, so a public build that draws the library's
  entries is refused, nothing written. A preview and the Hub's own screen still draw. An empty people file named is a
  list.
- **A portal's preview says what a public build would hold back** (LIB5 K8). The preview still draws everything and is
  never refused; its build report now says, by reason and by count, what a public build would keep back, and whether
  one would be refused (a name, or no people list).
- **For callers: `writeStaticSurface` takes no default finder** (LIB5 K8). Pass the show context's `finder`, or `null`
  where no people file is read; left out, it refuses before anything is written.
- **Upgrading: a library vendors the show rule.** `show-rule` joins what a kms library vendors (`KMS_CLOSURE`): an
  instance config with a `kms` block needs `packages.show-rule: true`, or the clone refuses it in a sentence.


#### Fixed

- **The static files wrote a field a pack keeps home.** For a type of a visibility-gated pack, `public/api/` carried
  every field the type declares, where the pack lists the only fields that may go out: a need's `contact_route` was
  written there. The AT record already left it out. The static files now write the same fields as the AT record
  (LIB5 K2).

### The portals engine 0.4.4 — 2026-12-19

It asks for the show rule at 0.3.0, released before it: the leave-off rule the engine imports now reads a host's trailing
dot as the same host (`https://example.org./a` is `https://example.org/a`), so a group that asked to be left off under
one spelling is left off under the other; the engine is tested against that rule, and installed with 0.2.1 it would not
be. The core stays at 0.1.0.

Changed:

- **The Hub checks a snapshot's sums** (the index contract, item 6). The window reads a snapshot folder through the
  engine's own check, `checkedSnapshot` (exported from `@org-os/portals/sources/index`), which a portal build already
  used: every file `snapshot.json` lists is checked against its sum before any is read, and only those files are read.
  A folder the window showed before may now be refused, in the engine's sentence: a file changed after its sum was
  written, or a listed path that leaves the folder. A records file that `snapshot.json` does not list is no longer shown
  in the window, as a portal build never read it, so a snapshot written with no sums now shows no records in the window.
  The Hub's size cap on a snapshot's files stays.

### The portals engine 0.4.3 — 2026-12-19

It asks for the show rule at 0.2.1, as 0.4.2 did (its source has not moved since); the core stays at 0.1.0.

Changed for callers:

- **A reader's refusal carries the answer's HTTP status.** The engine's exported readers (the command's, the browser's)
  now say `status` beside `problem` and `reason` on a refusal of an answer that was not 2xx; nothing draws it. An
  account reader handed to the engine may say it too: the engine reads it only to tell a profile that is not there
  (400, 404) from a read that failed.
- **A publish dry run of a file about an account asks that account which profile names it**: one request more,
  nothing written. Offline, or where the account cannot be read, it fails with a sentence; it does not guess. A page
  named from an ordinary profile needs `--names <file>` for its dry run, as for its build, and the dry run refuses
  what the build would.

Added:

- **The build says when an index uses the older word `connect: false`**: once, by count and never by name, with
  `connecting: "nobody"` as the word to write. Such an entry is still left off, as in 0.4.2: no index writer writes
  `connect` now, but a file may still hold it. A library whose file carries a DID (the index writes it) is left off
  by that DID as by its site; the reader's check was there, and tests now hold it.
- **Begin from, in a browser** (the website's export ask): `@org-os/portals/arrangement` is exported and reaches
  nothing of Node, and the browser entry gains `ARRANGEMENT_FILE`, `arrangementAddress`, `arrangementText`,
  `pageOf` and `beginFromText`, which gives a new portal's file begun from another's as text, the same text
  `beginFrom` writes on disk. `@org-os/portals/beginFrom` keeps the file writes and re-exports the rest.

Changed:

- **A public page from an account's ordinary profile** (Q21). A page whose own account (its file's `about`, a `did:`)
  has no organisation's profile is named by the display name of its ordinary profile (`app.bsky.actor.profile`), read
  after the two organisation kinds; where both are there the organisation's names it, whole. No handle and no description
  are read. The display name is whatever the account's holder typed: it passes the names list and the amount rule first,
  and one that holds a listed name or states an amount is not used (refused, the name never said). The build and the page
  say once that the page is named from the ordinary profile, and so does every page the build writes that draws that
  name (a board's own page, a subject's page), once each. A page of an organisation's account is byte for byte as in
  0.4.2, and asks nothing of the ordinary profile. Only the ordinary profile's record at `self` is read, asked for by its
  key (`com.atproto.repo.getRecord`, not a list): a stray second record never names a page, and the account's server
  answering that there is none (400 or 404) is the one way to have no display name; any other failure of that read is
  refused in the server's words, as is an answer that is not the record (it is never taken for no display name). An
  account reader given to the engine may say an answer's HTTP status beside its problem (`status`); the command's, the
  browser's and the Hub's readers do.
- **A name is drawn without the characters that turn or hide what is around them**, an organisation's as an ordinary
  profile's: an account's name is drawn without direction-turning and control characters (joiners and selectors, which
  scripts and emoji need, are kept), and a name of nothing seen is no name. A page
  moves only where its account's name holds one. The same holds for the members' names an index draws from their own
  profiles, org-os's or a Certified organisation's: one of nothing seen is no name, and the roster's name is drawn.
- **The refusal says what to do.** An account with neither an organisation's profile nor a display name is refused as
  before, now saying: set a display name on the account, or publish an organisation's profile record; `--preview` builds
  the page without it. The line `new --starter group --account` prints says both ways.
- **The Hub's refusal with no people file is true for every case and says what to add.** A Hub preview or build of a
  board that draws words people wrote (notes, or an account's display name), on an instance with no people file, is
  refused as before, now saying so and ending: add the file; an empty one is a list of nobody. Before, the sentence spoke
  of library notes only.
- **Explore lists a page named from an ordinary profile only where its file says `listed: true`** (Q21 x Explore): the
  publication record's `showInDiscover` for such a page is never true by default. `portals publish --dry-run` of a file
  about an account now reads which profile names it (a read, nothing written), says after the record whether the page
  is listed and why, and refuses an account named by neither, as its public build does. The Hub's GitHub Pages dry run
  takes the case from the build it stages, and its manifest says it. The command's dry-run output gains that one line.
- **The Hub's save says what it lets go against the file** (cold read 042d's lead): when a save from a portal's screen
  takes the page where a group asks not to be shown (`leave_off`) out of the file, or changes it, the answer says so in
  one sentence, never the address, and the screen shows it beside where the file is staged; a light or dark mode let go
  with a theme that is not one of the six looks is said too. What is saved is as before: a page that shows other groups
  is still refused at its public build and its publish without the leave-off page.

### The portals engine 0.4.2 — 2026-12-19

It asks for the show rule at 0.2.1 (released as `show-rule-v0.2.1`); the core stays at 0.1.0.

Added:

- **`own_amounts: preview`**, a key at the top of a portal file (its only value): the page's own notes whose titles state
  an amount are drawn in a preview and left out of a public build, from every board that draws them as the page's own
  (its own library and that library's table, its account's notes, whether the board names a note collection or reads
  every one, an index board of its own account), the board read whole (up to 1,000 records of a named collection; past
  them the build says so by the board's place) and cut to its limit after, and counted by the board's place as another group's are, never named. Without it,
  as released: a group's own are drawn, and a public build does not refuse. The group, library and collection starters
  carry it as a hint line. A need's or an offer's title is a record, not a note: the page's own stay drawn as written.
- `networkLinks`, the index's own function for the states of the links between a network's accounts, exported from
  `@org-os/portals/sources/index` (the engine carries it byte for byte, `src/sources/link-state.js`).

Changed on a page:

- **Ties between groups are the index's own: one membership rule.** A map board and a networks board drew a tie from the
  link records again, as said by both wherever each group published any link to the other, whatever each link said, and
  a networks board said a group was a member of a network from the group's own record alone. Both now draw from the
  state the index wrote (`links/state.json`), made by the index's own function, which the engine carries byte for byte
  (`src/sources/link-state.js`, its sha256 held to the index's file by a test): `mutual` is drawn as said by both;
  `claimed` as one side's saying, from the side that states it, and on a networks board as "says it is a member (the
  network does not say so)" where the group alone states it (where only the network states it, not drawn); `unknown` and
  `withdrawn` are not drawn. Two sides each claiming a different link between them are two ties, each one side's. A
  snapshot without `links/state.json` draws no tie. Read from the index folder (the keeper's SQLite file), the same
  states are made by the same function, an account with no address counting as never read and nothing said to be
  withdrawn. A link the index's rule does not read (no `createdAt`, a relation it does not know, a network that is not
  text, a DID it does not take) is no tie. On a networks board the network's name is the words of the side whose own
  record names it, for the amount rule. Ties and networks are in the roster's order and the index's, where they were in
  the order the records were read.
- **The amount check reads a title without what cannot be seen too** (the show rule 0.2.1, `statesAmount`): a zero-width
  space, a soft hyphen, a tag or any other character the one matcher drops (`UNSEEN`) inside a sum or its currency hid it
  (`100 USD` with a zero-width space after the `100`, or inside the `USD`). Each amount pattern is now asked of the title as written and of it without those
  characters, each also in its NFKC form; found if either finds it, so no title 0.2.0 read as stating an amount is read
  otherwise. The patterns are exported, read only, as `AMOUNTS` from `@org-os/show-rule/private-fields` (not the package's
  root). Known, not changed: digits of other scripts (Arabic-Indic, Devanagari) are not read as digits (NFKC does not
  fold them); currency words are a closed list.
- **The shipped sample** (`samples/snapshot`) now holds `links/state.json`, and its links say `peerOf`, a relation the
  index reads (they said `peer`, which it does not): its preview draws its two ties as the index would. Its sha256 changes
  with it.

Fixed:

- **The Hub's save keeps every key a portal file's top holds.** `own_amounts` is written back under its own name (it was
  written as `ownAmounts`, which the reader refuses, so a file holding it could not be saved); and the keys the screen
  does not set (`mode`, `lang`, `listed`, `began_from`, `publication`, `own_amounts`) are held as the file's: a draft that
  lacks one or changes it is refused in a sentence (`… is changed in the file, not on this screen`), never written
  without it.
- **A snapshot without link states says so.** A snapshot made before the index wrote `links/state.json` draws no
  tie: its map and its networks board say it in the build's line, by the board's place, with the index command that
  writes them (`board N: the snapshot holds no link states (links/state.json), so it draws no tie; …`).
- **The line `new` prints quotes a `--repo` folder** where a shell would read it otherwise (a space, a quote, a dollar
  sign): run as printed, it builds from the same folder. A plain folder is written as it was.
- **`new` with `--repo` says the path it wrote from where it ran** (`wrote <folder>/portals/<name>.yaml: nothing is
  committed`); it said the path inside the folder only. The README says where a `--repo` starter's file is written.

### The portals engine 0.4.1

Changed for callers (four changes a caller of the engine makes; a portal file changes nothing):

- **A page made in memory or in a browser takes a way to open the index, not an index.**
  Before: `buildInMemory({ …, index: openIndex(dir, { leaveOff }), leaveOff })`.
  After: `buildInMemory({ …, openIndex: o => openIndex(dir, o), leaveOff })`: the engine opens it once, with the list it was
  given, so the list is handed once.
- **The engine's build of a look writes into a folder, not a path.**
  Before: `buildSite({ …, out })`, `engineWriter({ out, … })`, `wearLook(out, theme)`, `picturesOf(…).write(dir)`.
  After: `const folder = memoryFolder()`; `buildSite({ …, folder })`, `engineWriter({ folder, … })`,
  `wearLook(folder, theme)`, `picturesOf(…).write(folder)`; the files are in `folder.files`, by their path under the
  build's out, and the caller writes them where it wants.
- **`portals tile` always needs `--names`.**
  Before: `portals tile <build> --out <folder> --name <name>` packed ungated.
  After: `portals tile <build> --out <folder> --name <name> --names <file>`; without it, refused before anything is read.
  An empty file is a list, nobody on it. `writeTile` refuses the same with neither `--names` nor a people file handed in.
- **`packTile` takes its gate always** (`@org-os/portals/tile/snapshot`).
  Before: `packTile(dir, out, about)` packed ungated; the gate was a fourth argument a caller could leave off.
  After: `packTile(dir, out, about, gate)`, the gate required; one that refuses nothing is written so in the call.

Fixed:

- The amount rule on boards read from the index keys on whose record it is. A needs, asks or networks board, and a
  members board, drew another group's own words as written, an amount of money in them included. What is checked now
  is exactly the words a board draws from another account's own record: a need's or an offer's title, the network a
  link names, and the name a profile or a Certified organisation is drawn under. What states an amount is left out, the
  board read in full and cut to its limit after, and the build says, by the board's place and never naming it, how many
  records are not drawn. The words checked are the words drawn: a network given as a list is checked as the text it is
  drawn as, a Certified organisation by the one name it is drawn under. The page's own account is the one the file's
  `about` names as a `did:`. Its records are drawn as written on needs, asks, networks and members boards; on notes,
  latest and collections boards a note whose title states an amount is left out whoever wrote it, unless the board's
  member is the page's own account (as since 29 Nov). Where `about` names no account, as the group and network
  starters write it, every record read from the index is held to these rules, the page's own included, and the
  build's line says that in its own words, and the two starters say so beside their `about`. In every released version before this one. Known, not changed: nothing else a
  board reads from the index is checked for an amount: not a member's description, not what the index makes from
  records (a topic, a library's or a map's names), and not the names on the network's own roster wherever a board
  prints them (a member's card made where a group published no profile, a map's nodes and ties, the group named beside
  a need); a check of long text is 0.6.0's.
- The one matcher (the show rule's) drops what cannot be seen before it compares: a format character, a default-ignorable
  one (a zero-width space or joiner, a soft hyphen, a bidi mark, a filler, a tag, a variation selector) and a control
  character but tab, line feed and carriage return, which stay gaps between words; and it folds compatibility forms
  (full-width, ligature, circled and mathematical letters). A listed name split by one of them inside its words was not
  found while a page drew it whole, for every written source (a list item, a shelf note, an account record, an index
  entry, a caveat, a heading, a subject label). For comparing only: a page's words are drawn as written. The matcher
  folds a text two ways and finds a name if either does, so the fix loses no answer 0.4.0 gave: as 0.4.0 did, where a
  symbol that is not a letter or a digit is a gap between words (`Marisol㎒Quintero`), and by compatibility, where a
  symbol stands for the letters it holds (`Mⓐrisol`). The show rule exports, without a `g` flag so no call carries state
  into the next, `UNSEEN` with `withoutUnseen(text)` (what the matcher drops) and `REORDERS` with `withoutReorders(text)`
  (what may not be drawn in a written text: the bidi embeddings, overrides and isolates, and the controls but tab and
  line breaks; joiners and variation selectors stay, scripts and emoji need them).
- A row a portal file wrote leads with its title, as its card does (it led with its text on seven kinds of board). The
  item carries where it came from in one field, never drawn (`written`), which the model file of a served build now holds.
- A `with` board's heading says what it shows, the group's other pages (it said "With the other two").
- A calendar board takes a limit, as every other source does (`calendar: { url, limit }` beside the bare address; ten
  where it says none), and counts coming events from the build's day, not the machine's clock: the build is given its day
  (`today`), and the command passes today.
- A picture board's picture is carried into the build; it was left behind, and the page drew a hole. A written item's
  `image` is read from the folder, kept only inside it, at most 512 KB and one of five kinds by its first bytes (an svg is
  refused when the file is read), written as `previews/<sha256>.<ext>` as a dataset's picture is and counted on the
  build's line of files not read; anything else stops the build at the file's line. A build that reads no folder (a
  browser's, the Hub's live draw) draws the caption and no picture.

Changed:

- A calendar and a repository are read through the account reader's guard, as an account is: a public https host that
  resolves only to public addresses, no redirect, one deadline, a size cap (512 KB a calendar, 256 KB an answer of
  GitHub's); in Node and in a browser, never a plain fetch. The command reads them through the reader it is handed; the
  Hub's builds, screen, routes and dry run take a `lookup` beside their `fetch`.
- The browser reader's body read races the deadline: an answer whose body stalls after its headers is let go at ten
  seconds, whatever its stream does with the abort. Tests hold that it refuses a DID document whose PDS is not a public
  https address, and each name no public host has, on its own and under it.
- The file keeps a page's address in its kept form (`publish.url`: lowercase host, no default port, no trailing slash),
  what every reader of it is handed: a portals board's link to a published sibling loses its trailing slash.
- An address whose last segment hides a file name behind an encoded dot (`/index%2Ehtml`) is refused as one: the
  segment is read decoded.

- Fixed: a picture of an item a group asked to be left off is neither read nor carried into the build; a picture
  refusal names the file's place, never the picture's path.
- Fixed: the Hub's build passes its day to a calendar board too (`now`), as the command does.
- Changed: the command's and the browser's public build of a page that draws groups that did not ask to be on it, with
  no `leave_off`, is refused on its file alone, before anything is read or fetched, nothing written; its preview is
  built. When the page also reads an index the build was not given, one sentence says both. The Hub's build still
  warns, and its publishing refuses it, as before.
  Made in memory or in a browser, the build decides every refusal it can on the file alone before it opens the index
  it is handed, so a refused page opens nothing (swarm G1). The order is kept: these refusals on the file come before the
  names list is asked for.
- Fixed: a board of notes read from an account or the index, on its own page, drew every note as "posted an update"
  with the group's name where the note's title goes; each note now leads with its title and its library, as the wall
  draws it (the design pass, confirmed on 0.4.0). Its count says notes, not lines ("4 notes"), its Kind is left empty, and
  It says holds the note's review mark.
- Fixed, in the stylesheet (the design pass's rows 1, 3 and 24): a heavy title set tight keeps its word spaces (tracking
  no tighter than -0.028em, a word space added); in the bar, a long group name shrinks and ends in an ellipsis, so the
  page is never wider than a phone, a board's name stays whole and the bar's edge fades while more names are to the side;
  the keyboard ring of a tile on a scrolling shelf is drawn inside its edge, where the shelf does not cut it. Every page's
  stylesheet changes; what it draws changes only in these. Checked drawn in Chrome, in the six looks at 320, 390 and
  1280 (`packages/admin/tests/e2e/design-rows.mts`).
- Changed: a public build of the group or collection starter as written is refused until `leave_off` is set. Both
  starters now carry the `leave_off` line, commented, as the network starter does, and `new` says for them, after the
  preview line, what a public build needs.
- A build says where its portal file still holds the starter's own words (how many places and which, the first five
  past five with how many more, never the words), a standing board's today and next lines among them, and `portals
  new` says which words a page shows are there to be written over.
- The README says how a group with no people file writes its names list, and that an empty list checks against none.
- Added: an invented sample snapshot ships in the package (`samples/snapshot`, made by `scripts/sample-snapshot.mjs`,
  every group, record and address made up, on `.example` names). Marked `sample: true`, it is taken in a preview only and
  its age is not asked; a public or members' build refuses it in one sentence, whatever else is given. The exemption is
  the shipped sample's alone, known by the sha256 of its `snapshot.json`: a snapshot marked `sample: true` by hand is
  held to the 14-day rule as any, in a preview too, and the refusal says why. An unmarked snapshot keeps the 14-day
  rule, in a preview too. The command reads a snapshot's age by its own clock, the one it gives a calendar.
- Changed: what a build says when a board needs an index it was not given (a public build's refusal, and a preview's
  two lines: the boards left out, and an opening that reads counts) now names how a network's index and snapshot are made and the sample for a first look. The README says
  which files a snapshot holds and its 14-day rule.
- Changed: an index says which leave-off list it applied, as the sha256 of the list's canonical form (each list without
  repeats, in code-point order) and nothing of what it holds; a build handed a list refuses an index opened with another,
  a preview too. A page made in memory or in a browser takes a way to open the index (`openIndex`) in place of an index
  already open, and opens it once with the list it was given, so a caller hands the list once (the one thing left, 0.4.0's
  finding). The Hub still hands the two side by side, opened with the same list, and the compare guards it.
- Changed: a note's caveat refused for a listed name says which line of the list it met (or, from a people file, which
  entry), by its number, never its words, and the note's place in the file (`shelves 1, note 2`); a caveat that states an
  amount is its own refusal. The README's sentence widens back: a refused build says which line of the list it met. The
  older "a line that no title may show" in the command's words says what the README says: nothing the build writes.
- Changed: a subject's label, or the slug it labels, of nothing but hyphens, underscores and spaces is refused in the
  portal file's place, in its own words (`boards[0].source.library.labels.<slug>`), where it was taken and drew a
  subject of no words. A label with one word among them is taken as before.
- Fixed (CI): Validate runs the Hub's own type check (`Hub type check`, `npm run typecheck` in packages/admin) after
  its tests; no step ran it, and a type error in the design check (8b22f86e) went through green. Its cause is fixed
  (09dcaa56); the tsconfig is not loosened.
- Changed: a tile reads its build once. The names check reads that read's files and the tile's record, and exactly those
  are written (`packTile`); a file changed on disk while the check reads is not read again (swarm A2 1, where the check
  and the writer each read the build). With a names list, the tile's lines say how many files the check did not read,
  not being text, as the build's line does. The out folder is asked first: one that is not empty, or inside the build,
  is said before the build is read or any names refusal (it came after the check before). `tileSetOf` and `writeSnapshot`,
  which read the build apart from a check, are gone: a tile is packed only through `packTile`, and the command's `tile`
  and the Hub's tile verb are each held to the single read.
- Changed: every path the gate reads says how many files it did not read, not being text: the Hub's GitHub Pages stage
  (`notRead` in its manifest, a line in `manifest.md`), the Hub's screen build (in what it says), `portal publish
  --dry-run` and the older Cloudflare publish (a line each), beside the command's build, the Hub's build and the tile.
- Added: a shelf note may carry `published:`, its own day; a record of shelves then runs by it, newest first, and by the
  day read where a note gives none. The day drawn is still the day it was read, so a file that gives none builds the
  same bytes. A `published` that is not a day is refused in the note's place.
- Fixed, in the stylesheet (pilot 1, rows 10 and 21; 0.4.0's wall.css:283): a board's own page's table cells break
  only a word too long for its line (`overflow-wrap: break-word`), where any word could break inside (`anywhere`) and a
  narrow column broke ordinary words mid-word. Every page's sheet changes by this one rule. The design check holds it
  on every board's own page, in each look at 320, 390 and 1280 (row 10), with a control.
- A repository board whose request for its latest release fails (an error, a rate limit, a refusal) says so on the
  build's line, and the board is drawn without the release; it drew none and said nothing. No release yet (404) is
  still said by nothing, as before.
- A build's note names the portal file once: the two lines a preview says when it was given no index ("N boards read
  the network's index…", "opening: reads counts…") named the file themselves, and the build named it again
  ("note: portals/x.yaml: portals/x.yaml: …").
- A collections board records as drawn, for the rule that a record has one answer on every board, only what it draws
  once its subjects and limit have trimmed it, as a notes board already did up to its limit. A note it passed and
  trimmed away no longer starts a second drawing when another board refuses it.
- The line that counts where a file still holds its starter's words leaves out the words of a board the page does not
  draw: a standing board with no `data/development.yaml` is left out, and its heading, lead and lines were counted.
- The README says only this package's own sample, known by its sha256, skips the 14-day rule; a snapshot marked
  `sample: true` by hand is held to it, in a preview too.
- `docs/GATE.md` is rewritten claim by claim against the code (swarm A2's reading): it says what 0.4.1 does, each claim
  with the file that holds it, and what the design still wants under "Not yet".
- The Hub's test suite gives every hook the same limit as every test (30 s, or `ADMIN_TEST_TIMEOUT_MS`); hooks had
  vitest's own 10 s, and two (federation/n2-acceptance's closing of its servers, agents-review's clean-up) ran out on a
  loaded runner while their tests passed.
- The Hub's build of a page in one of the six looks is made in memory, as the command's is: the engine's `buildSite`,
  `engineWriter` and `wearLook` write into a folder (`memoryFolder`, exported by `@org-os/portals/site`) and never to
  disk, and the Hub writes the whole build into the fresh folder its gate reads. `build.ts`, `site.ts` and `look.ts`
  leave the list of modules that write files (Changed for callers, above).
- `portals tile` always needs `--names` (Changed for callers, above), and its lines say how many names its pages were
  checked against, as a build's do.
- A line of the build says a board by its place in the file (`board 2: 1 of its 4 notes is not drawn…`), never its
  heading: a heading is free text and can hold the words a names list keeps off the page; a label no note carries is said
  by its number under `labels`, never its slug or its words; so are the lines for a board drawn only in a preview, one
  that reads files the build does not hold, one left out for want of an index, one with nothing to show, and the count
  of notes kept out for an amount. A 'Not read' line, and a reader's own problem it passes on, names the
  account's server only when that name passed the core's host rule, and no control character; otherwise it says
  `its server`.

Known, not changed:

- The matcher does not fold look-alike letters from another alphabet: a listed name written with a Cyrillic or Greek
  letter that looks like a Latin one is not found.

### The portals engine 0.4.0: one matcher, one gate (LD-2026-084)

- One matcher (the show rule 0.2.0's `nameFinder`): the title rule, the item rule and the page check ask the same
  function, so they cannot disagree. A name is found with its words apart, joined, run together or in either order,
  accents folded, entities read and percent-decoded; the page check is as strict as the title rule. A names file takes
  lines `never: <word>`, words that must never show; the build line counts them beside the names.
- The item rule: every string an item carries, drawn or not, is asked, for every item of a board that reads words
  people wrote, not only notes; one record has one answer on every board (by its record's address), and an item left
  out is counted, never named.
- Side by side: two items, each passing, drawn one after the other so that together they make a listed name. Each round
  leaves out the later of every pair, the page is drawn again (at most three rounds), and the build line counts what it
  left out. With no pair to blame the page is refused as before, saying where; still refused after three rounds, the
  build says it is a fault of the rule.
- One gate where files are written: the command builds in memory and reads every file it can decode (the page, its
  boards' pages, the well-known file, the headers) before any is written, but what the package ships, by hash; a refused
  build writes nothing and leaves `<out>` as it was. An `<out>/site` already there is refused, never replaced (the Hub:
  an `out` already there and not empty, as before, in a new sentence). `portals tile --names` gates what it packs and
  its record. Every Hub build, its GitHub Pages stage and its `portal tile` pass the same gate; the Hub's tile always
  gates, against `--names` or the instance's people file, and is refused with neither.
- `wouldHoldBack(file, given)`, in the browser entry: what a build would hold back, asked before building, so a website
  keeps no copy of which sources need what; the core's refusal without a names list is the same answer (a test holds it).
- A test lists the modules of the build path that still write a file, each with its reason; a new writer fails it.
- A refusal names the entry of the list that holds what it met, never its words: the names file's line (`(the list's
  line 4)`), the people file's place in the Hub (`(the people file's entry 2)`). Whoever a page is meant to name, the
  group included, stays off the list: the command's file has no line that allows a name.
- A board's line counts what its own check refused; a record left out on it because another board's check refused it is
  said once for the whole page ("N records are not drawn on a board whose own check passed them"), never in a board's line.
- The gate refuses a set holding a path that is absolute, has a `..` part or is empty, before anything is read or written.
- The build line says how many files the names check did not read, not being text and not shipped by the package (a
  picture, words in another encoding): the command's and the Hub's (its build reports `notText`, its script says it).
- One departure, accepted: the Hub's build of a look (`build.ts`, `site.ts`, `look.ts`) still writes its files, into the
  fresh folder the Hub's gate reads before the one move; building it in memory is 0.4.1's first item.
- A name and an @handle are now looked for in every file of the build, not only in what a note shows (the README said
  "not yet in the rest of the page"; it no longer does).
- Changed, in the Hub: an instance with no people file (kms.yaml `portal.people`) no longer builds, for anything that
  leaves the Hub (a public build, the GitHub Pages stage and its dry run, the screen's Build), a page that draws words
  people wrote (an account's, the index's, a library's, the certified record's or the shelves' notes and records, a
  calendar, co-fund, a repository's releases): it is refused in the portals command's sentence, before anything is
  read. An empty people file is a list. A preview draws as before and says on screen that nothing on it was checked for
  names.
- Fixed: a record the notes board's limit drops is no longer counted as not drawn because another board refused it,
  and no longer makes the page be drawn again: the count a page prints is of what it would have drawn.
- Fixed: a link is never carried into a build or what is published from it. The page's mark and share picture are
  taken as the bytes of a file inside the group's own repository, refused in their place when they lead out of it, and
  a build folder holding a link is refused, naming its path.
- Fixed, in the Hub: a word the portal file says must never show (`names.deny`), with its allowances, is looked for in
  every file of the build, not only in the page and its model: a build holding it anywhere is refused, naming the file.
- Fixed, in every version of the engine until now (0.3.0 on): the list of who asked to be left off (`--leave-off`) was
  applied only through `--index`, so a build given the list and no index drew the groups on it. The list is now one
  judge, with or without an index, on every read list item (its address and where it came from), every shelf note (its
  address and its account) and a runs board's read items beside it; in the command, the page made in memory and the Hub.
- Changed: a public build of a page that draws groups read from their pages (a list's read items, a shelf's notes, a runs
  board's read items beside it) is refused without a leave-off list, nothing written; an empty list is a list, saying
  nobody has asked. A preview is built as before. A wall built with no audience said is for anyone, and is refused the
  same way (swarm C1, F1); the Hub's wall routes, mounted with a list and no way to open one, hand the list on (F2).
- Changed: a build handed a leave-off list beside an index that did not apply it (a page made in memory can be) is
  refused in one sentence, a preview too: the list given reaches only what the page's file holds, and the index's own
  groups are left off only by the index that applied it. A snapshot opened with no list, for a build given none, is as
  it was; the command and the Hub always open the index with the list they are given.

### The portals engine 0.3.2: a page hosted below a domain's root is drawn

- Fixed, in every version of the engine until now (0.1.0, 0.1.1, 0.2.0, 0.3.0, 0.3.1): a page hosted below a domain's
  root (an address with a path, such as `https://group.example/commons` or a GitHub project page) was drawn with no
  styles, since it asked for its sheets from the domain's root (`/assets/…`) and its sheets asked for their fonts the
  same way. A page now names its sheets, its icon and its script from its own folder (`assets/…`), and the sheet a build
  writes names its fonts beside it; the look's sheet keeps only the rules of the fonts the page ships. The package's own
  sheets are unchanged (the Hub's app and its live preview read them). A page's bytes change here, every one of them:
  each address, each sheet, and so each sheet's version.
- The one absolute address a page names is its share picture: `og:image` (with `og:url`) from the address the file
  says it is published at, kept, and left out where it names none (a root-relative one was wrong everywhere). Only the
  Hub writes a share picture.
- In the Hub: the GitHub Pages stage makes every address of what it would push work from any folder, as the Hub's
  Build did alone before (moved there from the screen build), so a page in one of the Hub's own skins is drawn at a
  project page too; over a page the engine wrote it changes nothing (a test holds it byte for byte).
- Checks: every starter, built with an address that has a path, names nothing from the root and every address it names
  is a file beside it; drawn in Chrome at `/commons/` and at a root, every file it asks for is there and it is drawn in
  its look's font (red on 0.3.1: three sheets not found, the page in Times).

### The portals engine 0.3.1: what the first real use found

- A note is left out by one rule over all of it a page shows of another's words: its title, the words beside it and its
  links (its own, its card's and its card's source), each read as the page check reads them, and the build counts what
  it leaves out, never naming it. Before, the title rule read the title alone, so a note whose link held a listed name
  refused the whole page, and a group cannot change the addresses of its notes.
- A page refused for a name on the list says which file (`site/portal.html`, `site/board-2.html`), in which kind of place
  (its words, links, other attributes) and how many of each; never the name. The page check is handed the file's name.
- A library's own notes can be grouped by subject: `library: { own: true, subjects: N, limit: M }` on a collections board
  draws the N subjects with most notes, M of each. A note's subjects are its `domain`, a list or a string read as a list
  of one, so a note sits in each of them. A public build reads a subject from the published copy only; a preview may
  read it from the note's own record. Without `subjects` the board is what it was.
- In one of the six looks, such a board draws each subject as one tile, its name and how many notes, that opens the
  subject's own page (`board-N-M.html`): all of its notes, under every rule of the page. Its switch offers the tiles and
  the table. Other boards that group by subject are drawn as they were.
- A board may say `preview: true`: it is drawn only in a preview, and a public build leaves it out before reading it,
  and says so. The collection starter carries one: the instance's own library by subject (`--repo`), so a collection
  can be seen before its notes are published from an account; its public build still reads what is published.
- A needs board reads the account's needs by a word, `reads: needs`; the engine knows the type it names, so a group's
  public file never holds a working type name. A file that already says `collection:` still reads. The group starter
  writes the word.
- A preview is marked on screen: the first thing on its page is a short note, "A preview", saying it is not published
  (its words are in the word list). A public build's page has no mark, and its other files are unchanged.
- The line `portals new` prints builds a preview for every starter, and says that the public build is the same line
  without `--preview`.
- From the Catalunya pilot on 0.3.1 (four faults in its own new code): a subject's own page draws its notes as the
  library's table does, never as updates; a subject's tile shows its first notes, up to the board's limit; a subject is
  drawn by its label where the portal file gives one (`labels: { slug: Label }` on the own-library source, a label no
  note carries said, not refused), else its slug tidied, hyphens as spaces and its first letter raised; in a preview, a
  board that needs an index the build was not given is left out and said, with how many and why (a public build still
  refuses), so the collection starter's printed line no longer needs `--index`.
- The published README says where a library's own notes are read from (`data/kb/` and `public/api/`) and which command
  writes `public/api/` (`org-os-kms publish --apply`).
- From two second reads of 0.3.1 (swarm U and V): one name matcher. The note rule asks the page check's own matcher of
  each part of a note, so every form the page check finds (words apart, hyphenated, run together as an address slug
  writes them) is found first, and a link is read percent-decoded as well; it reads the names a note is drawn under and
  its record's own addresses, drawn or not, so a note gets one answer on every board. A subject or label holding a listed
  name, or made only of separators, is left out and counted. The library's table shows every subject of a note, as
  its tiles count them; subjects with as many notes are ordered by a fixed comparison, never the machine's locale. A
  board drawn only in a preview is no written source of a public build. A subject board takes `variant: table`, or
  refuses another variant in a sentence. A portal file that names no subjects builds the page and json 0.3.0 built
  (held by a test with 0.3.0's sha256).
- Fixed: a library's own board page (`board-N.html`, a board with `page: true` reading `library: { own: true }`) drew
  every note as an update ("posted an update", its title in a second column); it draws them as the library's table
  does, title, subject, kind, when. The one byte difference from 0.3.0 for a file that names no subjects.
- In the Hub: a subject's page staged for GitHub Pages leads back to `index.html` (its link went to `portal.html`, a
  404 there), and every page's way back lands on its board's anchor; the Hub's preview opens a subject's page; a page the
  Hub refuses for a name says which file and which kind of place, as the command does.
- From the Catalunya pilot on the newest 0.3.1 (two faults in its tiles, seen on the drawn page): a subject's tile
  shows its name, first and largest, whole, and lists its own first notes, at most the board's limit (it listed every
  note carrying the subject); the tile is square at least and grows to hold them, nothing cut, in every look at a narrow
  and a wide width (a check in Chrome looks at the drawn page). A subject's own page leaves out a column none of its
  notes fills (whose, when).
- Every page with a look ships a `wall.css` changed by one block, three rules that only a subject's tile wears, and so
  names a new version of it: no page that exists today is drawn differently.
- A preview without an index leaves its index boards out only where the command or the in-memory build ask for it; the
  Hub keeps its refusal, so nothing the Hub answers changes.
- The published README: a build without names is refused before any account is read and before any board reads a
  record, the `--index` and `--leave-off` files given being opened first; the build's count line says
  how many names were left out only when any were; the refusal without a names list also covers `opening: reads` and a
  file whose own shelves hold notes; an @handle is looked for in what a note shows, not yet in the rest of the page; a
  browser builds no members' portal and leaves out the boards that read an instance's own files. Where the network's
  index is made is said in one sentence, the same in the README and in the refusal (`npm run index:rebuild`, then
  `npm run index:snapshot`, at the portals repository's root).

### The portals engine: a publish with the address alone

- A portal's file may give `publish: { url: https://… }` with no target: the page is the group's to host at that address,
  on any static host. `publication:` is taken beside either form, and is still refused with no `publish` at all. With
  `target: github-pages` the repository is required as before, and a repository with no target is refused.
- `portals publish --dry-run` of such a file says that the page is the group's to host there and that nothing is sent
  anywhere, then the record; `portals publish` refuses it with that sentence. Both sentences are entries of the words list.
- A page's address is kept in one form, the host in lowercase, no default port and no trailing slash, as standard.site
  asks; the publication record, the well-known place, the command's sentences and the Hub's GitHub Pages manifest all
  use it. `publish.url` is refused, in a sentence each, with a query, a fragment, a login, a `.` or `..` segment, an empty
  segment (a doubled slash), or a file name at its end such as `index.html`: the folder's address is what is given.
- standard.site looks for a publication's address at its domain's root, with the page's path appended when the page has
  one. So a public static build of a file that keeps its `publication` writes `/.well-known/site.standard.publication`,
  holding that address, with one `_headers` block that has it said as plain text, only when the page's address is its
  domain's root. For an address with a path, such as a GitHub project page, the build writes none and says the exact
  address it must be served at instead, outside the build, by whoever holds the domain's root; `portals publish
  --dry-run` says it too. `portals build`, the page made in memory and the Hub's static public build of a page in one of
  the six looks follow the same rule. A preview, a members' build or a build that is not static never carries the file.
  No page built before has a `publication`, so none changes.
- A public build of a page with a board that draws notes or records people wrote (an account's, the index's, a library's,
  the certified record's or the shelves', and `opening: reads`) is refused without a names list, before anything is
  read, as the README said; an empty list is a list. The check is in the shared core, so `portals build`, the page made
  in memory and the browser agree. Until now a page whose board read no note that day was built without one.
- The words somebody else wrote are checked as notes are: a calendar's events, co-fund's calls and pools and a
  repository's releases join the sources a page draws only with a names list. A page made in memory or in a browser
  that draws any of them is refused without a page check too, as it is without names: no silent empty check.
- The names count line says how many names were looked for and, as a name of one word is not, how many were left out.
- A page's address is read as a browser reads it: a backslash, an address that does not parse (a port that is not one),
  a host ending in a dot, or an address a browser writes otherwise (an accented path, a host not in ASCII, an empty
  port) is refused, the last with its one form to write; a host in capitals, `:443` and trailing slashes are accepted
  and kept in the one form. A file name at its end is found in that form, so `…/index.html/` is refused too. A file
  name is one of twelve endings (`.html`, `.htm`, `.xhtml`, `.php`, `.asp`, `.aspx`, `.jsp`, `.json`, `.xml`, `.txt`,
  `.md`, `.pdf`); any other dotted last segment is read as a folder, so a repository named after a domain
  (`owner.github.io/my.site`) is taken.
- The Hub's GitHub Pages step reads a host by its name: a port is refused, an owner's site is one label before
  `github.io` (`a.b.github.io` and `github.io` itself are refused), and a doubled slash is never read as one.
- A refused build is said truly: one refused before it writes leaves nothing, one refused on a board's own page, after
  the page is written, can leave a partly written `<out>/site/`, to be emptied before building again.
- The Hub's GitHub Pages step refuses a file whose publish is an address alone in the engine's sentence, and follows the
  same rule: the file leaves with the pages only for an address that is its domain's root, and the manifest says where
  it must be served otherwise.
- The Hub's GitHub Pages step refuses an address on an own domain with a path (GitHub serves an own domain at its root:
  the domain's address is given), and a github.io address that is neither `<owner>.github.io` nor
  `<owner>.github.io/<repository>`.

### The portals engine in a browser

- A page can be drawn, and its files made, in a browser, from the published package: `@org-os/portals/browser`. Nothing it
  reaches imports a Node module or uses a Node global, and a test walks every import to hold that.
- It reads an account through a reader of its own over the page's fetch: https only, a host name and never an address
  nor a name no public host has, no redirect followed, no credentials, ten seconds, and the size cap read off the stream,
  with the same limits and sentences as the core's. A browser cannot ask what a name resolves to, so a public name whose
  address is a private one is asked all the same; the command and the Hub still refuse it.
- `buildInMemory` makes the same files `portals build` writes, as bytes, byte for byte: a test builds the same invented
  pages both ways and compares each file's sha256. A board that reads an org-os folder's own files is left out of a page
  made in a browser, and said.
- The starters, the stylesheets, the globe, the fonts and their licences are exported by their own paths, and a starter
  is filled in a browser as `portals new` fills it.
- A static build carries each kept font's licence text beside it.
- The sentence said when a preview is built from an account with no organisation profile is an entry of the words list.
- `portals new` prints the `leave_off` sentence for a collection as it does for a network.

### The portals engine: a command of its own

- A group can build its page without the Hub: `portals new`, `portals build`, `portals tile` and `portals publish
  --dry-run` (the engine's `bin/portals.ts`). A build draws one of the six looks as plain static files, the public view
  only; the Hub's own themes and members' portals are refused with a sentence. A preview says so to robots.
- `--names <file>` hands the build a group's own list of names and handles: every note's title and every page is checked
  against it, nothing of it is written or said, and the build line says how many names it was checked against. A page
  that draws notes is not built without one.
- A page in one of the six looks now carries its own two sheets, `page.css` and `portal.css`, with their fonts, and no
  stylesheet of the Hub's app; the Hub builds such a page the same way. The page itself is unchanged, to the pixel.
- The command reads an account through the shared AT Proto core's guarded reader, as the Hub does.
- After `portals new`, the command prints the build line for that page, and that line, run as printed in the same folder,
  writes a page or says in one sentence what is still missing. Library builds with nothing else; collection and network
  name `--index` (network also `--leave-off`); a group drawn from its account builds with `--preview`, and a public build
  says it needs the organisation's profile record on the account. Project, and a group with no account, are refused by
  `new` without `--repo <an org-os instance>`. A standing board whose folder holds no `data/development.yaml` is left out
  of the page, and said, where the build stopped. The starters' first lines name the `portals` command.

## [0.8.0] — 2026-12-16

### Upgrading from 0.7.x

For a group that runs a library today. 0.8.0 also carries 0.7.7, which was never tagged on its own.

- **Two installs after pulling.** Run `npm ci --prefix packages/portals && npm ci --prefix packages/admin` once. Until then the Hub does not build, and it says which of the two is missing. The Hub's image does both itself.
- **A library now publishes only the fields its schemas declare.** Before the next publish, run `org-os-kms publish --dry` and read `dropped`, `withheld` and `canonGate`: they are counts and reasons, never values. A field of your own that no schema declares stops going out; to keep it, declare it in your pack's schema.
- **A source card that blocks now blocks for certain.** A card marked internal-only, or high risk, or with any `public_use` that does not go out, keeps its entries home. Where the framework cannot tell which entries sit under such a card, the whole selection is refused, and the refusal names the card. Decide the card's `public_use` and run the dry run again.
- **"OK with caveat" needs its caveat written.** Without one the note still goes out and is counted, and a portal's page says "caveat not yet written"; with `publish.require_caveat: true` it stays home.
- **Not in this release:** publishing the new record types to an account, and the portals engine as a package of its own. The engine ships inside org-os, at `packages/portals`, unpublished.

### What a library publishes

**Changed. This changes what is published**

- **A field is published only when its schema declares it.** It used to be the other way round: a short list of private fields stayed home and every other field went out. The rule is one, for records on an
  account, the static files, the pages and the Standard.site documents, and for what is read from a peer. The private fields stay home whatever a schema or a setting says. A block goes out cut to its
  declared fields; a list of blocks never does.
- **About 30 optional fields are declared** so that what libraries publish today keeps going out, `caveat`, `provenance`, `tags`, `updated`, `description` and an organisation's `links`, `place` (as written, never
  coordinates) and `membership` (a count and the criteria, never who) among them. The lexicons only gain optional fields. A field a library names in its own Standard.site settings passes too.
- **A steward is published only when it names an organisation that goes out too, or a role listed under `publish.stewards`.** A source system whose steward cannot go out is withheld, with the reason.
- **"OK with caveat" with no caveat written is published and counted.** `publish.require_caveat: true` withholds such an entry instead. How a portal shows it is under *A page from one account*.
- **The publish report names each field left out, with a count**, and never a value.
- **Each peer is read from the host its own account names.** A pull therefore tells the PLC directory, or the peer's own web host, which accounts this library follows; `resolve: false` on the connector reads every
  peer from its `pds`, as before. Requests have a deadline, a listing that repeats itself ends, and only records of the account asked for are taken.
- The rule for what a page may show is one package, `packages/show-rule`; what a portal is made of begins to move to `packages/portals`. No page changes by it.
- **A source card, or an entry, whose `public_use` is not one that goes out now keeps its entries home, whatever the value.** Until now a library with source cards refused two values by name, `raw-lead` and
  `internal-only`, so a card marked `requires-community-consent`, `requires-domain-review` or `not-public-yet` cleared everything it claims. `publish: true` on an entry does not go past this.
- **A source card that blocks by its own mark (internal-only, high risk) is control data even when it names only a web address.** Where the framework cannot tell which entries sit under it, the
  whole selection is refused and the card is named. A card with no `public_use`, a peer's or a garden's own, decides nothing, as before.
- **A library with no account follows the same two rules as one with an account.** A source system whose steward cannot go out, and, with `publish.require_caveat: true`, a note with no caveat written, are left
  out of the public files too. The publish report names them with the reason, and gives the fields left out and the caveats not written as counts.
- **A person is never published as a steward**, even when listed under `publish.stewards`: where `kms.yaml` names a people file (`portal.people`), stewards are compared with the people in it. When that file
  is not there or cannot be read, publishing stops and says why, as a portal's build already does. Closing is not stopped.

**Fixed**

- `.well-known/knowledge.json` listed a source system's steward as written. It now follows the rule above, and so do the lines an instance wrote in its own file.
- Reading a stranger's address connects to the address that was checked, so a name cannot point elsewhere between the check and the read.
- The older portal refuses a model that holds any of the private fields.

**Upgrading**

- **Run `org-os-kms publish --dry` before the next publish and read `dropped`, `withheld` and `canonGate`.** A field of your own that no schema declares stops going out, and the next publish
  with `--apply` updates the records that held it: to keep one, declare it in your pack's schema. If entries are now kept home by a source card, decide the card's `public_use`; if they were
  published before, the next publish takes them down.
- A steward that is a role has to be listed: `publish: { stewards: ["Field steward"] }`.
- A machine that publishes a library whose `kms.yaml` names a people file needs that file. A build server that has never had it stops until it does, or until the line is taken out.

### A library vendors the shared AT Proto core with kms

kms now reads other accounts through `packages/atproto-core`, the one guarded reader kms and the Hub share (every
address a host resolves to must be public, a deadline, a size cap, no redirect). What a library vendors is one list,
`packages/admin/lib/library-packages.mjs`: `toolkit-framework`, `org-os-kms`, `atproto-core`, `org-os-federation-map`.
A new library gets all four. **A library made before this needs `packages/atproto-core` at its next kms update**;
until then the Hub reads it with its own kms and says "packages/atproto-core is missing: update the vendored
packages" instead of failing to load.

### The library with no terminal, a group's agent, and finished articles

**Added**

- **A library gets what it needs when it is opened.** The packages its knowledge system imports are copied from the Hub's own: no network, no script, nothing replaced.
- **Close and publish have a screen, and it never sends.** It shows what would go out, note by note, and what stays home and why. One button closes, commits exactly what closing changed and writes
  the public files into one folder, kept out of git; a download holds exactly those files. Where no address is set it asks for one. Publishing and the address are a person's to press.
- **Asking for drafts has one button, and the Hub may start the group's agent** (macOS only, never on a hosted Hub). A member chooses the program on their own machine and starts it with a click. The system
  keeps it to a folder of its own; it stops when told, with the Hub, or after 30 minutes. Only plain drafts come back, unreviewed and not public, and a person takes them in. **It reaches its own maker over
  the network**, and the page says so before the click. No run is offered where a password for the group's account is set.
- **A group's finished articles as plain files a commons can read**: `org-os-kms articles --out <folder>`, called by the site's own build. Title, summary, subject and address go out, with an article's own
  licence where it states one; the text stays on the site. What is reviewed or drafted with AI is only what the group's `articles.yaml` says. **Authors' names go out only where that file says
  `authors: as-written`, and only in these files**, never on a record, a document or a page. A library's Standard.site settings that name `authors` are refused, and the publish report says so.
- **An agent can look up a title before it stores** (`ingest find-title`), and `ingest store` says what it did with each object, by name where one took a key of its own or was merged.
- **An accepted work order not yet stored can be amended** (`ingest amend`), with who, why and when kept in the order.

**Changed**

- **`kms.yaml` is written only where a caller names it**: from the Publish page, for the address, and by a person's own save of the whole file. Every other write of the Hub's refuses it.
- **Other words take the review of an agent's note**, by a person's hand too: who reviewed it and the day go with the old words, and it is said before anything is saved. A proposal says it in its own changes,
  so an approval given before does not count for it; one opened before this must be revised by its author before it can be ratified.
- **What takes a note back is applied at once**; what was said beside it waits.
- **`ingest accept` refuses an order with no record of what was left out**: `excluded.yaml` in the order, an empty list included, or the comment block the ingest skill already asks for.
- **The Hub builds an open proposal's page, a visit never does.** It builds every open one when it starts, which **runs the repository's hooks then, with nobody asking**. With writes off it builds none and
  runs no hook.
- A closed proposal's page draws what landed, or its branch only while that still holds what was proposed.
- **One list of who asked not to be shown** for everything of a Hub that reads the network, asked at each reading. A list that is there and cannot be read shows nobody.
- An article or a note an agent drafted is dated by its review only where it is one: the public copy no longer carries an earlier day.

**Fixed**

- A Hub says it has started only once it hears every file it watches.
- The commons table's Maturity column says of an agent's note what its mark says.

**Upgrading**

- An agent or a script that calls `ingest accept` must leave the record of what it left out.
- A repository whose hooks are slow or have side effects runs them when its Hub starts, once for each open proposal.

### Opening a library from the launcher

**Added**

- **The launcher's Create offers a knowledge library**: none, a plain one, one with needs and offers, or one with places. Every package the Hub reads the library with comes along, and a new
  library can be read before anything is installed in it.
- **Whoever creates a library can claim its handle with no terminal.** Its first commit is in the name and address the person gave, and the review screen says so before anything is made. An
  address that git does not use here is refused first.

**Changed**

- **Public files carry the address they are really served at.** The wizard asks for it, and it may wait. Without an https address of a public host no public file is written, and where there is no
  account to publish to no id is minted.

**Upgrading**

- A library whose `publish.base_url` is plain http or loopback can no longer write its public files. Set the address they are served at.

### The library: closing that only plans, the review sitting, and loading from the Hub

**Added**

- **A review sitting**: one answer per note, on the text that was read, none ticked beforehand. A lane for reviewed notes.
- **Loading from the Hub**: files are added on this machine, out of git; an agent's drafts are taken in raw, unreviewed and not public.
- **`publish.unreviewed: marked`** (set in new libraries): a note nobody reviewed is shown only when it says so.

**Changed**

- **Closing only plans what it would publish.** It reaches no network and writes no public file.
- **Only the answer Reviewed makes a note say reviewed**, and of the answers only it sets `last_reviewed`. Putting forward changes a note's public use and nothing else, and the answer stays in the library's record.
- **No answer clears the AI mark, Reviewed included**, in the Hub or by the framework's own `promote`. A note an agent drafted is reviewed when it has a review's maturity, who reviewed it, and the day; only a review writes the day. The name stays in the library: public copies and readers go by the day.
  Such a note says "its record says reviewed and drafted with AI"; without who or day it says unreviewed. A note without the mark is reviewed by its maturity, as before.
- **A connector, a draft or a peer's copy brings no review.** Where an origin changes the words, the review goes with them and the mark stays.
- **"Traced to its source" needs a link other people can open**, in a library that marks; without one it goes out as a draft, marked unreviewed. A note marked high risk does not go out unreviewed there, and is put forward in none.
- **Put forward shows what would go out**, field by field, before anything is pressed.
- **What a waiting change says of a note is said of the words that were read.** An answer (the maturity, where it now is, who says so, the day), a public use, high risk cleared, or the publish flag: if the note's words changed on the trunk meanwhile, the change is stale, and *Keep mine* refuses to put it on the new ones, in the tray and in a proposal. All of these are stale too when where the note stands moved; *Keep mine* then keeps an answer and refuses the others. An answer goes or stays whole: *Take theirs* keeps nobody's name under an answer they gave up. **What takes a note back is never held up by words that moved, or by where the note stands** (out of public use, held, deprecated where that lets nothing out and makes nothing count as reviewed, high risk set, a draft over a review). Where its own field moved it is a conflict, as before, and *Keep mine* carries it. In a proposal any change of the record asks for a replay, as before, and *Keep mine* carries it. One exception: a withdrawal in the same waiting change as something wider, or an answer that says more (a public use and then *held*), waits for a press; *Take theirs* keeps the withdrawal and gives up the rest.
- **A member that is not a person (an agent, an organization, a role) makes no agent's note more reviewed.** An answer, high risk cleared, the publish flag and the AI mark cleared are refused to it at every door, in every build and ratify too. Where it changes the words of a note a person answered, the answer goes with them, whole, and is shown going before anybody presses, save to one who approved before a replay. What takes a note back stays open to it; who may widen a public use is the group's own rule, as before.

**Fixed**

- What the Hub writes is what kms reads: a plain date or number in any field was read differently by kms, and one review's day written so made it refuse the whole plan of a library with an account.
- The review page scrolled into nothing, an entry did not show its lead, and the library's own card was in the review queue.
- A library whose account changed is refused in a sentence before anything is planned, written or sent, a dry run included; until now its unchanged notes were
  skipped as already published and nobody was told. A record already split over two accounts is refused too. Closing is not stopped by it and says why.
- **One address rule** for the knowledge system, the launcher and the network's reader.

**Upgrading**

- A library made before this shows what it showed until its owners turn `publish.unreviewed` on.
- A `publish.base_url` with a port, or a name ending in .lan, .home, .test or .arpa, is refused at publish; so is one whose last part does not start with a letter.
- A library whose account changed must be moved by hand: the sentence says how.
- The name of a file a library was loaded from, and a path from someone's machine, go out on no surface and in no commit message. What a note says is not cut, and `data/kb` still holds the path: keep the library's repository private.
- An agent's note said to be reviewed with no name or no day reads as unreviewed, in every library. Marks cleared by an earlier release do not come back, and nothing tells those notes apart.
- A Hub pointed at the keeper's database with no leave-off list shows nothing of it. A snapshot over 14 days shows nobody.
- Not covered by the rule on words that moved: `claim_status` and `consent_atproto` (only where `publish.claims` is on), the AI mark cleared by hand, and a change of the note between the review page's last reading and the answer being put in the tray (one request).
- Still so: a person can clear the AI mark or set a maturity, a name or a day by hand, on a note's page; a date written plain by hand is a date to kms; closing copies notes into `data/*.yaml`. In the Hub, the entry page's Fields list and the lane's heading show the record's own word; the lane and the head beside them say both.
- A member is known by the roster: an agent working under a person's git address, or in a person's own browser session, is that person to the Hub; a member with no kind is a person; an agent whose rules let it write `data/members.yaml` could make itself one; a proposal whose agent is no longer a member is taken for a person's.
- The framework's own `review promote`, and a hand edit of `data/kb` in a clone, ask nobody.
- A note without the AI mark is as before: an agent may say reviewed of it, and its words leave a person's review on it.

### The window on the network

**Added**

- **The network as one organisation sees it**, read from a network index, for members, read-only: the Network page, Across groups, a subject's collection with the lines between the group's notes and
  others', and an entry's. The page says how old the reading is.
- **Putting a note forward** asks the group to publish it, through the Hub's own proposals.
- **Another group's note can be connected** into the group's own view, in the group's own files.

**Changed**

- The tray refuses an edit that adds a breach of the review rules: an agent's draft marked reviewed, or a raw note put to a reviewed use. A note already in breach can be put right.
- A "collection" is one subject read across libraries. The window's files and code still say shelf.

### Portals

**Added**

- **A portal from a file in the group's repository** (`portals/<name>.yaml`), in two shapes. Built from the group's own public records, with a members' view and a public one.
- **The first shape** draws an instance's own records (the network-map pack) or a knowledge commons: projects, proposals, organisations, the map, and **people, each only with their own yes** in the
  private people file; `people: none` draws none. In the Hub, `/portal` draws it, and `/portal?view=members` for members. A Hub without the pack draws the sample page, and says so, as before.
- **`GET /api/portal` is open to anyone** who can reach the Hub, signed in or not: the public model, what kms gives the public and what is confirmed. Without the pack it answers `{ "configured": false }`.
  `/api/portal/members` is refused to the public.
- **`npm run portal -- publish <name>` sends a first-shape portal to Cloudflare Pages**, with the wrangler login of whoever runs it. Only where the file has a `publish:` block and that view set to be
  published; `--dry-run` sends nothing. Unless `--audience public` is said it is the MEMBERS' view, behind a shared login. **Do not publish a members' view with this version**, and publish nothing from it until the release that changes it: its publish is being changed, and the change is not in it.
- **The second shape (`portal: 2`) is a wall of boards**: each has a source, a variant, a theme and a layer. Each item passes a membrane that admits a few named fields; the rest never leaves the source. Sources:
  lists, development, repository, portals, calendar, account, members' folder, funding (co-fund's records), the network index, Certified's groups and updates, a library's own files, and a group's own library. A wall is **never sent
  anywhere**: for a static host (GitHub Pages) there is a dry run only.
- **Public and members' builds.** In a public build a members' board is dropped before anything of it is read, and the public target refuses a members' build.
- **A wall that draws groups that did not ask to be on it** can be built and looked at, and the build says what it lacks; its dry run is refused without a page where a group asks (`leave_off`) and a build
  given the keeper's list. The page where a group asks is a plain https page: no email, phone or message app.
- **One rule for who asked to be left off**, the window's own file. With no list the keeper's database is not opened, and a Hub's wall says so in a sentence; a list that is not one is refused. A snapshot past 14 days shows
  nothing of it.
- An agent's note says both or unreviewed, never reviewed alone. On latest, notes and a library's tiles, a title that states an amount of money, where it can tell that it does, is drawn only on its own group's page, and the build says how many were kept out.
  Where a group is, only to about 10 km: a finer point is drawn as none.
- **The first shape and the AI mark.** Of a record an agent drafted, the public view asks, of every kind, a review's maturity, a real day that has come and who reviewed it. Each note in the public model's list that has something to say of its review says it, and an agent's note is never dated by its review.
- **The boards' look.** Each of the six themes has a light and a dark half (`mode:`), and each starter opens in its own. Collections opens on tiles, each with the face of its kind of note, and a tile opens a
  side panel; it can also be read as a table, narrowed by subject and kind with no script. The ties between groups are drawn as a constellation, and as a ledger on a phone. Each board says where it reads from, and
  some have a page of their own.
- **Beginning from another portal**: `npm run portal -- new <name> --from <portal file | page address>` takes its arrangement and none of its content. A public page says it is a portal and carries its arrangement.
- **A board can wait, or be shown locked** on a public page where it is the members'. A members' board may name the AT Proto space it will read; nothing reads it yet.
- **`--static`** builds a public wall as plain files, with no Function beside them.
- Starters (project, group, network, collection, library), the Hub's Portals page (it lists, previews and shows the dry run), six themes with their fonts and licences.

**Changed**

- The house map and the portal's page gained drawings the portals need (HouseMap, MapPlate, PortalPage); one width token (`--w-portal-board`) is new in the house skin, and its copy in kms follows.

**Upgrading**

- A file of the first shape is read strictly: an unknown key or value stops the build and names the file.
- `package.json` has one new script, `portal`, which runs the one in `packages/admin`. `tests/clone-manifest.txt` has one new line, for the new `docs/PORTALS.md`.
- `npm run portal -- build` makes the MEMBERS' site unless `--audience public` is said.
- Walls that read the network's index need `ORG_OS_NETWORK_LEAVE_OFF` (or `--leave-off`) when the index is the keeper's database.
- `npm run portal -- new` writes the file and does not commit it; the Hub's screen changes it once it is committed, and says so.
- A board of an account says "its own account" unless the portal's file lists that account under `test_accounts`.

### A page from one account

**Added**

- **A portal draws a group's knowledge from its own account, with no library on the machine that builds it.** A collections board may read `account: { did, subjects, limit }`: the largest subjects, the newest
  notes of each, and a table of every note it may show. A notes board may leave out `collection`, and is then the newest notes of every kind. At most 5,000 notes or 16 MB are read from one account; past that
  nothing is drawn and the build says so.
- `npm run portal -- new <name> --starter group --account <did>` writes such a page: what the group knows, what it reviewed lately and what it needs. A board the account has nothing for is left out.
- `portal publish <name> --dry-run` shows the record readers would find the portal by (`site.standard.publication`), as the group would write it to its own account. Nothing sends it.
  A portal's file may keep the record's address (`publication`), so that publishing again updates the same record.
- A note read from the group's own account leads to its page where its record names one (`commons_page`), and a resource to its address. The build says how many notes have no link.
- **Reading lists and datasets from the group's own account.** A links board with `reads: reading-lists` draws the group's Semble lists, flat, each item with its list's name; a cards board
  with `reads: datasets` draws its Matadisco records. A static build copies in a dataset's preview picture (png, jpeg, webp, gif or avif, up to 512 KB, never svg); the Hub's live page passes none on.
  A read stops at 1,000 records and says so. What the name check refuses is left out and counted in a build line that never repeats it.
- **`npm run portal -- tile <build folder> --out <empty folder> --name <name>`** writes a finished build's Web Tile into a folder. It publishes nothing and writes no record, and says each time
  that a tile's containment is complete only in Chromium.
- **A preview of a group whose account has no organisation's profile yet** takes the name from the portal's file, and says "no profile on the account yet". A public build still refuses it.

**Changed**

- **How a page shows a caveat.** A note whose caveat nobody has written has no mark on its tile; in a list, and in a table's row, it says "caveat not yet written", its board says once
  how many of its notes have none, and the note says it where it is opened. One whose caveat is written says "with a caveat" on a card, and the caveat itself is read in the record list. A caveat
  that says to ask first keeps the note off the page.

**Fixed**

- The Hub saves a portal that began from another page. It refused to, because it wrote the page's address under a word the reader does not know.

### The portals engine: an install of its own, and a page's language

**Added**

- **A portal file can say `lang: en` at its top.** The page's `lang` is then the file's, and its words are that language's. Only
  English has words yet: another language is refused by name, never drawn half in English. A file without `lang` draws the
  same page, byte for byte. The words a translation fills in, and where each shows, are listed in `packages/portals/WORDS.md`.

**Upgrading**

- A portal file that says `starter: shelf` says `starter: collection` now; nothing else in it changes.
- Run `npm ci --prefix packages/portals && npm ci --prefix packages/admin` once. Until then the Hub does not build, and it says which of the two is missing. Nothing a person sees changes.
- The Hub's image installs both itself.
- The Hub reaches every part of the engine by that name (`@org-os/portals/membrane`, `/model`, `/look`, `/globe`, `/place`, `/page/ties`, `/page/land`). The six files in `packages/admin` that only
  passed the engine on are gone: code that imported `server/portal/v2/membrane.ts`, `look.ts`, `globe.ts`, `place.ts` or `app/src/portal/wall/ties.ts`, `land.ts` imports the name instead.
- A portal's file is read by the engine (`@org-os/portals/shape`, `/write`, `/discover`, `/beginFrom`, `/config`, and the sources but an account's under `/sources/`). They moved out of
  `packages/admin/server/portal/v2/`; code that imported them there imports the name. `server/portal/config.ts` keeps the older portal's reader and still passes on `PORTALS_DIR` and
  `PortalConfigError`; `server/portal/v2/new.ts` still passes on `PortalExists`.
- The account source is the engine's too (`@org-os/portals/sources/account`), and is handed the reader it reads an account with (`AccountDeps.reader`): the engine reaches no network by itself.
  The Hub gives its own, `server/portal/v2/accountReader.ts`, the same `resolveDid` and `guardedJson` as before. Code that calls `readAccount` or `readAccountNotes` passes `reader`.
- The page is the engine's (`@org-os/portals/page/WallPage`) and is drawn to HTML by the engine's own React: `@org-os/portals/page/draw` gives `drawWall` and `drawBoard`, which the Hub's server
  and the static build call. The engine has its own top and heading, the same HTML; admin's two stay for the older portal only. The Hub's image checks its parts through tsx.
- **The engine runs the tests of what it holds.** Twelve of the Hub's portal tests moved to `packages/portals/tests/v2/`; the engine's
  `npm test` runs them with vitest after its own, and neither reaches beyond the machine.
- **A wall and the build of its site are the engine's** (`@org-os/portals/wall`, `@org-os/portals/build`). The engine is handed the
  two things it does not have: how to reach a group's own server, and the check that a note's title names nobody, which the Hub
  makes from its people file. Given no check, a page that draws notes is refused. The page and each board's page are drawn as before.
- **The shelf starter is called collection.** `npm run portal -- new <name> --starter collection` writes it; `--starter shelf`, and a portal file that says `starter: shelf`, are refused with a
  sentence naming collection. Its page's default headings read "Libraries in this collection" and "Put notes in this collection", and the Hub's New lists it as a collection. The starters and
  the code that writes them moved into the engine (`@org-os/portals/new`, `packages/portals/starters/`).
- Nothing to do for a portal file. Code that calls the engine directly: `admit`, `openIndex`, the readers and the page take
  the words a page is built in as a last, optional argument (`words`), English when it is left out; an index reader has
  `withWords`. What they gave without it is what they gave before.

### Merges, ratify and the consent page

**Fixed**

- **Giving up a merge no longer refuses a file nobody edited.** A file put back byte for byte, or only touched, in a later second was refused and the merge was left pending. Only a real edit is refused now.
- **A ratify that fails on a new file no longer stays stuck.** Each file is staged on its own.
- The Hub's list of git commands gains `update-index`, in one shape: it refreshes the index and changes no file.
- The consent page names the Hub it is for: the instance's own name, or its address where it has none. Every Hub's named one group's Hub.
- **Ratify always rebuilds what it merges from what was approved**, and, on a Hub that writes, an open proposal's page draws its diff from the same.
- **A title that states a sum is known by more of the ways a sum is written**: every sign and code of money, before or after a number, and the words about a large one. A title of more than 300 characters is not read, and is kept off other groups' pages.

**Known**

- Where a Hub's writes are off, an open proposal's page draws its branch.
- An open proposal's page says "being built" until the Hub has built it. One that can't be built is shown without a diff, with the reason.
- Not told of a title: a sum written out in words, and a token that is in no list.
- The build says of every title it keeps out that it "states an amount of money"; of one over 300 characters it cannot know that.

### The repository itself

- **The repository carries less of the maintainer's machine and person.** `USER.md` keeps the working
  preferences and drops the personal details. `graphify-out/cache/` is no longer committed (its stat index
  recorded absolute local paths); the graph itself still is. `sync-core.mjs` in the Cloudflare adapter
  takes the framework's path from `ORG_OS_REPO` only and says so when it is unset. The site's list of
  private repositories (`site/scripts/map-addresses.mjs`) holds hashes of their names, not the names.
  All of these stay in the repository's earlier history.

### Fixed

- `portal tile` packs a real build: a site's `_headers`, which every build writes, is left out of the tile and said,
  where the tile refused the whole build.

## [0.7.7] — 2026-11-26

**0.7.7 gives the network's records their real authority, `org.orgosnetwork`, and counts an instance's published address as its own.** The org-os network fixed its domain,
`orgosnetwork.org`, and the two record types move from the placeholder `example.orgosnetwork` to
`org.orgosnetwork.link` and `org.orgosnetwork.profile`. No record was ever written under the placeholder, because
publishing refused it on every live account, so nothing is migrated and an instance has nothing to do (*Upgrading*).

### Changed

- **The network's lexicon authority is `org.orgosnetwork`** (`packages/admin/lib/federation/links.mjs`,
  `NETWORK_AUTHORITY`). The link record is `org.orgosnetwork.link` and the profile `org.orgosnetwork.profile` (key
  `self`); both derive from the one constant. Nothing reads the old `example.orgosnetwork` collections: none was ever
  written on a live account.
- **Publish links is ready and held.** `orgosnetwork.org` is not registered yet, so nothing is written under its name:
  **Publish links** is not offered, and says why. One constant holds it (`NETWORK_NAME_HELD` in `links.mjs`), not a
  setting; a release turns it on once the domain is registered. Reading is not held. The publisher still refuses any
  `example.*` collection on a live account (ruling R10). When it is turned on, Publish links runs once every other gate
  holds: `identity.did`, the matching account in `kms.yaml`, `ATPROTO_APP_PASSWORD` in the server's environment,
  the PDS the DID's document names, a fresh **Check links**, and the operator's confirmation. Its refusal sentence for
  a placeholder now reads "The network's lexicon is a placeholder (example.*), …".

### Fixed

- **A hub that lists an instance by its published address lists it.** An instance's own addresses were its folder and
  its `origin` remote, so a hub whose files name it by its `identity.url` read as not listing it, and its card kept
  "their files don't list you" after a mutual link (`lib/federation/peers.mjs` `selfAddresses`,
  `server/federation/link-state.ts`). `identity.url` now counts when it is a public https URL, with or without its
  `/.well-known/federation.json`.

### Upgrading

- Nothing to do. No record exists under `example.orgosnetwork`, so there is nothing to move or withdraw, and
  `federation.yaml` and `kms.yaml` are unchanged. The first **Publish links** on a live account writes under
  `org.orgosnetwork`. Running federation between live accounts is still a separate go (`docs/FEDERATION.md`, *Before
  the live pilot*).
- The needs/offers pack's lexicons (`example.commons.need|offer`) are unchanged and still placeholders; `org-os-kms`
  still refuses them on a live account.

## [0.7.6] — 2026-11-26

**0.7.6 is the docs read against 0.7, and one fix in `org-os-kms publish`.** The public site now publishes the v2
docs with the newcomer and reference pages rewritten for 0.7 (the Hub, sign-in, hosting, the private store, federation
on atproto, kms 0.2.0). `org-os-kms publish` now runs the canon gate in an instance with no plane role whose knowledge
base holds canon control data, so a `draft` there is no longer published. No store or data migration; nothing to do on
upgrade unless such an instance relied on drafts going out (*Upgrading*).

### Added

- **The site's docs, v2.** The public site publishes the 46 pages listed in
  `site/src/data/docs-manifest.mjs`, each stamped with the commit it was last read against. The newcomer
  and reference pages were re-read against 0.7.5 for this release; the stamps say which commit each page stands on. `npm run drift` in `site/` names a page whose covered
  code has changed since. Tables scroll in a named region a keyboard reaches, no page scrolls sideways at
  375 or 320px (`npm run widths`), and a doc search index covers every page.

### Changed

- **The site follows the registry's `listed` flag everywhere.** An entry marked `listed: false` is off
  the federation list, out of both counts and, now, off the map, with whatever was reached only through
  it. The map carries no `url` or `repo` that is not `https`, that is a folder inside another repository,
  that is a private repository, or that is under a GitHub name nobody has registered
  (`site/scripts/map-addresses.mjs`); the build fails if one gets through.
- **The site no longer publishes the repository's `.well-known/` files.** They are the hand-written
  0.5 files, and the generator builds every address from the `daoURI`'s origin, so it cannot write them
  for a site served under a sub-path. The repository's `dao.json` now points at the raw files in
  `regen-coordination/org-os-template`, not at `organizational-os.github.io`: nobody has registered
  that GitHub name.
- **`generate-schemas.yml` installs `packages/admin`'s dependencies in the framework**, so the generator
  can run its schema check once `identity.daoURI` is set. An instance, which has no `packages/admin`,
  skips the step.

### Fixed

- **`org-os-kms publish` runs the canon gate in a canon-shaped instance with no plane role.**
  Such an instance published on the framework floor alone, so an entry with `maturity: draft` and
  `public_use: ok-with-caveat` was minted an id and written to `public/`. When its knowledge base
  holds canon control data (a source card that claims or holds corpus paths, or a public-use
  boundary), the selection (`selectPublic`, which `publish`, the steward's preview and kms-admin
  share) now also runs the gate `export` runs (`packages/org-os-kms/src/planes/canon-gate.mjs`),
  in every mode and before any id is minted, and `publish` reports `canonGate`. Malformed control
  data refuses the publish (`refused: 'canon-control-data'`). Canons and public planes are
  unchanged.
- **`npm run drift` in `site/` prints its whole report into a pipe.** `process.exit` cut it at the first
  64 KB.
- **`npm run verify` in `site/` prints its whole report into a pipe too.** Its output is written blocking, so
  a run that ends early no longer loses the lines a pipe had not yet taken (a site test read them and failed
  on a slow runner).

### Upgrading

- Nothing to migrate. An instance with no `planes` key in `kms.yaml` whose knowledge base holds a source card that
  claims or holds corpus paths, or a `public-use-boundary` record, now has the canon gate applied by `publish`: entries
  it published before as `maturity: draft` stay back, and malformed cards or boundaries refuse the publish
  (`refused: 'canon-control-data'`). Run `org-os-kms publish --dry` to see what changes before applying.

## [0.7.5] — 2026-11-25

**0.7.5 releases sign-in with a Bluesky or Certified account, and a network's node accounts (#36).** #36 merged just
before 0.7.4's release commit, so 0.7.4's code already carries it; 0.7.5 is the release that names it and says how to
take it. It is off on a hosted Hub until the operator sets its key, and nothing is ever written to anyone's account:
the sign-in asks for identity only (scope `atproto`). **The private store moves to schema 4 on first start: back it up
first** (*Upgrading*).

### Added

- **Sign in with a Bluesky or Certified account** (`packages/admin`, #36), beside the emailed link. An AT Proto OAuth
  round-trip, identity only, that ends in the same shared session cookie the emailed link issues:
  - Hosted, a confidential client (`HOUSE_ATPROTO_PRIVATE_JWK`, ES256), whose id is
    `https://<hub>/oauth/client-metadata.json`; locally on http, a loopback client.
  - Every round-trip starts by a click on a Hub page (`POST /api/session/atproto/start`, JSON); there is no GET start.
    A typed handle must be a handle, never an address. The callback checks the flow cookie of the browser that started
    it, and no token is kept after it.
  - A linked account signs in as its person, with their Roles. Anyone else comes in as a **Guest**: `sub guest:<did>`,
    `roles: []`, kept in its own table, which a Roles load never touches.
  - A member links or unlinks their own account (`/account-links`).
  - Certified's sign-in page can carry the Hub's colour (`HOUSE_ATPROTO_BRAND_COLOR`, `#rrggbb`) and its "Sign in with
    Atmosphere" button. A handle typed there comes to `/sign-in/atmosphere`, which only fills it in on the page the
    round-trip started from.
- **A network's node accounts** (#36). For an instance whose `data/kb/organization.yaml` lists local nodes:
  - A node adds or withdraws its own account by signing in with it (`/network-account`). It goes live at once when the
    account matches the node (a handle on the node's own website host, or one its record names), and otherwise waits
    for a steward. A person's linked account is never a node's, and an account holds one node.
  - Stewards see New (Remove) and Waiting (Confirm, Decline) at `/network-accounts`, and read the export
    (`GET /api/network/export`). A steward's removal sticks: the same account is then held for a steward.
  - Two public reads: `GET /api/network` (node, DID, handle, apps; nodes removed in the last 14 days) and
    `GET /api/network/nodes/:id`.
- **`/sign-out`**: ends the session and goes back to another of the org's sites (judged by the I6 return rule).

### Changed

- `issueSession` is the one issuing path, for the emailed link too.
- `DELETE /api/session?return=` answers the judged next address; without `return` it still answers 204.
- `readPersonCookie` reads a Guest's cookie, which is not re-issued (it ends after 24 hours).
- New writes are named in `INSTANCE_WRITES` / `HOSTED_WRITES`; the stewards' board writes only to the private store, so
  it works while `HOUSE_INSTANCE_WRITES=off`.
- New dependency: `@atproto/oauth-client-node` 0.5.21 (exact).

### Upgrading

- **Back up the private store before 0.7.5 first starts.** It moves to schema 4 (five new tables; every existing row is
  kept). An older org-os refuses a schema-4 store, so rolling back past 0.7.5 means restoring that backup.
- To offer the sign-in on a hosted Hub, set `HOUSE_ATPROTO_PRIVATE_JWK` (`deploy/hub/env.example`). Without it the
  routes answer 404 "not offered". The client's id is tied to the Hub's address: set it on the address the Hub keeps.
- The org's other sites read a Guest's cookie as no member. The v2.5 Hub, the Ideas site and the Commons have tests
  for this in their own repositories.

### Known, not changed

- A sign-in that fails partway can leave its OAuth session rows in the store; two tabs signing in at once spoil each
  other's round-trip; a local Hub opened at `localhost` (not `127.0.0.1`) may fail the loopback sign-in.
- A double click can file the same pending claim twice; Confirm says nothing when a node's record lists no channel.
- The granted scope is not checked against `atproto` after the callback.

## [0.7.4] — 2026-11-25

**0.7.4 releases what merged after 0.7.3: federation on atproto (N0–N2), `org-os-kms` 0.2.0 with the needs/offers pack,
and a `vault:snapshot` that captures untracked files.** All of it is additive. Nothing is published by updating: every
atproto write needs an account in `kms.yaml`, an app password in the server env and an operator's confirmation, and the
network's record types use a placeholder authority, refused on a live account, until the network has its own domain.

### Added

- **Federation on atproto, N0–N2** (`packages/admin`, #32). An instance knows its peers, opens other instances from a
  launcher, and joins a network:
  - A node asks to join (`POST /api/federation/ask`, by file or GitHub issue). The hub refuses, accepts under a
    decision, or proposes, under its join policy; an accepted join carries the `Org-Rule: federation/join` trailer.
  - Each side publishes its half of a public membership link to its own PDS (`memberOf`, `hasMember`). The link's state
    (mutual, claimed, requested, left, not-an-instance, unknown) is read from both repositories, never stored.
  - `federation-requests` and `invites` are never widened past members. An invite token is stored as its sha256 only.
    A DID enters `federation.yaml` only through the migration list, bound on both sides.
  - Every atproto write is planned on the trunk and confirmed; a delete goes through only if the record is unchanged,
    and withdrawing two or more records at once is refused.
  - The 9 federation write routes are instance writes and are **off on a hosted Hub** (403) until hosted federation has
    its own review. The receive, decide and invites routes honour the 0.7.3 `files:` section.
  - New pages: Federation and the launcher. New docs: `docs/OPENING.md`, `docs/FEDERATION.md` § Joining a network.
- **`org-os-kms` 0.2.0** (#31). Every new key is off or absent by default:
  - A read-only Hypercerts connector, scoped by `follows_of` and `dids` (it refuses to run unscoped), with an optional
    Constellation backlink lookup (`constellation.enabled`).
  - The `org-os-needs-offers` pack: `need` and `offer` types with a required `visibility` level, published in a shared
    lexicon. The shipped lexicons (`example.commons.need|offer`) are placeholders, and `apply` refuses them.
  - A matching-only floor in core: a need or offer that is not `visibility: public` never reaches a public output, and
    references to non-public objects are scrubbed by value from every one.
  - Claims for a node: published in the instance's own account only with a by-name consent date from the node, cut to
    an allow-list, and superseded by the node's own record.
  - Certified update drafts, written as a file for the node's own session to post. The bundle never holds a node's
    credentials.

### Changed

- **`networkFetch` is https-only and public-only** (#32): an `ORG_OS_RPC` that resolves to a private address is refused.
- **`validate-identity` warns** about a `networks` block nested under `federation:` and asks to move it to the top level.
  It fails only under `--strict`.
- **The framework's OpenCode agents are generic** (#34). The four `.opencode/agents/*` files described one operator's
  notes vault and are removed; `.agents/agents/operator.md` and `upstream.md` no longer name a path on disk;
  `clone-excludes` keeps `.opencode/agents` out of new instances.
- **The dashboard's lifecycles are declared once** (`scripts/lib/lifecycles.mjs`, #34). A closed opportunity is no longer
  listed as upcoming, the projects bar counts the stages the data uses, values outside a lifecycle are shown instead of
  dropped, and QUEUE items with a `Plan:` link are parsed.

### Fixed

- **`vault:snapshot` captures untracked files** (#33). It called `git stash create -u`, but `stash create` takes no
  options, so a snapshot held the tracked tree only: the untracked notes it exists to protect were never in it. It now
  builds the snapshot from a temporary index of tracked and untracked files (gitignored files stay out), without touching
  the working tree, the index or the stash list. `doctor sync` takes its pre-sync snapshot the same way, and
  `docs/VAULT-SAFETY.md` says what a snapshot captures. **Snapshots made before 0.7.4 hold the tracked tree only.**
- **The kms copy of the house tokens** lacked `--w-sites`; it is regenerated, and `house-tokens.test.mjs` passes (#34).

### Upgrading

- An instance that keeps its own copy of `scripts/vault-snapshot.mjs` should take this release's copy; until then its
  snapshots miss untracked files.
- Members joined before N2 need a `link: hasMember` before their hub can publish them.

### Known, not changed

- `docs/OPENING.md` describes `npm run open`, which a bare clone without `packages/admin` does not have.
- Whether an `open` acceptance should wait for both sides' files before publishing `hasMember`, and a "withdraw all"
  override for the mass-delete guard, are open for the operator.
- The needs/offers lexicons and the network's record authority are placeholders. What the kms scrub does not catch is
  listed in `packages/org-os-kms/docs/CONNECTORS.md`.

## [0.7.3] — 2026-11-23

**0.7.3 closes what 0.7.2's `files:` section still let a member be told of a file kept from them.** It comes from a
fresh review of 0.7.2's last round and from the minors both earlier reviews deferred. An instance without a `files:`
section is unchanged.

### Fixed

- **Writes into a kept file** (`packages/admin`). 0.7.2 said a write to a record of a kept file is refused before the
  record is read; these paths did not refuse:
  - `POST /api/meetings` and *Turn into a task* (`POST /api/comments/:id/task`, for a task kept in git) made the record,
    and the id they chose (`…-2`) said whether one existed. Both now answer 422 before any id is read, alike for an id
    that exists and one that does not.
  - Library Add and Remove staged ops on records of kept files, and Remove's answer held the whole record. Both now
    answer 422 before staging, and Remove refuses before its receipt is worked out.
- **Every answer that carries the tray withholds alike** (`readableTray`): Library Add and Remove, the deploy read-back
  and a proposal's Load now answer as `GET /api/changes` does, so a record op on a kept file staged before it was kept
  shows no `before` or `current`. The tray's `state` no longer says `stale` for a staleness it withholds.
- **The person at the machine** is never gated by `files` over the WebSocket again: the connection's viewer kept no mark
  of it, so with a section they stopped hearing presence and comment events on kept records, and saw ids for names.
- **WebSocket events** (`registry-changed`, `resources-changed`): a registry, or a card read from a file, kept from a
  member reaches them only as the public would hear it.
- **`GET /api/registries/:name?from`** gives no from marks, and **`…/:id/changed`** answers 404, to a member the
  registry's file is kept from.
- **The library**: `GET /api/library` (`added`) and an entry's preview (`receipts`) list no receipt to a member
  `data/library.yaml` is kept from; a removal's preview names no record of a kept file, nor its state or referrers.
- **The canon at run time**: a key written inside `data/kb/` (which the check refuses) used to be passed over, so that
  file read at the canon's looser level. Now such a key narrows the whole canon, and two levels that are not ordered
  close it.
- **The policy check** reads a custom collection's own file (`data/collections/<id>.yaml`) when it refuses a key that
  would open a collection with field levels whole.

### Tests

- `tests/workspace/file-reads.073*.test.ts`: each fix's test, seen failing first. The review's probes are kept as tests.
  The sweep now also looks for other members' names after a second person's commit.

### Known, not changed

- The house's own configuration routes (`/api/boards`, `/api/collections`, `/api/visibility`, `/api/standards`) stay
  the declared exceptions.
- A kept file's records come as the public gets them, store-kept fields included.
- A link label typed into a page is its author's text; the @ picker offers no kept record there.
- *Take theirs* on a withheld record op still reads the kept record (which op is dropped says how it changed), and a
  typed mention of a Node Lead on a Steward-only record says they were told when they are not. Both need writes on.
- The map's `changed.by` names everyone as the generic member does, the person at the machine included (R11).

## [0.7.2] — 2026-11-23

**0.7.2 lets an instance say which Roles read which data files, and keeps a kept file's records from those it is kept
from wherever the house reads them.** An instance without a `files:` section sees 0.7.1 unchanged.

### Added

- **Raw file reads by Role** (`packages/admin`, 0.7.2). An optional `files:` section in `data/visibility.yaml` says who
  reads which `data/**` file whole:
  ```yaml
  visibility:
    files:
      default: role:steward             # every data/** path not listed
      paths:
        data/projects.yaml: members     # any signed-in member
        data/kb/**: members             # a folder
  ```
  - A level is `members`, `role:<Role>` (the Roles table's: `steward`, `node-lead`, `network-member`) or `hat:<hat ref>`.
    A path takes its own level, else the longest `data/<folder>/**` holding it, else `default`, so a file added later is
    held at the default until listed. A token that can't be read admits nobody. The canon is read as one: `data/kb/**`
    may be listed, a path inside it may not.
  - It governs `GET /api/files` and everything that takes its reader: `/api/editors`' `readable`, staging and Keep mine
    on that path, the ledger read whole (C2), proposal diffs and file ops.
  - `GET /api/registries`, `/api/registries/:name` (and `…/:id/changed`) and the map (`/api/resources`) give a member
    the records of a file kept from them as the public is given them: what the collection makes public stays theirs.
  - The same holds for every other read of such a record: comments and mentions on it (the record is not there for that
    member: no thread, no anchor matched against its text, no notification naming it), `GET /api/governance`, member
    names wherever they are said (`displayNames`), the knowledge routes (the canon is `data/kb/**`), proposals (the
    ledger, and record ops on a kept registry withheld as file ops are), and the staging tray (a record op on a kept
    registry is refused as a path no rule governs, and one staged before the file was kept is shown withheld).
  - The @ picker (`/api/mentionables`) offers a record only from a file every reader of the target may read. Presence
    (its route and its WebSocket event) and the map's `changed.by` say a member's name only to a viewer who may read the
    members file; a presence event on a record of a kept file is not sent to one it is kept from. System actions
    (`/api/systems/:id/actions`), the library's receipts and the import list on `/api/sources` follow their files.
  - A write to a record of a kept file (`/api/registries/…`, `/api/workspace/records`, Keep mine in the tray) is refused
    before the record is read, so its answer says nothing of whether the id is there.
  - `role:` is judged against the viewer's Roles-table Roles (`hubRoles`, set for a person signed in by emailed link),
    never a governance role of the same name. A wallet session holds none, so it reads only `members` and `hat:` paths.
  - Left to the house, as its own configuration, whatever `files` says of their files: `/api/boards`,
    `/api/collections`, `/api/visibility` and `/api/standards`.
  - The person at the machine reads as before. A `?as` preview is judged as the viewer it previews.
  - The policy check (`doctor`, a staged edit of `data/visibility.yaml`) refuses `public`, a path outside `data/`, a
    `role:` that is no Roles-table Role, an empty section, and any key (a path, a folder, the default) that opens a
    file with field levels below `role:steward` (a file is read whole). Removing the section or widening a level is a
    publication (§11.2). A section that can't be read, empty, or a file that can't be read for any reason but its
    absence closes every data file. `schemas/visibility.schema.json` takes `files`.
  - **Opt-in:** an instance without a `files:` section sees 0.7.1 unchanged. 0.7.1 refuses the section
    (`additionalProperties`), so an instance adds it only once its house runs 0.7.2.

## [0.7.1] — 2026-11-20

**0.7.1 lets an instance make the house its own without forking it, and keeps the agent layer to those who decide.**
An instance without the new files sees 0.7.0 unchanged.

### Added

- **Instance seams for the house** (`packages/admin`, #27). Each reads a file the instance keeps:
  - `house/skin.css` is layered over the house's styles, and `house/themes/*` are offered in Appearance (a chosen
    theme survives a reload; "Toggle dark" returns to the instance's own look).
  - A shared sites bar: the lockup, a site switcher and the theme control, as the instance's sibling sites draw it.
  - The instance's images under `house/`, served at `/instance-assets/:name`; its mark reaches the org seal. The bar,
    themes and sidebar are answered at `/api/instance/*`.
  - `house/nav.yaml` groups the sidebar, each item drawn for the Roles it names (`audience`); sections it doesn't name
    stay under a collapsed More, and `hidden` keeps a slot without drawing it. The phone's More sheet draws the same
    groups.
  - Meetings, events, tasks and knowledge-store organizations read as records; a meeting's `short_title` names it in
    lists.
  - `open_decisions` in `data/governance.yaml`, beside `decisions`: the Decisions page lists them as "Open decisions",
    ahead of the decided ones, and "Decided" counts only the decided.

### Security

- **The agent layer is no longer served to every signed-in member** (`packages/admin`). On a 0.7.0 Hub that signs
  people in, anyone with a Role could open `memory/**`, `MEMORY.md`, `HEARTBEAT.md`, `docs/plans/**` and
  `docs/agent-plans/**` in the source editor (`GET /api/files`), and read them in a proposal's text and diff. Now only
  those who decide under the workspace rule that governs those files read them: the members of the rule's deciding
  role, or, where the org has written no workspace rule, of its own `maintainer` role. Anyone else is answered exactly
  as for a file that is not there and is shown no link to it. They cannot stage, revise, replay, load or apply an edit
  to it. They see proposals, the ledger and its revisions without that file's text, path or diff (the rest of each
  proposal is unchanged), and crew's seats recorded in `memory/crew/` are not on their map. The person at the machine
  reads these files as before. An org that writes no workspace rule and defines no `maintainer` role should name one
  in `data/governance.yaml`: until it does, nobody signed in to its hosted Hub reads these files.

## [0.7.0] — 2026-11-11

**0.7 adds the workspace to the house:** pages, collections, tasks, imports and conversation, beside
the records, rules and proposals 0.6 brought. It also adds the knowledge commons' pages (kms-admin,
local only) and compose and deploy (DAO-OS L7): a DAO composed as records, its deployment prepared
step by step, and what the chain holds read back. The house never signs. 0.7 has breaking changes:
read **Upgrading from 0.6** below before you sync.

### Added

- **The workspace** (`packages/admin`, DAO-OS L6). The org's working surface, in the house's
  words. What members (or the public) read is in git; what is stricter is kept in the private store,
  down to one field, one title or one comment. Every read goes through the visibility gate.
  - **Pages** (`pages/<id>.md`, `/p/<id>`): a tree of pages written in the Hub's Markdown dialect
    through editing sessions (one commit per session), three-way merges and Compare, Suggest (a
    page edit as a proposal), attachments, and Record a meeting (a meeting and its notes page).
  - **Collections**: `tasks` and `meetings`, the org's own collections (`data/collections.yaml`,
    `data/collections/<id>.yaml`) and private ones, each with Table, Board, Calendar, List and Map
    views, saved views, and inline edits batched into one commit.
  - **Conversation**: comments on a page or a record, replies, mentions and notifications, in the
    private store, never in git; presence (in memory only); Turn into a task.
  - **Imports**: `npm run import -- notion|fileverse <folder> [--map <file>] [--apply]`, a Notion
    export or a Fileverse pull, mapped first, applied as one commit with a receipt in
    `data/imports.yaml` that names no private item.
  - **Sources and the source editor**: `/sources` says where everything the Hub shows comes from;
    `/files/<path>` edits a governed file whole, staged into a change.
  - **Council memory** (`npm run memory`) and **moving a private thing into the repository** by a
    publication decision.
- **The knowledge commons' pages (kms-admin)**: `/c/knowledge`, its setup and its entry pages,
  read through `packages/org-os-kms`. An edit to the canon (`data/kb/`) is prepared, then applied in
  one commit under the org's rules. Local only in 0.7 (see *Upgrading*).
- **Compose and deploy** (DAO-OS L7). Compose a DAO (a template wizard) and `/compose`, a canvas over
  the org's composed Systems: a Safe, a Hats tree and its hats, a signer gate, a Snapshot space and
  an ERC-4824 registration, kept in `data/systems.yaml` with `deployment.status: composed` and
  decided like any change. `/deploy` prepares the deployment step by step, and **Read back** stages
  what the chain holds as live Systems, in one ordinary change. The Hub reads, plans and stages; a
  signer signs in the Safe app or their own wallet. Built for Sepolia, tested against a fake node; the
  proof on a fork of a test DAO follows in its own release.
- **Library receipts' `modified`** (L7-D11): an add that changes a record the org already had lists
  it, and a removal gives back the version it replaced.
- **The `workspace` change class** in `schemas/change-classes.json`: pages, tasks, meetings,
  collections, imports, `data/kb/`, `memory/`, `MEMORY.md`, `HEARTBEAT.md`, `docs/plans/` and
  `docs/agent-plans/`. With no rule naming it, a workspace write is direct (`workspace/direct`).
- **`e2e:hosted`**: a walk of a hosted, read-only Hub signed in by emailed links, as a staging Hub
  runs, beside the workspace and compose walks in `e2e`.
- **Example DAO is the one sample org.** The fixtures 0.7 adds (the workspace, compose, library,
  knowledge, kms and federation map) use it and synthetic addresses, as 0.6's do.

### Fixed

The first two are in 0.6.1 and 0.6.2's hosting; 0.7 fixes them, and no 0.6 patch carries the fix.

- **A hosted Hub's `/sign-in` offers the emailed link.** 0.6.1 built the email form but never put it
  on the page, so a member of a hosted Hub could not ask for a link from the Hub. It now offers
  what `GET /api/session`'s `methods` says. A local Hub's `/sign-in` stays the wallet's.
- **Signing in by emailed link no longer breaks the Hub's frame.** The sidebar and the read-only band
  read the wallet's hats from a session that has none, and threw for anyone signed in by email.
  Such a person now reads as their member name, with their Roles. A person with no Role is told
  "You are signed in, but you have no Role here yet."
- **A read-only Hub says Read only.** While instance writes are off, a workspace page draws no save
  state and its meta line says Read only (it read "Saved · direct"), and presence never says editing.

### Changed

- **The portal link appears only with a portal origin**: in the sidebar, the org switcher, the
  setup checklist, `g d` and ⌘K, when `GET /api/session` answers an https `portal`, and it points
  there. A local Hub, or a hosted one with no portal origin, shows none. The house's own `/portal`
  page (the sample page) and its words say portal; `/door` still lands on it, and a hosted Hub still
  sends both to the portal origin.
- **A read-only Hub still writes conversation and per-member state**: see *Upgrading*.
- **The private store is at schema 3**: see *Upgrading*.
- **Member mentions are labelled by who may read them**: see *Upgrading*.
- **An emailed-link person's name** is said to others only as the members file's visibility allows,
  else as their member id; their own session still tells them their name.

### Removed

- **`ORG_OS_DOOR_ORIGIN`, `ORG_OS_DOOR_DIR` and `ORG_OS_DOOR_EVERY`**, deprecated in 0.6.2, are no
  longer read. A Hub with one still set stops at start with a sentence naming its new name
  (`ORG_OS_PORTAL_ORIGIN`, `ORG_OS_PORTAL_DIR`, `ORG_OS_PORTAL_EVERY`), and `hub check` says the
  same.
- **`door` in `GET /api/session`**, deprecated in 0.6.2: read `portal`.

### Upgrading from 0.6

Sync, then `npm ci --prefix packages/admin` (the editor brings new dependencies), then
`npm run validate:data`. **Back up the private store before 0.7 first starts** (below).

**Breaking changes**

- **A policy that keeps a required System field above members now fails validation** (PF-R279). A
  deployed System must keep `id`, `kind`, `name`, `chain`, `address` and `url` in the repository,
  so `data/visibility.yaml` may not set `systems.fields.<field>` to a hat or a role level:
  `validate:data` reports "A deployed System must keep its <field> in the repository, so <field>
  cannot be kept above members: give it members or public.", and every writer of the policy refuses
  it (422 `REQUIRED_IN_GIT` for a narrowing). It holds with no System deployed yet. Widen the field
  to members or public. A System kept whole as a private record is not affected.
- **The door's old setting names are not read** (above). Rename them before you start a 0.7 Hub.
- **Meetings, memory and plans move to the `workspace` class.** `data/meetings.yaml`, `memory/**`,
  `MEMORY.md`, `HEARTBEAT.md`, `docs/plans/**` and `docs/agent-plans/**` were `records` (or no
  class); they are `workspace` now, and an org's `all` rule does not reach the workspace. With no
  rule naming `workspace` (or one of its targets, such as `workspace:meetings`), their writes are
  direct. Name one in `data/governance.yaml` to keep them decided.

**The private store (schema 3).** The store moves to schema 3 the first time a 0.7 Hub opens it. It
gains the workspace's tables; `comments`, `mentions` and `notifications` gain `written_level`, and
`mentions` gain `created`. **There is no rollback to 0.6 without a backup**: run
`npm run house:backup` (or copy the store's folder, `.org-os/private/` by default, with the Hub
stopped) before the first start.

**The conversation keeps the level it was written at.** Every comment, reply, mention and notification
records its target's level when written, and is read only by someone admitted to that level and to
the target's level now. When a page is widened, in the Hub or outside it, its earlier talk stays
with those who could read it before. At the first 0.7 start, existing rows are given their target's
level at that moment, so **start 0.7 before you widen anything**: a page widened or made again
outside the Hub before then keeps its old talk at the wider level.

**What a read-only Hub still writes** (`HOUSE_INSTANCE_WRITES=off`). Comments (post, resolve,
reopen, delete), notifications read, read marks, a collection's view state and presence: the private
store's conversation and per-member state. Everything else the workspace writes is refused 403
`INSTANCE_READ_ONLY`, even where its target is the private store: pages and editing sessions,
collections and saved views, records, meetings, Council memory, the knowledge commons, the deploy
read-back, and a comment's **Turn into a task**, which writes a task.

**Member mentions.** A member mention (`[@Name](hub:member/<id>)`) is written with the name the
text's loosest reader may read (the public's in a public text, any member's otherwise), else the
member's id, and read back as the name the viewer may read. A write that mentions a member is refused
503 `MEMBERS_UNREADABLE` while `data/members.yaml` is there but cannot be read. A reference-style
member link (or one over lines, or with a title) is refused 422: write it inline. Text written
outside the Hub with such a link is shown as a sentence saying so, not as its body.

**The portal link** shows only when the Hub is hosted with an https `ORG_OS_PORTAL_ORIGIN`.

**kms-admin is local only.** The hosted image does not carry `packages/org-os-kms`, so the knowledge
commons' pages work on a member's own Hub, not on a hosted one.

**Wizard drafts from a local 0.6 Hub are left behind.** 0.7 keeps each member's draft under their own
name, so a draft a local 0.6 Hub saved (`<wizard id>-1.json` in its state folder) is not offered
again. Finish or restart that wizard; the old file can be deleted. A hosted 0.6.1/0.6.2 draft is
still offered to its member.

### Notes

- **Design and history.** What 0.7 adds is described in `packages/admin/README.md` and
  `docs/DATA-MODEL.md`. How 0.7 was built, and where its process records went:
  `docs/superpowers/history/org-os-0.7.md`.
- **New and changed schemas** (`packages/admin/schemas/`): `collections`, `tasks` and `imports` are
  new. `systems` gains the composed and deployed keys (`deployment`, `ens`, `hats`, `signer_gate`,
  `relates`, `role`, `position`, `order`; `docs/DATA-MODEL.md`); `meetings` gains `notes` (its notes
  page); `proposals` gains `suggested` and a `file` op; `library` gains `modified`, and `created` may
  be empty when `modified` is not.
- **Clones** gain `scripts/memory.mjs`, `scripts/lib/compose.mjs` and `scripts/lib/deployments.mjs`.
- **CI.** The admin suite is about 8,030 tests. The `Validate` job's limit stays 30 minutes.

## [0.6.2] — 2026-11-08

**0.6.2 names the hosted Hub's public site the portal.** The site 0.6.1 called the door is the
portal. The three settings that point a Hub at it now carry that name, and the old names keep
working until 0.7. Nothing here migrates an instance's files.

### Changed

- **The portal's settings** (`packages/admin`, hosted): `ORG_OS_PORTAL_ORIGIN`,
  `ORG_OS_PORTAL_DIR` (default `/srv/portal`) and `ORG_OS_PORTAL_EVERY` replace
  `ORG_OS_DOOR_ORIGIN`, `ORG_OS_DOOR_DIR` (default `/srv/door`) and `ORG_OS_DOOR_EVERY`.
  `deploy/hub/env.example` and `RAILWAY.md` use the new names.
- **`GET /api/session`** answers `portal`, the portal's origin or null, when hosted.
- **The members' side sends `/portal` to the portal**, as it did `/door`, when a portal origin
  is set. Both now keep the path under them and the query: `/door/decisions?q=2` lands on
  `<portal>/decisions?q=2`.
- The L9 build modules moved from `server/door/` to `server/portal/`
  (`collectPortalInput`, `scanPortal`, `PortalInput`).

### Deprecated

- **`ORG_OS_DOOR_ORIGIN`, `ORG_OS_DOOR_DIR` and `ORG_OS_DOOR_EVERY`** are still read, until
  0.7. Each one prints a warning at start that names its replacement, and `hub check` prints it
  too. If an old name and its new name are both set to different values, the Hub refuses to
  start. `ORG_OS_DOOR_DIR`'s folder is used as it is set: nothing is moved.
- **`door` in `GET /api/session`** repeats `portal` until 0.7.

### Notes

- The house's own pages still say "door": the `/door` page, the frame's "Public door" and the
  sign-in card's "Read the public door". They move to "portal" with the house's rename of the
  page itself.

## [0.6.1] — 2026-11-08

**0.6.1 lets an org run the house as its members' Hub.** It runs hosted from one container
image (DAO-OS L9), people sign in with an emailed link instead of a wallet, and every write to the
instance is off by default when hosted: the Hub reads its instance and follows the remote,
fast-forward only. On a member's own machine the house still writes, as in 0.6.0. Nothing here
migrates an instance's files.

### Added

- **Sign-in by emailed link** (`packages/admin`). `POST /api/session/email` answers 202 with the
  same sentence for every address. The lookup, the link and the mail happen after the answer, so
  the response time does not show whether an address is known. `POST /api/session/link` spends
  a single-use, 15-minute link and sets a signed session cookie (EdDSA JWS, 24 h, re-issued with
  less than 12 h left). Its name and domain come from `SESSION_COOKIE_NAME` and
  `SESSION_COOKIE_DOMAIN`. The org's other sites verify the cookie with the public key alone.
  No wallet and no Hats tree is needed; with a tree, the wallet stays on offer.
- **The house keeps keyed hashes of addresses** (`HOUSE_EMAIL_PEPPER`), never the addresses.
  Rate limits: 3 asks per address and 10 per client in 15 minutes, each answered alike.
- **Roles** (`steward`, `node-lead`, `network-member`) are loaded with
  `npm run -s house:roles -- load` from a JSON document on stdin. The house reads them on every
  request, so a removed Role takes effect at once. A person with no Role reads what the public reads.
- **`npm run -s house:session-key -- new | public`** makes the private Ed25519 JWK
  (`HOUSE_SESSION_PRIVATE_JWK`) and derives its public half (`HOUSE_SESSION_PUBLIC_JWK`).
- **The app:** the email form on the sign-in card, `/sign-in/link` (one click posts the token,
  and the token is removed from the address bar), and the identity menu naming a person's Roles.
- **`HOUSE_INSTANCE_WRITES`**: `off` by default when hosted, `on` locally. While off, every
  route that writes to the instance answers 403 `INSTANCE_READ_ONLY`. Proposal pages build no
  branch, the start-up reconcile is skipped, no push runs whatever `ORG_OS_PUSH` says, and the app
  hides its write controls. A hosted house refuses `on` while `BEFORE_PILOT_OPEN` lists known
  write defects.
- **A read-only house follows its remote** (`ORG_OS_REFRESH_EVERY`, `15m` by default, `off`
  for never). While writes are off, the hosted house fetches `origin` at start and on that
  interval, and moves its trunk forward, fast-forward only. A diverged history, a copy off its
  trunk or a refused fast-forward stops it until the next start. The Sources page shows the
  refresh as a row for members, and Home's "Needs you" shows a stop or a warning.
- **The house runs hosted** (`packages/admin`, DAO-OS L9). One container image
  (`deploy/hub/Dockerfile`, base pinned by digest) starts `hub serve`, which runs every start check
  first (`hub check`; Node 22.13 or later). Hosted, the house answers one configured host and
  origin, sets the session cookie as `__Host-`, adds security headers and an access log, limits
  request rates, and answers `GET /api/health` with `{ ok }` only. `deploy/hub/RAILWAY.md` and
  `env.example` say how to run it on a container service with one volume.
- **One writer, and its push** (L9). Every hosted commit is the Hub's own. The trunk is pushed
  fast-forward only and the push stops on a diverged remote; `ORG_OS_PUSH=off` runs no push, and
  any value but `on` or `off` stops the start. Every write route is classified when hosted.
- **Backups sealed to a maintainer's public key** (`npm run house:backup`, `house:backup:keypair`,
  `house:restore`), taken without the write lock.

### Fixed

- **`selftest` names the test that failed.** A failed check now reports the failing tests' names
  (vitest's `FAIL` headers, node --test's spec and TAP reports; `scripts/lib/test-failures.mjs`),
  where it printed the output's last three lines. On `main` at `3e12c24f` that tail was only a
  code frame line, `213|     })`.
- **Three admin tests no longer race the polite region.** `EntryPreview` and `Removal` say a
  refusal through `announce()`, which runs in an effect after the note is drawn. The tests checked
  what was said as soon as the note was found, which a loaded machine can do before the effect
  runs. They now wait for it.
- **`doctor sync` honours `.sync-freeze`.** An instance pinned with `.sync-freeze` was refused by
  `sync-upstream.mjs` but not by `doctor sync`, which went on to overlay the framework. It now
  refuses before the snapshot: nothing is written, the file's text is printed, and it exits 1.
  `--dry-run` says the instance is frozen.

### Changed

- **CI `Validate` may run 30 minutes, up from 20.** A green run takes 18–19 minutes since 0.6.
- `GET /api/session` now reports `methods`, the signed-in `person` and `instanceWrites`. With no
  Hats tree, sign-in is still offered by email.
- `deploy/hub/env.example` names the sign-in variables and `HOUSE_INSTANCE_WRITES=off`.

### Notes

- **The house record is back:** `docs/design/house-record/` holds the 17 shots
  `tests/e2e/shoot.mts` names, re-shot from the example fixtures (light, WebP, at most 150 KiB
  each). The record-weight check in `packages/admin/tests/e2e/shoot.test.ts` is required again,
  and it also fails when a named shot is missing.

## [0.6.0] — 2026-11-05

**0.6 adds the house:** `packages/admin`, one Hub per org over its records, rules, proposals and
systems, and the framework pieces it stands on. Everything under *Added*, *Fixed* and *Changed*
below also ships here: it landed on `main` after the `v0.5.0` tag and was staged for a 0.5.1
that this release replaces.

**If your instance syncs from `main` HEAD, pin it to `v0.5.0` before this merges**, then upgrade
on purpose: sync, then `node scripts/migrate.mjs --dry --target 0.6` to see what the 0.6
migrations will do, then the same without `--dry`. The migrations ask before writing anything
they inferred.

### 0.6

- **The house (`packages/admin`).** Records, rules, proposals, systems and boards, drawn with one
  element set (spec: `docs/superpowers/specs/2026-10-29-dao-os-l4-element-set-design.md`;
  gallery: `docs/design/dao-os-element-gallery.html`). A sign-in page and a read-only mode;
  records shown by their declared visibility. The change engine stages, applies and replays
  edits. The proposals ledger records approve, object and vote events, and the rule evaluator
  decides them. Readers for Safe, Hats, Gardens and Snapshot, tested on recorded fixtures. It
  replaces the old admin app's components.
- **Canonical records.** Roles and handles in `data/members.yaml`, systems from
  `infrastructure`, `validate:data` with its schemas, and `claim-handle`.
- **Governance rules.** `roles` and `rules` in `data/governance.yaml`, a solo default, and
  `validate:governance`.
- **Migrations 0.5 → 0.6.** Canonical records and governance rules, run by `migrate` and the
  instance doctor, which also declares each field's visibility.
- **Standards.** The `.well-known/` generator (EIP-4824 `dao.json` and its members, projects and
  proposals) honours field visibility and is vendored into clones.
- **Clones** copy committed files only, checked against `tests/clone-manifest.txt`.
- **Example fixtures.** The house's fixtures are an example org ("Example DAO") with synthetic
  addresses and transaction hashes.
- **Design and history.** The architecture is
  `docs/superpowers/specs/2026-10-16-org-os-0.6-platform-architecture-design.md`. How 0.6 was
  built: `docs/superpowers/history/org-os-0.6.md`.

**Known issues**, carried from the 0.5.1 staging notes and not re-checked on 0.6: the two 🔴
**kms data-loss** fixes are still open. The two 0.5 admin defects (YAML reflow rewriting a
whole registry on a one-field edit, and the per-registry write lock racing `.git/index.lock`) have
not been re-checked against the house.

### Added

- **`docs/ADOPT-WITH-AN-AGENT.md`** — the copy-paste recipe for driving setup from Claude Code,
  Cursor or a ChatGPT connector. Non-interactive end to end, so an agent can complete it without
  a TTY. Verified by executing it against a fresh clone of `main`.
- **`data/instances.yaml` now declares `regen-toolkit`** — a real instance (own remote,
  `federation.yaml`, 23 registries, own scaffold root) nested at
  `regen-coordination-os/repos/regen-toolkit`. It was undeclared, so `analyze:instances`, every
  drift report and the v0.5 fleet sweep were blind to it. Assess-only: its tree carries ~2,275
  uncommitted files.
- **Session kit** (`docs/sessions/`) — narrative, live demo script, FAQ, a one-pager rendered
  through `render:templates` so its numbers stay live, plus the branch-instance and scheduling
  drafts for the Regen Knowledge Commons session.
- **`tests/clone-framework-health.test.mjs`** gains a no-leak test, and **`packages/admin/tests/real-data.test.ts`**
  is new: it runs the admin app's own validator over this repository's real registries, which is
  the regression that would have caught every admin defect fixed below.

### Fixed

- **`doctor sync` can now actually sync an instance** — the 🔴 architectural Known Issue that
  narrowed v0.5.0's reliability claim is closed. Stage 5 no longer delegates to a
  `git pull --rebase upstream main` that assumes fork lineage; a **file-level overlay**
  (`packages/instance-doctor/src/overlay.mjs`) copies framework-owned paths in, leaves everything
  the organization owns untouched, never deletes, and lets the lineage stamp record which
  framework commit was applied. Accepted end to end against `refi-med-os` — the very instance the
  rebase corrupted — with all nine stages green, 0 blockers, identity and root commit intact, and
  a second run reporting a clean no-op. Full record:
  `memory/reports/overlay-acceptance-2026-08-29.md`.
- **`doctor sync`'s dirty-tree gate refused over work it was never going to touch.** The refusal
  was written for the rebase above, which rewrote the whole working tree — so any uncommitted file
  anywhere genuinely was at risk. The overlay writes a computed, narrow list, and the gate never
  followed. It now intersects the uncommitted paths with the overlay plan's `add`+`update` set
  (`unchanged` is not a write), and `buildOverlayPlan()` is shared with the overlay stage so the
  gate and the writer cannot drift apart. Measured across the fleet: **3,256 uncommitted files
  across six instances, exactly one genuine collision** — the coarse form was blocking all seven
  unsynced instances. Safety is unchanged where it matters: a real collision still aborts, still
  after the snapshot ref is written, still naming the exact files; an uncommitted *deletion* of a
  file the overlay would restore counts as a collision; and when no plan can be computed the gate
  falls back to refusing any dirty tree. The `working-tree-dirty` hint and `skills/instance-doctor/SKILL.md`
  claimed "sync refuses to run on a dirty tree" and are corrected.
- **Four instances synced on the strength of it** — `bread-coop-os` (8 → 5 blockers),
  `regen-coordination-os` (9 → 8), `dao-os` (3 → 3) and `regen-toolkit` (4 → 4, with 3,005
  uncommitted files of which **zero** were committed or touched). All four kept their root commit
  and identity, took 3 sync commits each, and left a snapshot ref. None reached zero blockers, so
  all four aborted at `re-assess` and **none carries a `last_sync_commit` stamp**: every remaining
  blocker is instance-owned content (`.well-known/` identity leakage, `CHANGELOG.md` version
  claims, `package.json` script targets) that the overlay is forbidden to touch. Fleet propagation
  is now blocked on per-instance content repair, not on sync tooling. `refi-bcn-os` and
  `refi-dao-os` were deliberately left unsynced — production, and refi-dao gates v0.6 Active-1.
  Full record: `memory/reports/fleet-sync-2026-08-29.md`.
- **The recommended setup path shipped the framework's own content.** A fresh instance carried
  the maintainer's member entry, 13 framework projects, framework ideas/ecosystems/relationships,
  the framework's `SOUL.md` and API endpoints, and its federation frontier cache — the 2026-08-21
  clean-room B4/B5 leak, still alive in the engine path. `clone-framework` stage 4b now resets
  instance-owned registries and operator files, so identity is stripped **by construction**
  rather than by operator diligence. Clean-room re-run against public `main`: zero leaks.
- **The admin app could not open or save this repository's own data.** Schemas were derived from
  `DATA-MODEL.md`'s examples rather than real registries: `projects` 0/13 valid (status enum vs
  the real `Discovery`/`Develop`), `relationships` 0/7 (touchpoints typed as objects; real data is
  strings, plus `null` rejected on optional fields). `projects.status`/`type` are no longer enums —
  fleet evidence shows the vocabulary is instance-defined and genuinely differs — and optional
  fields across all 14 schemas accept `null`, which is how an unset field is written in these YAML
  registries.
- **A funding-opportunities data-loss path.** The admin hardcoded the top-level key
  `funding_opportunities`; four of five real instances use `opportunities`. The UI showed an empty
  registry for a populated file, then appended to a *new* second top-level key on create, splitting
  one list in two. `RegistryDef` now carries aliases and every call site resolves against the
  document.
- **The admin entity form showed one entity's data under another's heading.** `EntityForm` seeds
  its draft once and had no `key`, so selecting a different row reused the instance; saving then
  422'd on an id mismatch, or 409'd as a duplicate after `+ New`.
- **CI could not run the instance-doctor suite.** Fixture repos had no git identity and runners
  have no global one, so the doctor's own commit stages died with `fatal: empty ident name` —
  `validate.yml` was red while local runs passed on the developer's global config.
- **`version:update` left two of the five version surfaces stale.** It bumped package.json,
  federation.yaml and the CHANGELOG but not `VERSION.md` or `MASTERPLAN.md`, and because
  `version:check` compares major.minor the gap passed silently — cutting a patch release would
  have shipped a `VERSION.md` reading the previous version. Bump mode now moves every surface it
  checks.
- **`AGENTS.md` §11 pointed at the wrong upstream.** Now the canonical `org-os-template`. Executing
  the fix corrected the record: `org-os-framework` and `organizational-os-framework` are the *same*
  repository (the latter is a former name GitHub redirects), so the "three circulating names" were
  two repos. The legacy one is archived with a README pointing here.

### Changed

- **One honest setup path** across the quickstart trio. `BOOTSTRAP.md`, the README and
  `docs/OPERATOR-GUIDE.md` now tell one story: the cloning engine as a generator, with
  `npm run setup` framed as the in-place TTY-only alternative and its real nine prompts listed.
  Closes clean-room findings **B1**, **M2**, **M4** and **m2**; `OPERATOR-GUIDE` Level 2 stops
  promising a web form that does not exist.
- Site `/get-started` rewritten to that path; the agent recipe joins the curated docs allowlist;
  `POSITIONING.md` numbers re-verified against the tagged release.

## [0.5.0] — 2026-08-29

**The beta.** The release that makes org-os stable and reliable enough for real adoption and
collaborative use: a consolidated trunk, a public site, a package that can assess any
downstream instance, one coherent versioning story, and a branch topology that is just `main`.

**Version-scheme re-baseline (deliberate, non-SemVer).** Declared **2026-06-17**, shipped here.
org-os adopts a `0.x` **pre-beta** scheme to signal pre-1.0 maturity honestly. The line previously
numbered `1.x → 2.x → 3.x → 3.5` (four milestones) is designated **v0.5** — the fifth. `0.5 < 3.5`
is intentional and reflects "pre-beta", not a regression; SemVer ordering does not apply across
this re-baseline. **This paragraph is the single source of truth for the cross-scheme map**;
`docs/VERSIONING.md` restates it and `packages/instance-doctor` implements it. Historical tags are
published as `archive/v3.0.0` / `archive/v3.5.0`, never bare, so they cannot outrank `v0.5.0` in a
semver-sorted list.

### Added

- **`packages/instance-doctor`** — the reliability centrepiece. `doctor assess` runs six checks
  over any instance (identity coherence + template leakage, lineage stamps, cross-scheme version
  surfaces, machinery integrity, structure/schemas, freshness) and prints a BLOCKER/WARN/OK
  scorecard with `--json` and blocker exit codes — **proven against all six real instances plus
  the framework itself in the 2026-08-28 acceptance run**, where it surfaced every defect that
  run reported. `doctor sync` runs nine stages — snapshot, ensure-upstream, fetch,
  inject-machinery, sync-upstream, migrate, generate-schemas, re-assess, receipt — aborting on
  the first failure so an instance is never left half-migrated. **Its `--dry-run` planning half
  is proven; a full sync is not** — the same acceptance run found the strategy it delegates to
  cannot apply to scaffolded instances (see Known issues), so v0.5's proven surface is
  `assess` + `sync --dry-run`. Hub mode (`npm run doctor -- --dir ../other-instance`) is what
  breaks the bootstrap deadlock: an instance cannot repair its own updating mechanism using its
  own updating mechanism, so the framework supplies it. Ships `skills/instance-doctor/SKILL.md`,
  `npm run doctor`, and `modules/org-os-instance-doctor/module.yaml` — the **second tracked
  module**, which fires the module-engine un-freeze trigger for v0.6.
- **Admin app M1** — `packages/admin/` lands on trunk after eight months on a branch, with its 44
  tests wired into `npm test`, `selftest` and CI so they cannot go quiet again.
- **Public site, live** — `https://regen-coordination.github.io/org-os-template/`, auto-deploying
  on push to `main`, with a base-path gate asserting every internal link carries `/org-os-template`
  exactly once.
- **symbient v2** — practice promoted to framework capability: `skills/symbient/` (contract +
  vendored Quilt Protocol by Wib & Wob, CC BY-NC), `scripts/symbient-hatch.mjs` +
  `scripts/lib/symbient-gates.mjs` (the canonical GATES.md parse — no production code calls it
  yet; all stage-gating is agent-honored, and any host reading GATES.md programmatically must use
  this module), conditional close-pulse in `/close`, hermes on-demand surfacing. Habitats are
  operator-private (gitignored).
- **Federation map** — `@org-os/federation-map`, an interactive map of an instance's external
  world (ring 1 instances · ring 2 frontier peers-of-peers · ring 3 sources/ecosystems), plus the
  kms data plane behind it (`render map`, `federate frontier`, offline vault artifact).
- **kms + quilt** — `@org-os/kms` binds `@regen-commons/toolkit-framework` into org-os as both a
  module and the default knowledge profile.
- **Cloudflare OS integration M0–M2** — the `gatekeeper-org-os` adapter, a pure page core shared
  with `page-shim`, GitHub/memory substrates, and the org-dashboard gadget. First tracked module.
- **graphify integration** — knowledge-graph ingest via `graphify export --wiki` +
  `compile:knowledge`, with `graph:status` / `graph:gaps` surfaced in the dashboard.
- **Autopoiesis Phase 2** — cascade closure: the 10-stage `scripts/sync-upstream.mjs`,
  `scripts/validate-identity.mjs`, and the `genesis_commit` / `last_sync_commit` lineage stamp.

### Changed

- **One versioning story.** `version:check` now reads **five** surfaces, not three — `package.json`,
  `federation.yaml`, `CHANGELOG.md`, root `VERSION.md`, and the `MASTERPLAN.md` header. The two it
  could not previously see were the two that were wrong: `VERSION.md` said `1.0.0` and
  `MASTERPLAN.md` said `2.0.0` while the framework was on `0.5.0`. Both corrected.
  `docs/VERSIONING.md` rewritten around the `0.x` line: `0.minor` is a milestone counter, `1.0.0`
  is reserved as a claim rather than a number, and `3.x` is demoted to Historical.
- **`clone-framework.mjs` no longer produces a broken instance.** It emitted one with 7 doctor
  blockers seconds after creation. It now renders the instance's own `.well-known/dao.json`,
  strips the framework's generated `.well-known/*.json` and CHANGELOG, reads the framework version
  instead of hardcoding `3.5`, writes the canonical upstream URL rather than a legacy spelling,
  and drops npm scripts pointing at files the instance never receives.
  `tests/clone-framework-health.test.mjs` fails the build if any of it regresses.
- **CI enforces the release gate.** `validate.yml` runs `npm test` and the site build/tests, with
  the stale soft-fail on `validate:schemas` removed.
- **Branch topology cleared to `main`.** Nine branches and five worktrees retired behind 18
  `archive/*` tags, each annotated with its restore command; proof in
  `memory/reports/branch-triage-2026-08-28.md`.
- **The vault-safety guard** stopped over-matching: `clean` / `stash` / `reset --hard` are matched
  only in git subcommand position, so pathspecs and commit messages naming them no longer trip it.
- **Status debt cleared** — `MASTERPLAN.md`'s Activations section (a v2-era checklist long after
  every item shipped) now points at the live queue; `docs/SETUP-PATHS.md` reduced to an honest
  stub; the README states one recommended bootstrap path and how to verify it.

### Removed

- `MASTERPROMPT.md` — superseded by `MASTERPLAN.md` + `AGENTS.md`.
- `npm run quartz` and `npm run setup:cursor` — both pointed at files that have never existed in
  this repository's history, and `setup:cursor` was documented in two places as if it worked.

### Known issues

Shipped knowingly and documented rather than quietly.

Two **data-loss** defects in the kms layer, found by production use in `refi-dao-os` and
recorded in its framework-feedback ledger:

- 🔴 **`kms store` silently overwrites objects sharing a title-slug** (ledger B5) — at scale this
  loses knowledge objects without an error.
- 🔴 **kms provenance criticals** (ledger section D, two items).

**Disposition (WS-F4):** the fix targets **v0.5.1**, and these items **gate v0.6 Active-1**
(downstream propagation) — the fleet is not synced onto a knowledge store that can lose data.
Data loss is exempt from the portfolio freeze table. Both instance feedback ledgers are now
registered as recognized upstream inputs in `docs/SKILL-PROMOTION.md`.

One architectural finding from the release's own acceptance run (WS-H, 2026-08-28 —
`memory/reports/ws-h-acceptance-2026-08-28.md`):

- 🔴 **A full `doctor sync` cannot yet sync any real instance.** Stage 5 delegates to
  `scripts/sync-upstream.mjs`, whose `git pull --rebase upstream main` assumes the instance is a
  *fork* of the framework — but every real instance is a *scaffold* with its own root commit
  (verified six-for-six), so the rebase conflicts and leaves the repo mid-rebase. The lineage
  stamps record the true provenance; git history does not. The v0.5 reliability claim is
  therefore **`assess` + `sync --dry-run`**, both proven against the live fleet.

**Disposition (operator decision 2026-08-29, per the WS-H report's option 2):** replace the
history-based sync with a **file-level overlay** (framework-owned paths copied, instance-owned
paths untouched, lineage stamp recording the applied framework commit — the primitive
`sync-packages.mjs` already uses) in **v0.5.1**, then re-run WS-H acceptance in full. Fleet
propagation stays v0.6 Active-1, already gated on the kms items above.

Also known, and *not* fixed here: `npm run setup` (the in-place wizard) remains TTY-only and has
not been re-tested end to end since the 2026-08-21 clean-room run. Use `clone:framework`.

### Follow-ups (flagged, not done here)

- Downstream instances still record legacy `framework_version` values (`3.0`/`3.5`). Propagation
  across the fleet is v0.6 Active-1, gated on the kms items above; `doctor sync` is the vehicle.
- Six different repository names have circulated as "the framework" and every instance declares a
  wrong one. All six are recorded in `packages/instance-doctor`'s `KNOWN_WRONG_UPSTREAMS`;
  reconciling the repositories themselves is a separate operator action.

## [3.5.0] — 2026-05-16

The "Consolidation + Ready for Real Orgs" release. Formalizes ~12 months of accreted skills, packages, scripts, and structural innovations across the framework and downstream instances into a single coherent release. Plus the missing machinery (reliability layer, package lifecycle, cloning engine, cascade closure) that makes the framework genuinely self-serve.

### Consolidation backbone (Tier 1)
- 9 superpowers-* skills (brainstorming, executing-plans, finishing-a-development-branch, requesting-code-review, subagent-driven-development, systematic-debugging, test-driven-development, using-git-worktrees, writing-plans).
- 3 expertise skills: expert-feynman, karpathy-guidelines, initialize.
- 2 host-integration packages: hermes-integration (Hermes runtime tool + skill bundle), opencode-integration (npm plugin + 5 slash commands: /dashboard, /initialize, /org-projects, /org-decisions, /org-this-week).
- 5 promoted P0 skills from instances (≥2 adoption): frontend-design, artifacts-builder, skill-creator, mcp-builder (Anthropic-vendored, generalized); meeting-notes-transcription-fixer (framework-authored).
- 5 promoted P0 scripts (≥3 instance adoption, mostly byte-identical): compile-knowledge, index-linked-repos, lint-knowledge, normalize-kb-frontmatter (refactored to load aliases from data/knowledge-aliases.yaml), update-knowledge-index.
- Hub vault-safety pattern promoted to framework: scripts/vault-snapshot.mjs, scripts/vault-audit.mjs, docs/VAULT-SAFETY.md (193 lines: iron rules + safe pattern + 7-layer recovery runbook + 2026-04-25 incident case study).
- scripts/check-divergence.mjs — advisory md5 comparison across instances vs framework canonical.
- scripts/page-shim.mjs — transitional bridge for `npm run page <id>` (renders 7 pages until TUI ships in v3.6+).
- Matrix integrity pass: data/skills-matrix.yaml rewritten with honest promotion_status; data/packages-matrix.yaml extended with `lifecycle_status` field (active/dormant/planned/retired). docs/SKILL-PROMOTION.md extended with Script-Level Reconciliation section + Known Divergences table.

### Operator-facing surface (Tier 2)
- System reliability layer: docs/RELIABILITY.md, scripts/selftest.mjs aggregator, scripts/install-hooks.mjs + .github/hooks/pre-commit.sh, .github/workflows/{validate,drift}.yml.
- Version triplet check: `npm run version:check` verifies package.json, federation.yaml, and CHANGELOG.md all agree.
- Skills section: scripts/lib/discover-skills.mjs walker, scripts/generate-skills.mjs → SKILLS.md + .well-known/skills.json, /skills slash command.

### Real-org-ready machinery (Tier 3)
- Package integration: docs/PACKAGE-LIFECYCLE.md, scripts/sync-packages.mjs (TDD, 5 tests).
- One-pager templates: templates/render.mjs (~95-LOC mustache renderer, 9 tests), templates/README.{framework,instance}.md, templates/GETTING-STARTED.md, templates/partials/{cheatsheet,federation}.md, scripts/render-templates.mjs.
- Cloning engine: scripts/clone-framework.mjs (8-stage non-interactive bootstrap, 4 tests).
- Acceptance test: bread-coop-os bootstrapped end-to-end (registered in data/instances.yaml as framework_version: "3.5").

### Cascade machinery (Tier 4)
- Autopoiesis Phase 2 (Loop C cascade closure): scripts/sync-upstream.mjs (10-stage pull-based sync with vault-safety + .sync-freeze guard + receipt logging), scripts/validate-identity.mjs (IDENTITY.md ↔ federation.yaml agreement + lineage stamp shape).
- Lineage stamp in federation.yaml.metadata: `genesis_commit` (immutable, 40-hex SHA from framework's root commit) + `last_sync_commit` (mutable).

### Changed
- Validator: fixed long-standing bogus "federation section" check; added section 9 enforcing lifecycle_status + promotion_status enum values; pre-release version exemption.
- IDENTITY.md type narrowed to controlled vocabulary "Project"; validate-identity now enforces agreement with federation.yaml.identity.type.
- BOOTSTRAP.md gained "Quick Path: Cloning Engine (v3.5+)" section.
- AGENTS.md gained top-level "Workspace Safety" section.
- README.md regenerated from templates (replaces "GitHub-based operational workspace template" framing).
- 28 skills now in framework (up from 11 in v3.0); 11 packages (up from 9).

### Added (framework infrastructure)
- .github/workflows/{validate,drift}.yml — CI on push/PR + weekly scheduled drift report.
- .github/hooks/pre-commit.sh — installable via `npm run install:hooks`.
- tests/ directory with 23 node:test cases.
- npm scripts added: vault:snapshot, vault:audit, knowledge:{compile,index,lint,normalize,update-index}, check:divergence, selftest, version:check, install:hooks, generate:skills, sync:packages, render:templates, clone:framework, test.

### Fixed
- Duplicate `initialize` entry in package.json scripts.
- Missing .well-known/dao.json (was only .template).
- Pre-commit hook tolerates missing scripts/validate-identity.mjs (was hard-failing before P12 landed it).

## [3.0.0] — 2026-04-24

First tagged release under the proper versioning system. Consolidates the work done since the v2.0.0 launch and inaugurates org-os as a self-hosting, multi-instance orchestration hub.

### Added

- **Versioning system.** `docs/VERSIONING.md` policy, this `CHANGELOG.md`, `scripts/update-version.mjs`, `scripts/migrations/`, and a `validate:structure` consistency check.
- **Self-hosting inauguration.** Stubs in `SOUL.md`, `IDENTITY.md`, `USER.md`, `HEARTBEAT.md`, `MEMORY.md` replaced with real org-os-development content. `BOOTSTRAP.md` gained a bootstrap-done note.
- **Instance orchestration layer.** Three new framework-only registries: `data/instances.yaml` (per-instance state), `data/skills-matrix.yaml` (cross-instance skill catalog), `data/packages-matrix.yaml` (cross-instance package catalog). Documented in `docs/DATA-MODEL.md` → "Framework-only registries".
- **`npm run analyze:instances`** — scans every downstream instance for drift, writes a dated report to `memory/reports/`.
- **`workstream` frontmatter field** on all plans in `docs/agent-plans/`. Ties specific plans to long-lived workstreams in `data/projects.yaml`.
- **`docs/SKILL-PROMOTION.md`** — criteria and workflow for promoting skills from instance-local to framework-canonical.
- **`docs/agent-plans/README.md`** — documents the plan-pipeline conventions.
- **Three new workstreams in `data/projects.yaml`:** `instance-orchestration`, `skill-promotion`, `opal-rollout`, `operator-interfaces`.
- **Four new scoping plans:** `obsidian-interface`, `obsidian-canvas-interface`, `versioning-system`, plus earlier `framework-dashboard-template`.
- **`dashboard.yaml` custom sections** for instances, skill-promotion candidates, and package-promotion candidates (tuned for the framework/orchestration-hub view).
- **`federation.yaml` rewired** to reflect framework-upstream + orchestration-hub role. All 5 known downstream instances enumerated: `refi-bcn-os`, `refi-dao-os`, `dao-os`, `openclaw`, `regen-coordination-os`.
- **`scripts/initialize.mjs` extended** to load ideas, instances, and skill candidates into the state payload.

### Changed

- **`package.json.version`** bumped `2.0.0` → `3.0.0` to reconcile with `federation.yaml.metadata.framework_version` which had already moved to `3.0`.
- **`federation.yaml` v3.0 spec** formalized: `identity.role` field, `downstream` array with per-instance `cloned`/`local_path`/`sync_direction`, `agent.skills` aligned with the actual `skills/` directory (10 entries, previously listed 6).
- **`/initialize` behavior** now controlled by `dashboard.yaml` sections (started in v2 via commit `1b2f7e4`; formalized here). Sections can be toggled and reordered without code changes.

### Fixed

- `federation.yaml` agent skills list no longer drifts from reality.
- `scripts/initialize.mjs` no longer emits empty `ideas` / `instances` arrays when those registries are populated.

### Breaking

- Downstream instances should run `npm run migrate` to pick up the `workstream` frontmatter convention and (if they host the framework-only registries) seed them.
- The migration path is documented in [`docs/migrations/v2-to-v3.md`](docs/migrations/v2-to-v3.md).

## [2.0.0] — 2026-04-06

Framework standards release. Published as the foundation all v2 instances build on.

### Added

- **v2.0.0 framework documentation suite:** `docs/FILE-STRUCTURE.md`, `docs/DATA-MODEL.md`, `docs/AGENTIC-ARCHITECTURE.md`, `docs/SKILL-SPECIFICATION.md`, `docs/FEDERATION.md`, `docs/OPERATOR-GUIDE.md`, and more.
- **13 canonical data registries** with schema templates: `members`, `projects`, `finances`, `governance`, `meetings`, `ideas` (required); `funding-opportunities`, `relationships`, `sources`, `knowledge-manifest`, `events`, `channels`, `assets` (optional).
- **EIP-4824 schema generator** — `scripts/generate-all-schemas.mjs` emits `.well-known/*.json` from `data/*.yaml`.
- **Plan pipeline** — `docs/agent-plans/` with `scoping → queued → active → completed` lifecycle (commit `d1028ec` / `c80b3dc`).
- **10 core skills:** `bootstrap-interviewer`, `capital-flow`, `funding-scout`, `heartbeat-monitor`, `idea-scout`, `knowledge-curator`, `meeting-processor`, `org-os-init`, `schema-generator`, `workspace-improver`.
- **Session lifecycle** — `/initialize` and `/close` slash commands powered by the `org-os-init` skill.
- **`scripts/validate-structure.mjs`** — validates an instance against the canonical spec.

## Pre-v2.0.0

Incubation. See git history for granular changes. Notable milestones:

- `ef40d06` — first `/initialize` dashboard command with Notion integration.
- `a31b336` — full session lifecycle with apps, auto-sync, and `/close`.
- `ff5f568` — unified agent models framework.
- `a2feec4` — egregore, koi, opal integrations landed.
- `12ef2f9` — 4 Regen agents + knowledge initiation plan.

[Unreleased]: https://github.com/regen-coordination/org-os-template/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/regen-coordination/org-os-template/compare/v0.7.6...v0.8.0
[0.7.6]: https://github.com/regen-coordination/org-os-template/compare/v0.7.5...v0.7.6
[0.7.5]: https://github.com/regen-coordination/org-os-template/compare/v0.7.4...v0.7.5
[0.7.4]: https://github.com/regen-coordination/org-os-template/compare/v0.7.3...v0.7.4
[0.7.3]: https://github.com/regen-coordination/org-os-template/compare/v0.7.2...v0.7.3
[0.7.2]: https://github.com/regen-coordination/org-os-template/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/regen-coordination/org-os-template/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/regen-coordination/org-os-template/compare/v0.6.2...v0.7.0
[0.6.2]: https://github.com/regen-coordination/org-os-template/compare/v0.6.1...v0.6.2
[0.6.1]: https://github.com/regen-coordination/org-os-template/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/regen-coordination/org-os-template/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/regen-coordination/org-os-template/compare/archive/v3.5.0...v0.5.0
[3.5.0]: https://github.com/regen-coordination/org-os-template/compare/v3.0.0...v3.5.0
[3.0.0]: https://github.com/regen-coordination/org-os-template/compare/v2.0.0...v3.0.0
[2.0.0]: https://github.com/regen-coordination/org-os-template/releases/tag/v2.0.0
