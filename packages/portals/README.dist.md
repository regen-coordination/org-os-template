# @org-os/portals

A portal is a public page for an account, a group or a network, drawn from what it has already published on its own
account on the open social web (AT Protocol). The page reads the records where they live, shows only what lies outside
every boundary the group drew around its members, and is built as plain static files anyone can host.

## Quickstart

In an empty folder, with Node 22.13 or later. Until the packages are on npm, they install from the portals repository's
release page:

```bash
R=https://github.com/luizfernandosg/portals/releases/download/portals-v0.1.0
npm init -y
npm install $R/org-os-atproto-core-0.1.0.tgz $R/org-os-show-rule-0.1.0.tgz $R/org-os-portals-0.1.0.tgz
npx portals new our-page --starter group --account <your account's DID>
npx portals build our-page --names names.txt --out site
```

`new` writes the portal file, `portals/our-page.yaml`, in this folder (`--repo <folder>` for another). `build` writes
the public page into `site/`, which must be empty: plain static files, ready for any static host. `names.txt` is your
group's own list of names, one per line: the page is checked against it, and it is never copied into the build. Other
starters: `project`, `network`, `library`, `collection`. A network's page is built from an index snapshot
(`--index <snapshot folder>`); making the snapshot is the index in the portals repository, not yet packaged.

The command also has `portals tile <build folder> --out <folder> --name <name>`, which packs a built page as a tile and
publishes it nowhere, and `portals publish <name> --dry-run`, which shows the record readers would find the page by.

## The six looks

A page wears one of six looks, named in its file: `linen`, `atlas`, `meadow`, `commons`, `evening`, `refi`. Every
starter has its own.

## What the command refuses

It says why, writes nothing and exits 1 (2 for a command it does not understand):

- a page that shows notes, built without `--names`; an empty list is a list, and the build says how many names the page
  was checked against;
- a page that would name somebody on the names list;
- a look that is not one of the six (the org-os Hub's own skins are built in the Hub);
- a members' portal: this command builds the public view only;
- a network's page without `--index`;
- an `--out` folder that is not empty;
- `publish` without `--dry-run`: this version publishes nothing.

## Node, licence, code

Node 22.13 or later. MIT (`LICENSE`). The code, its issues and its roadmap are in the portals repository,
https://github.com/luizfernandosg/portals; the engine is built and tested inside org-os, where it lives for now, and
published from there.
