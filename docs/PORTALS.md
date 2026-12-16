# Portals

A portal is a web page that shows part of your organisation's records to other people. It is built from the records you already keep. It adds no new data. The config file decides which records the portal holds; the view decides how much of that is shown.

This page is about the first shape of portal file. The second shape (`portal: 2`, a wall of boards), and what it can draw in this release, is described in [`packages/portals/README.md`](../packages/portals/README.md).

A portal can have two views:

- **public**: the open view, for anyone. It holds only what is confirmed and reviewed: a record its people have said yes to and that you have reviewed, and a person only with their own yes.
- **members**: the working view, behind a login. It shows everything the portal holds, confirmed or not; what is not yet confirmed is labelled as such. Treat it as private.

## The config file

One file per portal: `portals/<name>.yaml`. Only `.yaml` files in `portals/` are read. The name uses lowercase letters, digits and hyphens, and starts with a letter or digit; a `.yaml` file in `portals/` with any other name (`RKC.yaml`, `_draft.yaml`) stops the build until it is renamed or moved out. If a key or value is wrong, the build stops and names the file and the bad value. Nothing is guessed.

Every id the config names (`include.ids`, `exclude.ids`, `funding.matching`, `docs.first`, `centre`) must be a record your canon holds. A typo stops the build and names the key and the id.

Example, for a placeholder organisation:

```yaml
centre: organization/river-commons
include:
  kinds: [project, call, idea, opportunity]
  depth: 2
exclude:
  ids: [project/draft-pilot]
views: [board, funding, docs]
board:
  toggles: [docs, funds]
funding:
  matching: [river-restore]
docs:
  first: [organization/river-commons]
audiences:
  members:
    publish: true
  public:
    publish: false
copy:
  title: River Commons portal
  headline: What we are building together
publish:
  host: cloudflare-pages
  project: river-portal
  branch: main
  url: https://river-portal.pages.dev
```

Every key:

| Key | What it does | Default |
| --- | --- | --- |
| `centre` | The organisation the portal is about, as `organization/<slug>`. Required. | none |
| `include.kinds` | Kinds of record to show. | all kinds |
| `include.ids` | Specific records to add, as `<kind>/<slug>`, whatever the kinds and depth say. | none |
| `include.depth` | How many steps out from the centre to follow. | no limit |
| `exclude.kinds`, `exclude.ids` | Kinds or records to leave out. | nothing left out |
| `views` | Which sections the page draws, in this order. At least one, each once. | the first five: `board, network, funding, docs, participate` |
| `board.toggles` | Which secondary groups the board offers behind a switch. A group left out is not on the board at all. | all three: `docs, calls, funds` |
| `funding.matching` | Project slugs that appear in the funding matching list. | none |
| `docs.first` | Organisations whose documents are listed first. | the centre, then the organisation it is part of |
| `audiences.members.publish` | Allow the members view to be published. | `false` |
| `audiences.public.publish` | Allow the public view to be published. | `false` |
| `copy.title`, `copy.headline` | The page's title and the line under it. A `copy.headline` replaces the whole tagline: the `phrase` and the kind ("A network") from `federation.yaml` are dropped with it. | the name and tagline in `federation.yaml` |
| `copy.description` | The portal's one plain line on what the organisation is: the hero's line, the page's `<meta name="description">` and its `og:description`. Write it for this portal's readers. | the description in `federation.yaml` |
| `copy.short` | The short name the page uses for the centre ("People of the …"). | the centre's name |
| `copy.confirm` | The line under the members' board that says what a dashed card asks. | `Dashed = not yet confirmed. If it’s yours, tell the people who keep this portal whether it’s right.` |
| `copy.sections`, `copy.leads` | Your own section names and lead lines, by section. | built-in wording |
| `skin` | The look the page is first drawn in: `house`, `rc` or `bare`. | the Hub's own choice |
| `people` | `named` shows people as consented; `none` shows no person anywhere (no lead, participants, proposer, contributors, counts of people or Linear links: the keys themselves are gone from the model) and makes the leak check stricter. | `named` |
| `gate.organizations` | `consent`: in the public view an organisation is shown only when it is reviewed (`maturity: reviewed` and a `last_reviewed`) and said yes itself (`org_consent: yes` with a `consent_note`, not withdrawn). An organisation that is not shown takes its projects and its links with it, and anything else that would name it. The members' view and the preview draw the rest dashed. | no gate |
| `deny` | Words the leak check always refuses, such as a name that is not in the people file. | none |
| `allow` | Words the leak check may let through, each `{ text, reason }`; the reason is required. See the limits below. | none |
| `links` | Extra links on the page, each `{ name, href }`; `href` must be https. | none |
| `mark` | The portal's mark: a path in the repo, ending in `.svg`. | none |
| `og_image` | The image link previews show: a path in the repo, ending in `.jpg`, `.jpeg` or `.png`. Copied to `assets/og.<ext>`. | none |
| `limits.line_warn_chars` | A line longer than this is reported as a warning at build. | `160` |
| `limits.stale_months` | Months after which a record's last check counts as stale ("to check" in the members' view and the preview). | `6` |
| `limits.pass_months` | Reserved for the quarterly pass over the records: parsed and checked, but nothing reads it yet. | `3` |
| `publish.host` | Where to publish. Only `cloudflare-pages` today. | none |
| `publish.project` | The Pages project name. | none |
| `publish.branch` | The branch to deploy to. | none |
| `publish.url` | The address the portal is served at (https). | none |

