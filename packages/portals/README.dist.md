# @org-os/portals

A portal is a public page for an account, a group or a network, drawn from what it has already published on its own
account on the open social web (AT Protocol). The page reads the records where they live, shows only what lies outside
every boundary the group drew around its members, and is built as plain static files anyone can host.

## Quickstart

In an empty folder, with Node 22.13 or later. Until the packages are on npm, they install from the portals repository's
release pages: this package from 0.3.0, the show rule and the core from 0.1.0, which they are still at.

```bash
R=https://github.com/luizfernandosg/portals/releases/download
npm init -y
npm install $R/portals-v0.1.0/org-os-atproto-core-0.1.0.tgz $R/portals-v0.1.0/org-os-show-rule-0.1.0.tgz \
  $R/portals-v0.3.0/org-os-portals-0.3.0.tgz
npx portals new our-page --starter group --account <your organisation's DID>
touch names.txt
npx portals build our-page --out site --names names.txt --preview
```

`new` writes the portal file, `portals/our-page.yaml`, in this folder, and prints the line that builds it. For a group,
that line builds a **preview**. `site/` must be empty; the page lands there as plain static files. A public build (the
same line without `--preview`) needs the organisation's profile record on the account, which org-os publishes.

`names.txt` holds one name or @handle a line that no title on the page may show. It stays on this machine and is never
copied into the build; an empty file checks against none. `new` does not write it.

Each starter's `new` prints its own line: `library` builds as it is; `collection` adds `--index <the index folder>`;
`network` adds `--index` and `--leave-off <the leave-off list>`. Before a collection's or a network's page is published,
its file's `leave_off` needs the address of a page where a group can ask not to be shown; `project` needs an org-os
instance (`--repo <folder>`). The index snapshot is made by the index in the portals repository, not yet packaged.

The command also has `portals tile <build folder> --out <folder> --name <name>`, which packs a built page as a tile and
publishes it nowhere, and `portals publish <name> --dry-run`, which shows the record readers would find the page by.

## In a browser

`@org-os/portals/browser` reads a portal file, draws its page and makes the files `portals build` writes, in a browser and
with nothing of Node; the stylesheets, fonts and starters come through the package's exports. It reads an account
through the page's own fetch, with the command's limits: https, a host name and never an address, no redirect, no
credentials, ten seconds, a size cap. What a browser cannot guard: it cannot ask what a name resolves to, so a public
name whose address is a private one is asked all the same, where the command refuses it.

## The six looks

A page wears one of six looks, named in its file: `linen`, `atlas`, `meadow`, `commons`, `evening`, `refi`. Every
starter has its own.

## What the command refuses

It says why, writes nothing and exits 1 (2 for a command it does not understand):

- a page that shows notes, built without `--names`; an empty list is a list, and the build says how many names the page
  was checked against;
- a names list given with `--names` that cannot be read: write it first;
- a page that would name somebody on the names list;
- `new` for a project, or a group without `--account`, without `--repo <folder>`: such a page reads an org-os instance;
- a look that is not one of the six (the org-os Hub's own skins are built in the Hub);
- a members' portal: this command builds the public view only;
- a network's page without `--index`;
- an `--out` folder that is not empty;
- `publish` without `--dry-run`: this version publishes nothing.

## Node, licence, code

Node 22.13 or later. MIT (`LICENSE`). The fonts are under the SIL Open Font License; their licence texts ship in
`assets/fonts/`, and a static build carries each kept font's licence beside it. The code, its issues and its roadmap are
in the portals repository, https://github.com/luizfernandosg/portals; the engine is built and tested inside org-os,
where it lives for now, and published from there.
