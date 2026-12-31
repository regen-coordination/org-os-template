# @org-os/portals

A portal is a public page for an account, a group or a network, drawn from what it has already published on its own
account on the open social web (AT Protocol). The page reads the records where they live, shows only what lies outside
every boundary the group drew around its members, and is built as plain static files anyone can host.

## Quickstart

In an empty folder, with Node 22.13 or later. Until the packages are on npm, they install from the portals repository's
release pages: this package from 0.5.0, the show rule from 0.6.0 (its own release) and the core from 0.1.0.

```bash
R=https://github.com/luizfernandosg/portals/releases/download
npm init -y
npm install $R/portals-v0.1.0/org-os-atproto-core-0.1.0.tgz $R/show-rule-v0.6.0/org-os-show-rule-0.6.0.tgz \
  $R/portals-v0.5.0/org-os-portals-0.5.0.tgz
npx portals new our-page --starter group --account <your organisation's DID>
touch names.txt
npx portals build our-page --out site --names names.txt --preview
```

`new` writes the portal file, `portals/our-page.yaml`, in this folder (with `--repo <folder>`, in that folder: `<folder>/portals/our-page.yaml`),
says the path it wrote and that nothing is committed, and prints the line that builds it. For every
starter that line builds a **preview**: its page carries a mark on screen, first on the page, saying it is not
published, and a preview is never indexed. The public build is the same line without `--preview`. The folder `--out` names must be empty or not there yet. The page lands in a `site/`
folder inside it, as plain static files: `<out>/site/` is the folder to host, here `site/site/`, with `index.html` at
its top; nothing else is written into `<out>/`. A group's public build needs a name on its account: the organisation's profile record, which org-os publishes, or else
the display name on the account's ordinary profile (`app.bsky.actor.profile`). That display name is whatever the account's
holder typed: it is checked by the names list and the amount rule like every word the page draws, and the page and the
build say, once, that it is named from it, as does every board's own page that draws it. Where both are there, the organisation's profile names the page; no handle
and no description of the ordinary profile is read, and only its record at `self`. A name, either kind's, is drawn
without the characters that turn or hide what is around them (joiners kept), and
one of nothing seen is no name.

`names.txt` holds one name or @handle a line that nothing the build writes may show. It stays on this machine and is never
copied into the build. A group with no people file writes it by hand: the names of the people its notes or pages
might name who have not said yes to being shown, and their @handles, one a line. An empty file checks against none:
it says the list was asked for, not that the page names nobody. `new` does not write it. A name and an @handle are looked for
in what a note shows and in every file of the build, but two kinds: the package's own files (its sheets, fonts and
scripts, known by their sha256; in the org-os Hub's build, the Hub's own app files too) are not read again, and a file that is not text (a picture, a group's own font) is not
read but counted, and the build's line says how many (`portals build`'s line, the tile's, and the Hub's
build, publishing and screen). Whoever the page is meant to name, the group itself included, is
left off the list: the file has no line that allows a name. A refused build says which line of the list it met, by its
number, never its words; a note's caveat that holds a listed name also says the note's place (`shelves 1, note 2`).
A line `never: <word>` names a word that must never show, anywhere on the page or in any file of the build it reads. Two notes or records drawn one after the other that together make a listed name: the later is
left out, and the build line counts it.

Each starter's `new` prints its own line, a preview: `library` and `collection` build as they are (a preview with no
`--index` leaves out, and says, the boards that read the network's index; a public build needs it); `network` adds `--index` and `--leave-off <the leave-off list>`. Before a collection's, a network's or a group's page of an instance is published,
its file's `leave_off` needs the address of a page where a group can ask not to be shown: each of those starters carries
the line, commented, and a public build of the group or collection starter as written is refused until `leave_off` is set.
Any page whose file gives `leave_off` shows the line, one that draws only the group's own notes too; `project` needs an org-os
instance (`--repo <folder>`): its file is written into that folder, and its line builds from it with the same `--repo`,
the folder quoted where a shell would read it otherwise. `--index` takes the network's index folder or a snapshot of it: in the portals repository, at its root, `npm run index:rebuild` makes the network's index and `npm run index:snapshot` then a snapshot of it; neither is part of this package.

A snapshot is a folder: `snapshot.json` (when the network was read, its accounts, and a sha256 for each other file),
`records/` (each collection's records), and where it was read, `certified/` (groups and their updates) and
`libraries/`, and `links/state.json` where the index follows links. Every file is checked against its sum before anything is read. A snapshot older than 14 days is refused,
in a preview too: a group that asked to be left off after it was read would still be on it; read the network again.
Ties between groups are the index's own: a map board and a networks board draw them from `links/state.json`, never from
the link records again. A tie the index says both sides state (`mutual`) is drawn as said by both; one it says one side
states (`claimed`) as that side's saying, from it: on a networks board, "says it is a member (the network does not say
so)"; one whose other side could not be read (`unknown`), or that no side states any more (`withdrawn`), is not drawn.
A snapshot without `links/state.json` draws no tie, and the build says so for each map and networks board, by its place, with the command that writes them. Read from the network's index folder instead, the same states are
made by the same function the index writes them with (an account the index has no address for counts as never read).
This package ships an invented one, `samples/snapshot` (every group, record and address in it made up, on `.example`
names), marked `sample: true`: to see the page before the network's members publish, this package's `samples/snapshot`
folder builds a preview (--preview); its age is not asked, and a public build refuses it. Only this package's own file
is taken as the sample, known by its sha256: a snapshot marked `sample: true` by hand is held to the 14-day rule like
any other, in a preview too.

The command also has `portals tile <build folder> --out <folder> --name <name> --names <file>`, which packs a built page
as a tile and publishes it nowhere. It always needs `--names <file>`, an empty file being a list that says nobody is on
it, and without one it is refused before anything is read. Every file it packs that is text and its own record are read
first; a file that is not text, a picture or a font, is not read but counted, and its lines say how many, and how many
names the pages were checked against. And `portals publish <name> --dry-run` shows the record readers would find the page by.
For a file whose `about` is an account, the dry run first reads which profile names it (nothing else, and nothing is
written), and says whether the page is listed in discovery and why: a page named from its account's ordinary profile is
listed only where its file says `listed: true`, never by default; any other page is listed unless the file says
`listed: false`. Such a page's dry run takes `--names <file>`, as its build does, and refuses what its build would.