The allowed values:

- `views`: `board, network, funding, docs, participate, projects, tooling, organisations`. The last three draw record
  rows with no people: Projects (home · status · tool, last checked, "Correct this →" to the home organisation's
  `contact`, else the `Forum` link), Tooling (Built here, Shared tools, "used by N") and Organisations (type, line,
  way in, projects, last checked; never a status). With them, organisations carry their `org_type`, `contact` and
  `last_checked`. Without `network` in the views the board's cards link to those rows; in the `rc` skin the board is
  headed "Network" (`copy.sections.network` renames it). In the members' view and the preview a last check older than
  `limits.stale_months` before the build says "to check".
- `skin`: `house`, `rc`, `bare`.
- `people`: `named`, `none`.
- `gate.organizations`: `consent`.
- `board.toggles`: `docs` (Docs & artifacts), `calls` (Funding calls), `funds` (Calls & funds).
- `include.kinds`, `exclude.kinds`, and the kind in an `include.ids` or `exclude.ids` id: `project`, `call`, `idea`, `opportunity`, `document`, `proposal`, `fund`, `tool`, `organization`.

### What the records carry for these views

A portal with `projects`, `tooling` or `organisations` in its views, `people: none` or `gate.organizations` reads a few
more fields from the canon. They change nothing for a portal that sets none of these.

- An organisation's own yes (`org_consent`): `org_consent: yes`, with a `consent_note` that says when and how it was given (never
  published), and no `withdrawn`. Its kind in its own words (`org_type`: network, node, working group…), its one public
  channel (`contact`: never a person's address) and its last check (`last_checked`).
- A project marked `tool: true` is tooling built here: Tooling lists it under Built here, and its row says "tool".
- A `tool` record is an outside tool a project uses (Gardens, Safe…): `title`, `line`, `url`, `maker` and
  `last_checked`. It describes a public product, not a member, so it needs a review but no one's yes. A project uses it
  through a relationship record (`project/<slug>` `uses` `tool/<slug>`).

In a people-free view a project that is not yet confirmed says what it waits on: "not yet confirmed by the project"
(its lead's yes), "by the organisation" (its home's yes) or "by the project or its organisation" (both). The page never
says "lead".

### The leak check and its limits

A `people: none` portal (and every preview) refuses a person's name anywhere in the model, in `portal.html` (its text
and each attribute) and in `profile-table.md`. The names are each person's `full_name`, `title` and multi-word
`aliases` from the people file; a one-word name or alias is left out, because it would refuse ordinary words. A name is
found whole and in any case, its words joined by spaces (a non-breaking or thin one too), hyphens or underscores, or
run together: `Ana Example`, `ana-example` in a URL, `ana_example` in an id, `anaexample`. A problem line names where
the name is (`projects[3].line`), never the name.

`allow` clears a name or a `deny` phrase where the matched text is the allowed one (in any of those forms). It never
clears a person's handle: the handle check runs on its own, and a handle that is also an ordinary word (a tool's name,
say) is fixed in the record or the people file, not here. A one-word alias that equals a product name is not checked
at all, so read the preview yourself before anything goes out.

