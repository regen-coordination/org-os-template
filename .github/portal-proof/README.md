# NEVER MERGE: the install proof for portals 0.3.1

`.github/workflows/portals-install-proof.yml` builds the engine from its `dist/` folder and packs it (0.3.1); downloads
the show rule's and atproto-core's 0.1.0 files from the portals repository's 0.1.0 release, as published, and refuses
unless their sha256 are the published ones (they are not rebuilt); keeps the three tarballs and their sha256 as
the run's artefact; installs them with npm in an empty folder on Node 22.13.0; runs the show rule's and atproto-core's own
tests against the installed packages; holds the installed floor deep-equal to toolkit-framework's at the tip; builds the
two invented pages with the installed `portals` command and with the Hub's static public build; runs every starter the
command offers (`portals new` in an empty folder, then the build line it prints, as printed); builds a taken-away file
with `publish: { url }` alone and its publication, and holds the well-known file to the record's address (0.3.0); checks the browser entry
from the installed package (no Node builtin loaded; the page made in memory byte-equal to the command's); and compares the two pages'
files byte for byte (the public pair is the gate; the preview pair is reported).

- `rkc/` and `net/`: the two invented pages, as the line d, words and line e proofs had them. `rkc/` has the shape of a
  real page with every name, text, address and account replaced; `net/` is a network of invented groups.
- `installed.mjs`, `installed-hooks.mjs`: a resolve hook that sends every source module a package's own tests reach to
  the installed file of the same name, and logs every installed module loaded, so the run shows the tests ran against
  what a group installs.
- `floor-equal.mjs`: the installed floor's lists and record map, value by value, against toolkit-framework's at the tip;
  the commit the installed show rule names must be one the tip descends from.
- `starters.sh`: each starter, new then the printed line. Placeholders get invented inputs (an empty index snapshot, an
  empty leave-off list, an instance folder with no `data/`); `names.txt` is written empty, as new's sentence says; the
  project file is given an invented repository (`example-org/tidepool`), as new's sentence says. project and group
  without their flag must be refused and write nothing.
- `browser-check.mjs` (with `browser-loaded.mjs`, `browser-hooks.mjs`): imports `@org-os/portals/browser` from the
  installed package as a bundler for the browser resolves it (the `browser` condition, not `node`, which Node always adds
  and React lists first), records every module loaded (a resolve hook for imports, a wrapped `Module._load` for React's
  CommonJS requires), and fails on any Node builtin. What the same import loads under Node's own conditions is reported.
  It also resolves every path the installed package exports (code, assets, starters).
- `memory-equal.mjs`: an invented seed library's page (a profile, notes, datasets with a picture), built by the installed
  command (its read through the core) and by `buildInMemory` from the installed browser entry (its read through the
  browser reader), resolved for the browser, the assets taken through the exports, against the same one-name list: the
  files, public and preview, byte for byte, and the notes, are held equal.
- `stand-in.mjs`: loaded into the installed command for the starter and memory steps. It replaces `node:dns/promises`' lookup,
  `node:https`' request and the global fetch in the process, so the published core's own read runs as on a group's machine
  up to the socket, and answers only for invented or never-contacted hosts: `plc.directory` (two invented DIDs' documents),
  `pds.tidepool.example` (an invented account with no notes and no profile), `pds.seeds.example.org` and
  `img.seeds.example.org` (the invented seed library and its picture) and `api.github.com` (one invented repository). The
  browser reader asks the global fetch, so the same answers serve both readers. Any other host is
  refused. What this does NOT reach: a real socket, TLS, a real account's records, and a real browser (the browser entry
  runs in Node, resolved for the browser; what a browser itself would refuse, such as a host without CORS, is not tried).

The made-to-fail twin is this branch with `PROOF_FAULT: count-plus-one`: the built engine writes every number one too
many, and the run must fail at the gate. Never merged; deleted only on Luiz's word.

0.3.1 (p7D, 16 Dec 2026): every printed line ends in `--preview` by ruling (item G), and `starters.sh` adds 0.3.1's
checks: new says how the public build is asked for; every HTML page of each starter's preview carries the preview's mark
once (F), and the library's and the collection's public builds (the line without `--preview`) none; the collection's
preview-only board is left out of its public build, and said (J3); the group starter reads its needs by a word and no
starter's file names a working type (C).

0.4.0 (one matcher, one gate): the show rule is built and packed at the tip as 0.2.0 beside the engine 0.4.0 (named by
`DIST_COMMIT`); only the core's 0.1.0 file is downloaded as published. `gate-refuses.sh`: the installed command is given a
names list whose one line only the page's own words hold (a name, then a never word); each build is refused by the gate,
its out folder left as it was, the line not repeated.
