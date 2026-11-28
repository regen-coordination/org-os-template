# Portals

A portal is a web page that shows part of your organisation's records to other people. It is built from the records you already keep. It adds no new data. The config file decides which records the portal holds; the view decides how much of that is shown.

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
| `views` | Which sections the page draws, in this order. At least one, each once. | all five: `board, network, funding, docs, participate` |
| `board.toggles` | Which secondary groups the board offers behind a switch. A group left out is not on the board at all. | all three: `docs, calls, funds` |
| `funding.matching` | Project slugs that appear in the funding matching list. | none |
| `docs.first` | Organisations whose documents are listed first. | the centre, then the organisation it is part of |
| `audiences.members.publish` | Allow the members view to be published. | `false` |
| `audiences.public.publish` | Allow the public view to be published. | `false` |
| `copy.title`, `copy.headline` | The page's title and the line under it. | the name and tagline in `federation.yaml` |
| `copy.short` | The short name the page uses for the centre ("People of the …"). | the centre's name |
| `copy.confirm` | The line under the members' board that says what a dashed card asks. | `Dashed = not yet confirmed. If it’s yours, tell the people who keep this portal whether it’s right.` |
| `copy.sections`, `copy.leads` | Your own section names and lead lines, by section. | built-in wording |
| `publish.host` | Where to publish. Only `cloudflare-pages` today. | none |
| `publish.project` | The Pages project name. | none |
| `publish.branch` | The branch to deploy to. | none |
| `publish.url` | The address the portal is served at (https). | none |

The allowed values:

- `views`: `board`, `network`, `funding`, `docs`, `participate`.
- `board.toggles`: `docs` (Docs & artifacts), `calls` (Funding calls), `funds` (Calls & funds).
- `include.kinds`, `exclude.kinds`, and the kind in an `include.ids` or `exclude.ids` id: `project`, `call`, `idea`, `opportunity`, `document`, `proposal`, `fund`, `organization`.

A view is never published unless you set `audiences.<view>.publish: true`. A `publish:` block is needed to publish at all.

## Build it

```
npm run portal -- build river --audience members
```

Use `--audience public` for the open view. `--audience` defaults to `members`. Before this, build the app once with `npm run build` in `packages/admin`. If you have not, the command stops and tells you.

Options:

- `--repo <dir>`: the instance to build from. Defaults to the folder you run the command in.
- `--config <file>`: use this config file instead of `portals/<name>.yaml`. Its errors name the file as you gave it. Without a name, the portal is named after the file.
- `--out <dir>`: where to write the site. It must be empty or new. Without it, a new temporary folder is used.

With no name and no `--config`, `build` takes the first portal in `portals/` by name. `publish` always needs a name or `--config`.

The build writes a folder. It holds:

- `site/`: the page, its files, `robots.txt`, and the headers.
- `functions/_middleware.js`: the login gate for the members view.

The data is cleaned first. If a person's handle is found in free text, the build stops before any file is written. If `kms.yaml` names a people file (`portal.people`) that is not there, the build stops too: without it the handle check cannot run.

The folder stays on disk until you delete it, and it holds the cleaned model (for the members view, every entry). Delete it when you are done.

## Publish it

Always try a dry run first. It builds, shows what it would do, and deploys nothing:

```
npm run portal -- publish river --audience members --dry-run
```

When the plan looks right, run it again without `--dry-run`.

Publish does six things, in order:

1. Checks that the config lets this view be published and has a `publish:` block. This happens before anything is built.
2. Builds the clean model for the audience.
3. Assembles the site folder.
4. Deploys it to the Pages project (a dry run stops here and prints the plan).
5. Checks the live result from outside, on both the new deployment address and the main address:
   - Without the login, every members path must be refused (401).
   - With the login, the pages must answer: `/` and `/portal` redirect (302), the rest return 200. This step needs `PORTAL_SHARE_USER` and `PORTAL_SHARE_PASS` set in your shell. If they are not set, the step is skipped and you are told to do it yourself.
   - For a public portal, the pages must be open and the members data must not exist (404).
6. Prints the link, only if every check passed. A dry run prints the link it would print.

Either way, it says where the built folder is: delete it when you are done.

If a check fails, the portal is deployed but publish exits with an error and lists each failed address. Do not share the link. Fix the cause and publish again.

Publish never prints a password. It uses `wrangler` with your own Cloudflare login (or `CLOUDFLARE_API_TOKEN` in your environment). Nothing secret is passed on the command line.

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