A view is never published unless you set `audiences.<view>.publish: true`. A `publish:` block is needed to publish at all.

### A commons portal

An instance that publishes a knowledge commons can give it a portal of its own: the way in for its peers and their
machines (a KOI node, AT Proto, MCP, a JSON API). Its config names exactly one view, `views: [commons]`, needs no
`centre`, and its build reads no canon: it needs no network-map pack. Its `commons:` block says where the commons is:

```
views: [commons]
commons:
  name: River Knowledge Commons
  root: commons                              # the commons checkout, a path inside this repository
  site: https://knowledge.river.example
  koi_health: https://koi.river.example/health   # read at build; unread, the page says "snapshot", never "live"
  koi_rid: orn:koi-net.node:river+abc        # shown when /health is not read
  atproto_stage: development                 # development, production or unset
  site_readers: Steward login
  peers: [{ name: Upstream KOI, line: their coordinator, state: proposed }]   # proposed or running
  asks: [{ title: The edge, text: Your node RID and handshake URL. }]
  next: [{ title: Connect, text: Once the answers are in., label: next }]
```

`commons` is never mixed with the other views. The numbers are read when the portal is built, so build it on the day.

### The shared bar and the instance's look

Any portal config may carry a `bar:`: the instance's shared bar over the page, with whose sites these are and each
site (an `https://` address or a path from `/`), one marked `current`, eight at most. When the instance keeps
`house/skin.css`, the built site carries it (with `house/themes.css`) at `/instance-skin.css` and the images in
`house/` at `/instance-assets/`, as the house does; `house/themes.yaml`'s themes fill the bar's picker.

## Build it

```
npm run portal -- build river --audience members
```

Use `--audience public` for the open view. `--audience` defaults to `members`. Before this, build the app once with `npm run build` in `packages/admin`. If you have not, the command stops and tells you.

Options:

- `--repo <dir>`: the instance to build from. Defaults to the folder you run the command in.
- `--config <file>`: use this config file instead of `portals/<name>.yaml`. Its errors name the file as you gave it. Without a name, the portal is named after the file.
- `--out <dir>`: where to write the site. It must be empty or new. Without it, a new temporary folder is used.
- `--preview`: with `--audience public` only. Builds the public shape of everything the portal holds, the
  unconfirmed drawn dashed under a "Preview — not public" banner, with no people whatever the config says and the
  strict leak check. It is never published: `publish` refuses it. Its headers, `robots.txt` and a
  `<meta name="robots" content="noindex, nofollow">` in the page all say not to index it, and it has no login, so keep
  it on your own machine.

With no name and no `--config`, `build` takes the first portal in `portals/` by name. `publish` always needs a name or `--config`.

The build writes a folder. It holds:

- `site/`: the files that are sent as they are, `robots.txt`, and the headers. For the public view, the page and the model too.
- `functions/_middleware.js`: the login gate for the members view.
- `members.mjs`: only for the members view. The page and the model, which the gate serves after the login. They are in no
  static file: Cloudflare can serve static files without running the gate (see "Fail closed" below). Your look
  (`house/skin.css`, its images) and the app's own files are static, and anyone can read them.
- `profile-table.md`: only for a portal that writes its own head (a `skin`, `copy.title`, `copy.headline`,
  `copy.description`, `mark` or `og_image`): the organisations, their projects and the tools they use as a markdown
  table for a GitHub profile, from the same cleaned model, linked to `publish.url`. A preview's starts with a comment
  that says it is not public.

For such a portal the page (`site/portal.html`, or in `members.mjs`) is the page itself, drawn on the build machine from the cleaned model
(`api/portal.json`), so its text is in the served HTML for crawlers, link previews and readers without script; its head
carries the title, the `copy.description`, the Open Graph tags and the mark as favicon. Any other portal's
`portal.html` is the app's own page, filled in the browser. The `rc` foot's "Built" date is the build machine's local
day.

The data is cleaned first. If a person's handle is found in free text, the build stops before any file is written. If `kms.yaml` names a people file (`portal.people`) that is not there, the build stops too: without it the handle check cannot run.

