# Splitting a library into a canon and a public plane

> **Read this first.** Until the matcher (the library's next step, L3) reads what a plane publishes, a split library
> publishes everything its selection passes **as written: people's names and amounts included**. The floors keep back
> unreviewed, internal and held entries, never a name or an amount inside one that passes. Do not publish from a plane
> before that step lands unless every entry that passes is fit to be read by anyone.

A library with no plane role is **private**: it publishes nothing itself (see [KMS-PLANES](KMS-PLANES.md)). 'Private' names the library's role, not its repository: a library with no public side publishes nothing itself, but kept in a public repository its entries are files anyone can read there, and the command cannot know which kind of repository it is in. To publish,
split it in two:

- the **canon**: the library you have now, unchanged, which keeps everything;
- the **public plane**: a new folder (its own repository) that holds only what passed the publication floors, and
  is the only place `publish`, `articles` and the bridge's site pages run.

Nothing here sends anything. The names below are invented: the canon is `tidepool`, its plane `tidepool-public`, and
the two folders sit side by side:

```
work/
  tidepool/          the canon (your library as it is)
  tidepool-public/   the public plane (new)
```

## 0. Before you start: the canon's control data

`export` refuses to write anything while the canon's control data is malformed (its source cards and its
public-use boundary rows), and names each problem: a source card with no `origin_prefixes` entry of the form
`repos/<Repo>/`, or a boundary row whose `source_lineage` is not in that path form. Fix those in the canon first.
A plane that re-gates against such a canon is refused at `publish` for the same reason.

## 1. Name the plane in the canon

Add to the canon's `kms.yaml`:

```yaml
planes:
  public:
    instance: tidepool-public
    dir: ../tidepool-public     # where the plane's folder is, from the canon
```

Without `dir`, the canon looks for its plane inside itself, at `repos/tidepool-public`. A plane beside the canon, as
here, needs `dir`.

## 2. Make the plane

Create the plane's folder with a `kms.yaml` of its own:

```yaml
instance: tidepool-public       # must be the name the canon gave in planes.public.instance
adapter: repo-data
target: .
planes:
  role: public
  canon: tidepool               # the canon's own instance name
  canon_dir: ../tidepool        # where the canon's folder is, from the plane
publish:
  base_url: https://library.tidepool.example/   # where the public files will be served
```

Two things are easy to miss:

- `instance` must match the canon's `planes.public.instance` exactly, or `export` refuses the folder.
- `canon_dir`: without it the plane looks for its canon two folders up (the canon's `repos/` layout of step 1's
  default). A plane that cannot find its canon may plan (`--dry`) but not apply.

`publish.base_url` is needed before `publish` writes any public file.

If a folder already publishes today with no role (it was a library of its own), it can be the plane: add the
`planes` lines above to its `kms.yaml` and keep its `publish` settings. From then on its `data/kb/` is the canon's to
write: each `export` replaces what the canon owns there.

## 3. Export, in the canon

```
cd tidepool
org-os-kms export
```

It writes the plane's `data/kb/` only: one file per kind that may be published, each entry cut to its public fields.
Everything else stays home. The report adds up: `counts` gives the canon's total, what goes and what stays, and
`stays` lists what stays by kind and reason (source cards and public-use boundaries as control data, never
published), never by title.

What goes has passed the canon's own rules too: its `publish.gate`, if `kms.yaml` names one, and
`publish.unreviewed: marked`, if set, so the plane never receives what the canon would not publish itself.

Then check what was written against the canon, still in the canon:

```
org-os-kms validate
```

## 4. Publish, in the plane

```
cd ../tidepool-public
org-os-kms publish --dry      # what would go: re-gated against the canon, nothing written
org-os-kms publish            # writes the public files into public/, here, on this machine
```

The plane re-gates itself against its canon first (`regate` in the report). `publish --apply` is the step that sends
records to an account, and only where the plane's `kms.yaml` names one.

## 5. What runs where, afterwards

| | canon | plane |
|---|---|---|
| `export`, `validate` | yes | no |
| `publish`, `articles`, the bridge's site pages | no (refused, with the sequence) | yes |
| `render pages --preview` | yes, local folder only | no (refused) |
| closing (`lifecycle close`) | yes; its publish step says it does not run | yes |

A plane must never hold a `renders/preview` folder: `validate` in the canon and `publish` in the plane both fail
while it is there. Each time the canon changes, run `export` again before publishing from the plane.