A calendar board draws what is coming from the day it is built (`portals build` builds on today): ten events, or as
many as `source: { calendar: { url: <address>, limit: <1 to 50> } }` says.

## Publishing at your own address

A page needs no particular host. A portal file can name only the address the page will live at:

```yaml
publish: { url: https://our-group.example }
```

Put `<out>/site/` on any static host at that address. `portals publish our-page --dry-run` shows the record readers
would find the page by and says the page is the group's to host there; nothing is sent anywhere. `portals publish`
without `--dry-run` refuses it: there is nowhere for it to send the page. Sending the record to the group's account is
another command's, `portals record` (below). A file can name a GitHub Pages repository instead, with
`target: github-pages` and `repo: <owner>/<name>` beside `url`.

A page is drawn at a domain's root and below one alike (`https://our-group.example/commons`, a GitHub
project page): it names its sheets, their fonts and its script from its own folder, never from the domain's root.

When the file keeps its `publication`, the address of its record on the group's account
(`at://<your organisation's DID>/site.standard.publication/<key>`), readers check whose the page is by asking for that
address at the page's domain, at a place that depends on where the page lives:

- **At a domain's root**, such as `https://our-group.example`: a public build writes it to
  `<out>/site/.well-known/site.standard.publication`, as plain text, and one block in `_headers` asks the host to send it
  as text. It is never in a preview.
- **At an address with a path**, such as `https://our-group.example/commons`, or a GitHub project page,
  `https://<owner>.github.io/<repository>`: readers ask at the domain's root with the path appended,
  `https://our-group.example/.well-known/site.standard.publication/commons`. That is outside this folder, so the build
  writes no file there; it says the exact address instead, and `portals publish --dry-run` says it too. Whoever holds
  the domain's root serves the record's address there, as plain text.

The file ties the page at that address to the record on the group's account, so a reader that finds the page can check
whose it is: your host must serve it at exactly that path. The record keeps the page's address with no trailing slash.
On GitHub Pages published from a branch, put an empty `.nojekyll` file at the top of the published folder (`<out>/site/`)
before uploading: without it, GitHub leaves out folders whose names begin with a dot. A GitHub Pages site on its own
domain is served at that domain's root. Other hosts may too; after uploading, open the address and see that it answers.

## The portal's record

Readers find a public page by its record on the group's own account, a `site.standard.publication`. The command writes
it:

```sh
npx portals record our-page
ATPROTO_APP_PASSWORD=<an app password> npx portals record our-page --apply
```