A members build cannot be looked at by opening its folder or serving `site/`: its page is behind the gate. Look at it in the Hub (`/portal?view=members`), or run the gate on your own machine with Cloudflare's `npx wrangler pages dev site`, with `SHARE_USER` and `SHARE_PASS` in a `.dev.vars` file you delete after.

The folder stays on disk until you delete it, and it holds the cleaned model (for the members view, every entry). Delete it when you are done.

## Publish it

**Do not publish a members view with this version.** Its publish is being changed, and the change is not in it. Publish
nothing from it until that release; what follows says how it works.

Always try a dry run first. It builds, shows what it would do, and deploys nothing:

```
npm run portal -- publish river --audience members --dry-run
```

When the plan looks right, run it again without `--dry-run`.

Publish does seven things, in order:

1. Checks that the config lets this view be published and has a `publish:` block, and for the members view that `PORTAL_SHARE_USER` and `PORTAL_SHARE_PASS` are set in your shell (the project's own secrets, at least 16 characters). Without them nothing is built or sent. This happens before anything is built; a dry run does not need the login.
2. Builds the clean model for the audience.
3. Assembles the site folder.
4. For the members view, tries the lock on your own machine: no static file holds anything of the model, nothing in the folder could stand in the gate's place, a stranger is refused on every path and file, and the right login is let in. If any of it is not so, nothing is sent.
5. Deploys it to the Pages project (a dry run stops here and prints the plan).
6. Checks the live result from outside, on both the new deployment address and the main address:
   - Without the login, every members path must be refused (401).
   - With the login, the pages must answer: `/` and `/portal` redirect (302), the rest return 200.
   - For a public portal, the pages must be open and the members data must not exist (404).
7. Prints the link, only if every check passed. A dry run prints the link it would print.

Either way, it says where the built folder is: delete it when you are done.

If a check fails, the portal is deployed but publish exits with an error and lists each failed address. Do not share the link. If it says the members' data may be open, roll back to the last good deployment in the Cloudflare Pages dashboard, or delete the project (the latest deployment of a branch cannot be deleted alone), and change the project's secrets before you publish again.

Publish never prints a password. It uses `wrangler` with your own Cloudflare login (or `CLOUDFLARE_API_TOKEN` in your environment). Nothing secret is passed on the command line.

## Fail closed

On Cloudflare's free plan an account has a daily number of requests that may run a Function. When they are used up, a project set to
"fail open" serves its static files without running the gate, to anyone; one set to "fail closed" answers with an error. Set every
project with a members view to fail closed: **Workers & Pages → the project → Settings → Runtime → Fail open / closed**. What protects the
members view is that nothing of it is a static file; the setting keeps the rest shut too. A site published before this rule still
holds its page and its model as static files: set it to fail closed, and publish it again.

## One-time setup, by hand

Do this once per portal, before the first real publish.

1. In Cloudflare, create the Pages project with the name in `publish.project` (for example `river-portal`).
2. Set the login for the members view. Each command asks you to paste the value:

   ```
   npx wrangler pages secret put SHARE_USER --project-name river-portal
   npx wrangler pages secret put SHARE_PASS --project-name river-portal
   ```

   Take the values from your password manager. The password must be at least 16 characters, in plain ASCII (letters, digits and the usual symbols, no accents or emoji): the login cannot match anything else. Never put either value in a file or in the repo. A project with no login set, or with a short password, refuses every path.
3. To run the login check, export the same user and password as `PORTAL_SHARE_USER` and `PORTAL_SHARE_PASS` in your terminal, from the password manager, just for that session.

## Seeing it in the Hub

The Hub shows a portal at `/portal?portal=<name>`, for example `/portal?portal=river`; add `&view=members` for the members view. Without `?portal=`, it shows the first portal in `portals/` by name. This is a preview from your own records.

## If a deploy goes wrong

If a check without the login fails on a members portal, the members' data may be open to anyone right now. Publish says so, for each address. Act at once: in the Cloudflare Pages dashboard, open the project, go to Deployments, and delete that deployment (or roll back to the last good one). Then find the cause before you publish again.

The out folder keeps the login gate in `functions/` beside `site/`. `wrangler` is run from the out folder and uploads `site`, because it reads `./functions` from where it runs. If the gate is missing on the live site, check that layout first.