With no flag it only shows: the record, the account it goes to (the file's `about:`, a DID or a handle), the server
that account's DID document names, and whether it would create a record or update the one the file keeps. Nothing is
written. A handle counts only where the DID it names names it back in its DID document; otherwise give the DID. Run it
without `--apply` first, and read its `account:` and `server:` lines: they say where the password would go. With
`--apply` it signs in and writes:

- **The password** is an app password made for the account on its server, never the account's own. It is read from
  `ATPROTO_APP_PASSWORD` only, never from the file, and never printed. Without it the command says it is not signed in,
  and contacts nothing.
- **The first write** makes a new record and adds its address to the end of the file, as
  `publication: "at://<the account's DID>/site.standard.publication/<key>"`. Keep that line: it is how the next run
  finds the same record. Nothing else in the file changes, and the file is written only if it has not changed since
  the command read it; otherwise the command says the address for you to add. If the write fails after sign-in, the
  command names the address it tried: look at the account before running it again, and if the record is there, add
  that `publication:` line to the file yourself, so that the next run updates it. The file is written to a copy beside
  it and moved into place; when that fails, nothing is left beside it.
- **Later writes** read the record first, and write only when what the engine makes of it differs (its `url`, `name`,
  `description` and `preferences.showInDiscover`); otherwise they say it is unchanged. Everything else a record holds,
  such as an `icon` or a `basicTheme` a writing tool gave it, is kept as it is, and the command names those fields. A
  description is taken out only where the file gives none. A kept address on another account than the one signed in,
  or one holding a record that is not a publication, is refused; so is a sign-in that turns out to be for another
  account than the file's, before anything is written.
- **One publication per site:** a portal's record is its own, never the blog's. Where the record at the kept address
  names another address, an update is refused unless `--moved` says the portal moved there. `--moved` takes no
  address: it approves the move the command shows, on that run.
- **The session** is closed when the command is done, written or not.
- **After a write** the record is read back from the server; a difference is a failure, said as one. The command then
  says where readers ask for the file that ties the page to the record (above): at a domain's root, the next public
  build writes it. The group's site is not fetched.

`listed: false` writes the record with `showInDiscover: false`: it is still written. A members' portal, a page built
as a preview only, a file with no `publish.url` or no `about:`, and a record whose words the list given with `--names`
refuses, are refused before anything is sent.

This version does not delete a record. A group deletes its own, signed in to its account with any tool that can delete
an AT Proto record: the repository is the account's DID, the collection `site.standard.publication`, the record key the
last part of the file's `publication:`. Then take `publication:` out of the file, and the tying file off the host.

## A page inside another site

A page can sit in a folder of a site that is already there, such as a person's own page at
`https://their-site.example/practice/`. Three things are for that:

- **`workings: false`** at the top of the portal file leaves off what shows how the page is made: each board's switch
  between drawings, the line saying where it reads from, and the foot. Each board draws in its `variant` (or its kind's
  first), with everything it holds. Unset or `true`, they are drawn.
- **`portals build <name> --out <folder> --under-path`** builds for a path under a host. It writes no `_headers` and no
  `robots.txt`, which a server reads only at a domain's root. The page is `index.html` alone, with no copy as
  `portal.html`. The host's own headers and `robots.txt` apply, and a preview built so still carries its noindex line in
  the page. A file whose `publication` is kept at a domain's root is refused with it, since that file lives at the root.
  A tile of such a build is made with `portals tile <folder> --entry index.html`.
- **A list item may link an email:** its `href` may be `mailto:` and one address, with nothing after it (no subject, no
  copy, no second address), as in `{ title: Email, text: hello@our-group.example, href: "mailto:hello@our-group.example" }`.
  A page that was read (`read:`) keeps an `https://` address.

Every page leaves its stylesheets without comments (the package's own sheets ship without them too), and a public page's head names the version that made it:
`<meta name="generator" content="portals 0.5.0" />`.

## A library's own notes

A board with `library: { own: true }` reads an org-os instance's own library, built with `--repo <the instance>`: a note
is drawn when it is both in `data/kb/` (its own record) and in `public/api/<kind>.json` (what the library published).
kms writes `public/api/` when it publishes, `org-os-kms publish --apply` in the instance, unless its `kms.yaml` says
`publish: { static: false }`; a note that is not there is not drawn. With `subjects: N` on a collections board, the
notes are grouped by subject, a note's `domain` being one subject or a list of them, and in one of the six looks each
subject is a tile, its first notes on its face, that opens its own page, the subject's notes drawn as the library's
table draws them. A subject is drawn by its label where the portal file gives one, on the board's source:
`library: { own: true, subjects: 12, labels: { baix-llobregat: Baix Llobregat } }`, each label checked as every word
the page draws; else by its slug, hyphens as spaces and its first letter raised. A label no note carries is said by the
build, never refused. A label or a slug of nothing but hyphens, underscores and spaces is refused, in the file's place. A subject or label that holds a name on the names list is left out, its notes kept under their
other subjects, and the build says how many subjects. A subject whose slug is nothing but hyphens is no subject: it is
left out the same way, and the build says how many notes carried one. A subject board opens on its tiles,
or on its table with `variant: table`; no other variant is taken. A public build reads a subject from the published
copy only; a preview may read it from `data/kb/`. A board with `preview: true` is drawn only in a preview: the collection starter has one,
the instance's own library by subject, and a public build leaves it out and says so.

A note on the file's own shelves may give `published: <day>`, the day its library published it: a `record` board of the
shelves then runs by that day, newest first (by the day read where a note gives none). The day each row shows is still
the day it was read, never the day published.

## A Writing board

A board of kind `writing` draws posts people wrote in their own tools and published as
[standard.site](https://standard.site) documents (`site.standard.document`), read from the accounts that hold them:

```yaml
  - kind: writing
    source: { writing: { publications: ["at://did:plc:…/site.standard.publication/<key>"], accounts: ["someone.example"], limit: 12 } }
```

It names publications by their address, accounts by their DID or their handle, or both: from 1 to 20 in all. `limit`
is how many posts it draws, from 1 to 50, twelve where it says none. Posts are drawn newest first, each once, however
many of the names lead to it. No starter has a writing board: a group writes these two lines into its file.

- **A named publication is read on its own account only.** The board lists the documents on the publication's own
  account whose `site` is the publication's address. A document of that publication written on another account is not
  found: AT Proto has no way to ask for a publication's documents without an index, and the board reads none. To draw
  one, name the account that wrote it.
- **A named account:** every document on it, each read with the publication its `site` names. A handle is read from the
  handle's own `https://<handle>/.well-known/atproto-did`.
- **What a post shows:** its title (cut at 120 characters), its description (cut at 280), the day it was published, up
  to three tags, the link, the publication's name (cut at 60) (or, for a loose post whose `site` is an address, that site's host), and the account that wrote it,
  by its handle, where the handle is verified both ways (the account's DID document names it, and the handle's own file
  names the account). Never a display name, never its contributors, never its cover picture or its text: the page links
  out to the post.
- **Not for people who are not signed in.** An account's profile is read before its posts. Where it carries the label
  asking not to be shown to people who are not signed in (`!no-unauthenticated`), or cannot be read, none of the
  account's posts is drawn, and the build says so by the account's place in the list. An account with no profile record
  is read as any other: one whose profile read answers that the record is not there, and whose own list of collections
  holds none. Any other failure to read it counts as "cannot be read", and so does a profile whose labels are not as
  their type says, whose value is not an object, or whose answer is not that account's own profile record. Where the board's minute runs out on that read, nothing of the account is drawn either, and the build
  says the board's time to read ran out.
- **Listing.** A publication the file names is read whatever its `showInDiscover` says: the group named it. A post is
  never drawn from a publication on another account whose `showInDiscover` is `false`.
- **Checked whole, then cut.** The name check and the amount rule read the whole title, description and publication
  name, as drawn and as the record writes them, (a description by the rule for a longer text, `statesAmountInText`); a post they refuse is left out, never drawn cut short of the name.
- **Time.** A board's reads together take at most a minute, a hard stop; past it nothing more is read, and the build says how many
  posts were left out for it. The show rule decides which of the two types are read at all.
- **Only this board draws them.** An account board may not name `site.standard.document` or
  `site.standard.publication` as its collection, and neither is drawn by any other board.
- **Its address** is the publication's `url`, or the loose `site`, with the post's `path` after it. A post with no path,
  an address that is not a public `https://` one, or a publication that cannot be read is left out.
- **Verified, or marked.** A publication is verified by its site's `/.well-known/site.standard.publication` file (with
  the publication's path after it, where its address has one), read once a build: it must hold the publication's
  address. A loose post is verified by a publication of its own account at that same site, where there is one; else
  its own page is read once, and must carry `<link rel="site.standard.document" href="at://…">` naming the post, in its
  `<head>`, as a tag of its own (never text inside another tag's attribute) and outside any script, style or comment. The page is read only at the post's own address: a `path` with a
  query (`?`) or a fragment (`#`) is not read, and the post is marked. A board reads at most as many pages as it draws. A post that names a publication on another account than its own is
  checked by its own page too: a publication's file vouches for the publication, not for posts other accounts write
  naming it. A post that passes neither is drawn with the words *not verified* beside it.
- **Left out, counted, never named:** a post or a publication that carries a self-label (its `labels`), a post whose
  date is to come or is not a date, one with no title, and one whose title, description, tags, publication name, site,
  handle or address holds a name on the names list, or whose title or description states an amount. The build says how
  many, and why, never which. A named account or publication that cannot be read is said by its place in the list, and
  the rest is drawn.
- An account holding more posts than a page reads (1,000) is drawn from the newest of those read, and the board says so.
- A members' portal draws a writing board as a public one; a writing board is never a members' board (`layer: member`
  is refused on it).

## A News board

A board of kind `news` draws a group's own short posts (`app.bsky.feed.post`, the posts Bluesky and other AT Proto apps
write), read from the accounts the file names:

```yaml
  - kind: news
    source: { news: { accounts: ["did:plc:…", "ourgroup.example"], limit: 10 } }
```

It names from 1 to 5 accounts, by their DID or their handle. `limit` is how many posts it draws, from 1 to 30, ten where
it says none. Posts are drawn newest first, by their record key, as cards. No starter has a news board: a group writes
these two lines into its file.

- **What it reads.** Only the accounts named: on each, its posts, a page at a time, newest first, until it has as many
  as the board draws (at most 1,000 records an account; where an account holds more and fewer were kept, the board says
  it draws the newest of those read). Reposts are another kind of record and are never read. A handle is read only
  where it is tied to its DID both ways: its own `https://<handle>/.well-known/atproto-did` names the DID, and the DID's
  document names the handle back. Otherwise the build says to write the account's DID in the file instead. The show
  rule decides whether posts are read at all.
- **What a card shows:** the post's text, as plain text: a link in it (https only) is drawn with its address, never as
  markup the post carries; the day it was posted, which leads to the post itself
  (`https://bsky.app/profile/<did>/post/<key>`); its pictures, each only with its alt text; an outside link it carries,
  by its title and its host, never its picture. A video, or anything else of the post that is not drawn, gives the card
  a line saying to see the post.
- **The alt rule.** A picture is drawn only with the alt text its writer gave it. A picture with none is left out of its
  card, and the build counts it; the post stays. A picture with alt text is read from the account's own server
  (`com.atproto.sync.getBlob`) and carried into the build as the page's own file, at most 512 KB, as a dataset's preview
  is; one that cannot be read, is larger, or is not a png, jpeg, webp, gif or avif is not drawn, and counted. Only a
  build that writes files carries pictures.
- **Pictures without their metadata.** Every picture a build copies (a post's, a dataset's preview, a picture the
  portal file names from the group's own folder) is written only
  with what it says about where, when and how it was made taken out: EXIF with its GPS tags and thumbnail, XMP,
  comments, text chunks, and its ICC colour profile (which carries a creation date and a device), so a browser reads the
  picture as sRGB. JPEG, PNG, WebP and GIF are cleaned by their own structure; an AVIF, or a picture that is not
  what it says it is, is not copied, and is counted as not kept; one of the group's own is not carried, its item drawn
  with its caption, and the build line names its file. A News picture is read within the board's minute,
  like every other read of the board. The cleaner is exported as `@org-os/portals/pictureClean`. Known: an SVG the group keeps is
  carried as the group wrote it; its own metadata and anything inside it are the group's to check.
- **No counts.** Likes, reposts and replies to a post live on other accounts and need an index to count: a card shows
  none of them.
- **Not for people who are not signed in.** An account's profile is read before its posts. Where it carries the label
  asking not to be shown to people who are not signed in (`!no-unauthenticated`), or cannot be read, none of the
  account's posts is drawn, and the build says so by the account's place in the list. An account with no profile record
  is read as any other: one whose profile read answers that the record is not there, and whose own list of collections
  holds none. Any other failure to read it counts as "cannot be read", and so does a profile whose labels are not as
  their type says, whose value is not an object, or whose answer is not that account's own profile record. Where the board's minute runs out on that read, nothing of the account is drawn either, and the build
  says the board's time to read ran out.
- **Left out, counted, never named:** a reply; a post that quotes another; a post that mentions an account, or links
  to another account's profile or post (`bsky.app/profile/…`, or an `at://` address not its own) (it names somebody
  else); a post with more than 100 links, mentions and tags (more than a page reads, so never drawn with its tail
  unread); a post that carries a self-label; a post whose date is to come or is not a date; a post with no text
  and nothing to draw; a post whose text, alt texts, outside link's title, tags or addresses hold a name on the names
  list; and a post whose text states an amount (read by the show rule's rule for a longer text, `statesAmountInText`, in
  overlapping windows, so a post longer than a title in units is read, not refused for its length). The check reads the whole text and title, both as drawn (whitespace made one space) and as written, and the amount
  rule also each picture's alt, the outside link's title and the tags; a text is drawn up to 1,000
  characters and a link's title up to 120, cut only after the check passes. The build says how many, and why, never which. An account that cannot
  be read is said by its place in the list, and the rest is drawn.
- **Known:** the mention rule reads links to `bsky.app` and `at://` addresses only. A link to another account's
  profile on another client's site is not seen as naming somebody, and the post is drawn.
- **Known:** an address written as bare text, with no link facet, is not read as naming another account, on News as on
  Photos: only the names check and the amount rule read those words.
- **Time.** A board's reads together take at most a minute; past it nothing more is read, and the build says how many
  posts were left out for it.
- **Only this board draws them.** An account board may not name `app.bsky.feed.post` as its collection.
- A members' portal draws a news board as a public one; a news board is never a members' board (`layer: member` is
  refused on it).

## A Photos board

A board of kind `photos` draws galleries a group made on Grain (`social.grain.gallery`, its photos and the items that put
them in it), each named in the file by its address:

```yaml
  - kind: photos
    source: { photos: { galleries: ["at://did:plc:…/social.grain.gallery/…"], perGallery: 12 } }
```

It names from 1 to 6 galleries, one by one, each by its at:// address with its account's DID (never a handle, never all
of an account's galleries). `perGallery` is how many photos of each it draws, from 1 to 24, twelve where it says none.
Galleries are drawn in the file's order, as cards. No starter has a photos board: a group writes these two lines into
its file.

- **Pictures may show people.** A public page shows a gallery only because the group's file named it: name only
  galleries the group may show, of people who agreed to be shown.
- **Known:** a gallery the file names is shown whoever made it, on the group's account or another's: the group answers
  for what its file names.
- **What it reads.** Each gallery's record, on its own account; that account's gallery items (at most 1,000; where it
  holds more, the board says its photos were found among those read; where the board's minute ends in the middle of
  them, it says its time to read ran out, never that the account holds more), kept where they name the gallery and a photo on
  that same account, in order by their position and then by when they were made; and each photo's record, until the
  gallery draws `perGallery`. An item that points to another account's photo is left out and counted, and that photo is
  never read. The show rule decides, type by type, whether galleries, photos and items are read at all.
- **What a card shows:** the gallery's title, which leads to the gallery itself
  (`https://grain.social/profile/<did>/gallery/<key>`); its description, as plain text; the day it was made; its
  photos in order, each with its alt text and the width and height its record gives, so the page keeps their room
  before they load; and a line saying to see the gallery where something of it is not drawn.
- **The alt rule.** A photo without alt text is drawn with its gallery's title as its alt text.
- **Never its place.** A gallery's `location` and `address` are never read into the page, nor anything of a photo's
  camera details (`social.grain.photo.exif`) or of a story (`social.grain.story`).
- **The pictures.** Each is read from the account's own server (`com.atproto.sync.getBlob`), never from Grain's own
  picture addresses, and carried into the build as the page's own file: a png, jpeg, webp, gif or avif, never an svg; at
  most what its record says it weighs and never more than 1 MB. One that cannot be read, is larger, or is of another
  kind is not drawn, and counted. The page's photos, all its photos boards together, stop at 24 MB by what their records
  say: the rest are left out, and the build says how many. Only a build that writes files carries pictures.
- **Pictures without their metadata.** A photo is cleaned as every picture a build copies is (see the News board): its
  EXIF with its GPS tags, XMP, comments and colour profile taken out by its own structure, up to its 1 MB, and the file
  named by the cleaned bytes. One that cannot be cleaned is not drawn, and counted.
- **Not for people who are not signed in.** The profile of each account a gallery is on is read before anything of it,
  by the same check the Writing, News and Books boards use. Where it carries the label asking not to be shown to people
  who are not signed in (`!no-unauthenticated`), or cannot be read, none of that account's galleries is drawn, and the
  build says so by each gallery's place in the list. An account with no profile record is read as any other: one whose
  profile read answers that the record is not there, and whose own list of collections holds none. Any other failure to
  read it counts as "cannot be read", and so does a profile whose labels are not as their type says, whose value is
  not an object, or whose answer is not that account's own profile record. Where the board's
  minute runs out on that read, nothing of that account is drawn either, and the build says the board's time to read ran
  out.
- **Left out, counted, never named:** a gallery that carries a self-label (the whole gallery); a gallery the mention
  rule leaves out, the same rule as a News board's: more than 100 facets, a facet that mentions an account, or one that
  links to another account's profile or post on `bsky.app` or to an `at://` address of another account (links to the
  gallery's own account, by its DID or a handle that names it back, stay); a gallery with no title, or whose date is to come or is not a date; a gallery whose title or
  description holds a name on the names list or states an amount; a photo whose alt text holds a name on the list or
  states an amount; a photo that carries a self-label, or is not as its type says. The check reads the whole title,
  description and alt text, each as drawn (whitespace made one space, turning marks taken out) and as the record writes
  it; the amount rule reads a title as a title, and a description and an alt text by the rule for a longer text
  (`statesAmountInText`, in overlapping windows, so a long description is read, not refused for its length). A title is
  drawn up to 100 characters, a description and an alt text up to 1,000, cut only after the check passes. The build says
  how many, and why, never which. A gallery that cannot be read is said by its place in the list, and the rest is drawn.
- **Time.** A board's reads together take at most a minute, each read stopped at it; past it nothing more is read. A
  gallery not reached is said once by its place in the list, never counted; the build says how many photos were left
  out for it.
- **Known:** a place written in a gallery's title or description, or in a photo's alt text, is drawn as written: only
  the names check and the amount rule read those words.
- **Known:** an address written as bare text in a gallery's title or description, with no link facet, is not read as
  naming another account, as on News.
- **Only this board draws them.** An account board may not name `social.grain.gallery`, `social.grain.photo` or
  `social.grain.gallery.item` as its collection.
- A members' portal draws a photos board as a public one; a photos board is never a members' board (`layer: member` is
  refused on it).

## A Books board

A board of kind `books` draws the books a group keeps on Bookhive (`buzz.bookhive.book`), read from the portal's own
account: the one its file's `about:` names, which must be a DID. It never reads another account's books.

```yaml
  - kind: books
    source: { books: { limit: 20, status: [finished, reading] } }
```

`limit` is how many books it draws, from 1 to 50, twenty where it says none. `status`, where given, is the statuses it
draws, of `finished`, `reading` and `wantToRead`; where it says none, any but an abandoned book. Its heading is
"Reading" where the file gives none. Books are drawn as cards. No starter has a books board: a group writes these two
lines into its file.

- **What it reads.** First the account's profile, by the same check the Writing, News and Photos boards use: where it
  carries the label asking not to be shown to people who are not signed in (`!no-unauthenticated`), or cannot be read,
  nothing is drawn, and the build says so; an account with no profile record is read as any other; where the board's
  minute runs out on that read, nothing is drawn, and the build says its time to read ran out. Then the account's
  books (at most 1,000; where it holds more, the board says the newest of those read are drawn; where the board's
  minute ends in the middle of them, it says its time to read ran out, never that the account holds more), the newest by when each
  was added (`createdAt`) first, up to `limit`. A book with no such day, or with a day still to come (after the day of
  the build), goes after those with one, so a date to come cannot put a book first. The show rule decides whether books
  are read at all. Fields a record carries that its type does not declare are passed over.
- **What a card shows:** the title, which leads to the book on Bookhive (`https://bookhive.buzz/books/<id>`) only where
  its id is short and plain (letters, digits, `_` and `-`, at most 64); its authors, as "A, B and C"; its status as one
  word (Read, Reading, To read); and its cover, beside the title.
- **Never its reader's own.** A book's `stars`, `review`, `owned`, `startedAt`, `finishedAt`, `bookProgress` and
  `identifiers` are never read into the page.
- **The cover.** Read from the account's own server (`com.atproto.sync.getBlob`), never from another picture address,
  and carried into the build as the page's own file: a png or jpeg only, at most what its record says it weighs and never
  more than 1 MB, and only where it is the kind its record says. It is cleaned of its metadata as every picture a build
  copies is. One that cannot be read, is larger, is of another kind or cannot be cleaned is not drawn, and counted: the
  book is drawn without it. The covers count toward the page's 24 MB of pictures, with its photos boards'. Only a build
  that writes files carries pictures.
- **Known:** a book's cover is whatever picture the group's own account put on the book, cleaned of its metadata.
- **Left out, counted, never named:** a book marked abandoned (always); a book whose status the file's `status` does
  not list; a book with no title, authors or Bookhive id; a book that carries a self-label; a book whose title or authors
  hold a name on the names list (an author's name is the book's citation, and the list still applies) or state an
  amount. The check reads the whole title and authors, each as drawn and as the record writes it; a title is drawn up to
  120 characters, cut only after the check passes. The build says how many, and why, never which.
- **Time.** A board's reads together take at most a minute, a cover's too, each read stopped at it; past it nothing
  more is read, and the build says how many covers were not drawn for it.
- **Only this board draws them.** An account board may not name `buzz.bookhive.book` as its collection.
- A members' portal draws a books board as a public one; a books board is never a members' board (`layer: member` is
  refused on it).

## In a browser

`@org-os/portals/browser` reads a portal file, draws its page and makes the files `portals build` writes, in a browser and
with nothing of Node; the stylesheets, fonts and starters come through the package's exports. It reads an account, a
calendar and a repository through the page's own fetch, with the command's limits: https, a host name and never an address, no redirect, no
credentials, ten seconds, a size cap. What a browser cannot guard: it cannot ask what a name resolves to, so a public
name whose address is a private one is asked all the same, where the command refuses it.
A page with a board that draws words somebody wrote is made only with a names list (`names`) and a page check (`check`)
handed in; without either it is refused, before anything is read. It builds a group's public view and its preview,
never a members' portal, and it reads no org-os folder: a board that reads an instance's own files (`library: { own:
true }`, a project's `development`, the instance's other `portals`, its `members`) is left out of the page, and the build
says so. It refuses a public page with no `leave_off` as the command does, before it reads anything. A network's index is handed in as a way to open it (`openIndex`), never as an index already open: the build
opens it once, with the leave-off list it was given (`leaveOff`), so the index's boards and the page's own leave the
same groups off.

## The six looks

A page wears one of six looks, named in its file: `linen`, `atlas`, `meadow`, `commons`, `evening`, `refi`. A starter's
file begins in one of three: `linen` for a group or a project, `meadow` for a library or a collection, `atlas` for a
network. Change its `theme:` line to wear another.

## A page with its own look

In place of one of the six looks, a public page can wear a stylesheet of its own. It is for a person's or a group's own
library: the page opens with a sentence of the library's subjects, draws each entry once, up to the board's `limit`, and
gives every entry, and every subject shown, a page. This portal file is whole:

```yaml
portal: 2
starter: library
about: "A person's page"
theme: own
look:
  sheet: look.css
  fonts: [{ file: serif.woff2, licence: OFL-1.1, text: OFL-Serif.txt }]
copy: { title: Tidepool, headline: What the potters keep., description: One person's library. }
publish: { url: https://tidepool.example }
leave_off: https://tidepool.example/ask
subjects:
  - { id: funding, label: Funding what we share, phrase: funding what we share, lead: Ways to pay for what many people use. }
  - { id: making, label: Making things, phrase: making things }
  - { id: living, label: Living systems, ready: false }
opening: subjects
sentence: { lead: I keep notes on, between: ",", last: ", and", pair: and, end: "." }
words: { ai_reviewed: "Drafted with AI, reviewed by Ana" }
boards:
  - { kind: cards, id: exploring, heading: Exploring, source: { list: [{ title: Kiln club, text: Who fires when?, href: https://kilns.example }] } }
  - { kind: library, id: library, heading: Library, source: { library: { own: true, limit: 50 } } }
audience: public
```

- **The files** `look` names are in the page's own folder, beside its portal file: `portals/<name>/look.css`. The page
  loads that one sheet and nothing of the engine's, and no script. A font is a `.woff2` file, listed with its licence
  (OFL-1.1, Apache-2.0, MIT or CC0-1.0) and the `.txt` file holding the licence's text, which goes out beside it. A
  listed font the sheet does not use is not carried.
- **`subjects`** are the ones the page may show, in the page's order. `id` is exactly the word the entries have under
  `domain`, in lowercase letters, digits and hyphens: one the library writes another way has to change there first. One
  the file does not list, or lists with `ready: false`, is on no page: its entries are drawn without its mark, and the
  build says how many. Your sheet goes out as you wrote it, so do not name a held-back subject in it: the build warns when
  it finds one the file lists in a selector's `[…]`, a custom property or a `subject-…` name. A subject with no entry to show is not drawn either.
- **`opening: subjects`** opens the page with the `sentence`. The engine puts the spaces in: a mark such as `,`
  stands against what is before it, a word or a `·` has a space on each side. `pair` stands between two subjects (`last`
  does, where no `pair` is given), `between` and `last` between more. With no subject to show, the page opens with its
  headline.
- **`words`** are optional: `ai_reviewed` and `reviewed` (the engine adds the day), `sources`, and the heading of each part
  of an entry: `known_tensions`, `toolkit_usage`, `adjacent_meanings`, `important_distinctions`, `evidence`, `not_for`,
  `context`, `scale`, `failure_modes`.
- **Boards** are one `library`, which takes `own: true` and a `limit` from 1 to 50 (10 if you give none), and `cards`, `links` and `list`, whose
  items are written in the file with a title, a text and an address. Any other kind is refused. The front page stops at the `limit`; a subject's page draws
  all of its entries. An entry past the limit that is in no subject shown has a page nothing links to, and the build says so.
- **A starter's file is not one of these:** its other looks' settings (`copy: { eyebrow, accent }`, `mode`, a board's
  `variant`) are refused on such a page. Start from the example above.
- **The foot line** has the engine's words unless you give your own: `leave_off_words: { text, link }`.

**An entry's own words are drawn on such a page, and only there:** the six looks draw a library's titles and caveats, and
never the rest of its text. They come from the published copy alone (`public/api/<kind>.json`): the summary whole, then its other parts, then
its sources: the lines after the last one that is only `Sources:` (or the word you give as `sources` in `words`, which the
entries must then use). What an entry holds is drawn as text: the page makes
paragraphs, lists and `https` links of it, and no markup of an entry's reaches the page. The page never takes
from an entry who keeps it, who reviewed it or where it was found; a name you write in `words` is drawn on every entry
that line is for, so it has to be true of them all. A `resource` with an `https://` address is a link; every other entry
is a card, and an address of another kind, or one that cannot be followed, is not shown.

Every text and address of an entry is checked against `--names`, and an entry that holds a listed name is left out
whole and counted. With `own_amounts: preview`, one whose title, text or address states an amount of money is left out of a public
build. An entry's page is named by its `id` in the library, so its address holds when its words change.

**If no subject shows,** look at the published copy. A library exported to a public side leaves `domain` out unless it is
asked for: put `publish: { public_fields: { "*": [domain] } }` in the `kms.yaml` of the public side, not the private
library's, then export and publish again. A preview may show subjects the public page does not, since it also reads
`data/kb`.

Such a page is built by the command only: the org-os Hub says so and does not draw it. Its published arrangement names
one of the six looks, and carries neither the sheet nor any subject.

### What your sheet may rely on

This is a contract: it changes only in a release that says so. Anything else on the page may change in any release.

| On | What is there |
| --- | --- |
| `html` | `data-look="own"`; `data-page` is `front`, `subject` or `item`; `data-subject` on a subject's page; `data-kind` and `data-subjects` on an item's |
| every page | `a.skip`; `p.preview`, only in a preview; `header.bar` > `div.bar-in` > `a.name` and a `nav` with a link for each board; `main#main`; `footer.foot` > `p.leave-off`, where the file gives `leave_off` |
| the opening | `.opening`, with an `a.phrase` for each subject, carrying `data-subject`, and `aria-current="page"` on its own page; `p.lead`, the file's `description`, on the front page |
| a board | `section.pane`, its `id` the one the file gives (else `board-1`, by its place), with `data-board`: `library`, `cards`, `links` or `list`. In it `div.pane-head` holds `.pane-title`, `p.pane-lead`, `p.count` and, on a subject's page, `p.more` |
| the library | `ul.wall` of `li.item`, cards first and then links, each by its day of review, newest first. An item has `data-kind` (`card` or `link`), `data-subjects`, and `data-title="long"` over 58 characters. In it, in this order: `ul.marks` of `li.mark` with `data-subject`, `h3.title`, `p.text` on a card, `p.site` on a link, `p.caveat`, `p.said` |
| another board | `ul.entries` of `li.entry`, each with `h3.title` and `p.text` |
| an item's page | `article.piece`, with the same `data-kind` and `data-subjects`. In it, in this order: `p.back`, `ul.marks` (here each `li.mark` holds a link), `h1.title`, `p.kind`, `p.site` on a link, `div.body`, `p.caveat`, a `section.part` for each part with `data-part` (its name in `words`; the last is `sources`, whose links are `a.source`), `p.said` |

`data-subjects` holds the ids of the subjects shown, with a space between, in the entry's own order, and is empty on
an item with none: `[data-subjects="funding"], [data-subjects^="funding "]` is an item whose first is funding. Anything
else with nothing to say is not there. Match a heading by its class, never by `h1` or `h2`; a part's heading has none, and
is `.part > h2`. Match a part by `data-part`, never by its words. A title is always written whole.

**What must stay readable:** `.said` (an item's review), `.caveat`, `.leave-off` and `.preview`. Small is fine, hidden is not.
A sheet can hide them, and the build cannot tell: look at the page.

**What a sheet may hold.** It draws marks and never words, since no check of the page's words would see them. The build
refuses, by line:

- a quoted string that could reach the page (`content`, `quotes`, a list's marker, a custom property) with a letter or a
  digit in it, in any script: `content: "→"` is fine, `content: "New"` is not. The marks are a list
  (punctuation, arrows, boxes, shapes, stars, a few signs): emoji pictures are refused, since many draw words or digits,
  and so is a symbol that stands for a letter, such as `©`. A quoted name is fine in `font-family`, `font`,
  `@font-face` and a selector's attribute, and is checked against `--names`;
- a `@charset` other than `"utf-8"`;
- `attr()`, `@counter-style`, and a counter or a list that counts in letters (`counter(n)` in plain numbers is fine);
- `@import`, and every address but a listed font's file name in `@font-face`: no `data:`, no picture, no `url(#id)`;
- an @ rule the engine does not know, and a comment's mark left once the comments are taken out;
- a backslash outside a quoted string, and anything left open.

Day and night are `@media (prefers-color-scheme: dark)`. `@view-transition { navigation: auto }` works between the pages.
A subject held back here is still in the library's own public files, if the library published it. A font can draw any
shape for any letter: use one you have looked at.

## What the command refuses

It says why and exits 1 (2 for a command it does not understand). A refused build writes nothing: every file of it
is read for the names list before any is written (but the package's own, known by their sha256, and a file that is not
text, which `portals build` counts on its line), and `<out>` is left as it was. Every check of a board's words (the
names list, the amount rule) reads them as written and as a browser shows them, every run of spaces, tabs and line
breaks one space; what the page writes is the words as written. It refuses:

- a page with a board that draws words somebody wrote (an account's, the index's, a library's, the certified record's or
  the shelves' notes and records, a calendar's events, co-fund's calls and pools, a repository's releases, a writing
  board's posts, a news board's posts, a photos board's galleries, a books board's books), a page with
  `opening: reads` (it counts the index), or a file whose own `shelves` hold notes, built
  without `--names`: refused before any account is read and before any board reads a record; the `--index` and
  `--leave-off` files given are opened first. An empty list is a list. The build says how many names it
  looked for and, when it left any out (a name of one word is not looked for), how many, never which;
- a names list given with `--names` that cannot be read: write it first;
- a picture the file names (an item's `image`) that is not in the folder, leads out of it, is over 512 KB, or is not a
  png, jpeg, webp, gif or avif by its first bytes (never an svg): it is carried into the build, named by its sha256;
- a page that would name somebody on the names list. A note is not what refuses it: a note whose title, the words and
  names drawn beside it, or any address it carries holds a listed name (words apart, joined by hyphens or
  underscores, run together as an address writes them, in either order, percent-encoded, in full-width or other
  compatibility letters, or split by a character nobody sees, such as a zero-width space, a soft hyphen, a direction mark
  or a control character; a name is found whether a symbol is read as a gap or as the letters it stands for) is left out
  and counted;
- the words a board read from the index draws from another account's own record, where they state an amount of money:
  a need's or an offer's title, the network a link names, and the name a profile or a Certified organisation is drawn
  under. These are left out, the board filled from what is left, and counted by the board's place, never named.
  Each is read as written and without the characters that cannot be seen (a zero-width space, a soft hyphen), and
  states an amount if either does; digits of other scripts are not read as digits in this version.
  Nothing else a board reads from the index is checked for an amount in this version: not a member's description, not
  what the index makes from records (a topic, a library's or a map's names), and not the names on the network's own
  roster wherever a board prints them (a member's card made where a group published no profile, a map's nodes and
  ties, the group named beside a need). Another account is any but the one the file's `about` names as a `did:`. The page's own account's records
  are drawn as written on needs, asks, networks and members boards; on notes, latest and collections boards a note
  whose title states an amount is left out whoever wrote it, unless the board's member is the page's own account.
  Where `about` names no account, as the group and network starters write it, every record read from the index is
  held to these rules, the page's own included, and the build's line says so;
- with `own_amounts: preview` at the top of its file (its only value), the page's own notes whose titles state an amount:
  a preview draws them; a public build leaves them out of every board that draws them as the page's own (its own
  library and that library's table, its account's notes, whether the board names a note collection or reads every
  one, an index board of its own account; a named collection is read up to 1,000 records, and past them the build
  says so by the board's place), fills the board from the rest, and counts them by the board's place as it does another's. Without it, as before: a group's own are drawn,
  and a public build does not refuse;
- `new` for a project, or a group without `--account`, without `--repo <folder>`: such a page reads an org-os instance;
- a look that is neither one of the six nor the page's own (the org-os Hub's own skins are built in the Hub);
- a page with its own look whose sheet, or a font the sheet uses or its licence file, is missing, leads out of the page's folder or holds what a
  sheet may not, and one with a kind of board an own look does not draw;
- a members' portal: this command builds the public view only;
- in a public build, a network's page, `opening: reads`, or a board that reads the index or the network's snapshot,
  without `--index` (a preview leaves them out and says how many, and why);
- an index folder or a leave-off list that cannot be read, or an index of every group with no leave-off list named;
- in a public build, a page that draws groups read from their pages (a list's read items, a shelf's notes, a runs board's
  read items beside it) with no `--leave-off` list: the list is applied with or without `--index`, and an empty list is
  a list (a preview is built without one);
- a leave-off list handed to a page made in memory beside an index opened without it, a preview too: the index must be
  opened with the list, or its own groups would be drawn unfiltered (the command always opens it with the list);
- a leave-off list beside an index opened with another list, a preview too: the index says which list it applied (a
  sha256 of the list, nothing of what it holds) and the build compares it with its own;
- in a public build, a page that draws groups that did not ask to be on it, with no `leave_off` in its file;
- a board that reads co-fund's records (`funding:`): the command has no way to hand them in yet;
- a note's caveat that names somebody or states an amount: the whole build stops (on a page with its own look, one
  that names somebody leaves its entry out, and an amount is held to `own_amounts`);
- an `--out` folder that is not empty;
- `--under-path` for a file whose `publication` is kept at a domain's root: its file is served from that root;
- `publish` without `--dry-run`: this version publishes nothing.
- `publish` of a file that names an address only: the page is the group's to host there.
- `publish --dry-run` of a members' portal, or of a file that names no address (add `publish: { url: https://… }`).
- `publish --dry-run` of a file about an account named by neither an organisation's profile nor a display name, as its
  public build is.
- a `publish` address with a query, a fragment, a login, a backslash, a `.` or `..` segment, a doubled slash, a host
  ending in a dot, a port that is not one, or a file name at its end, one of twelve endings (`.html`, `.htm`, `.xhtml`,
  `.php`, `.asp`, `.aspx`, `.jsp`, `.json`, `.xml`, `.txt`, `.md`, `.pdf`; any other dotted name, `my.site` or `v2.0`, is
  read as a folder): give the folder's address the page is reached at. A host in capitals, `:443` and trailing slashes
  are accepted, and the record keeps the one form (host in lowercase, no `:443`, no trailing slash); an address a
  browser writes otherwise (an accented path, a host not in ASCII, an empty port) is refused with its one form to write.

A page that draws groups that did not ask to be on it, with no `leave_off`, is built as a preview only (`--preview`): a
public build of it is refused on its file alone, before anything is read or fetched, nothing written, and says to give
`leave_off` in the file; when the page also reads an index the build was not given, the one sentence says both.

## Node, licence, code

Node 22.13 or later. MIT (`LICENSE`). The fonts are under the SIL Open Font License; their licence texts ship in
`assets/fonts/`, and a static build carries each kept font's licence beside it. The code, its issues and its roadmap are
in the portals repository, https://github.com/luizfernandosg/portals; the engine is built and tested inside org-os,
where it lives for now, and published from there.
