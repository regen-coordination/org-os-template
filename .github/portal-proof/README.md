# NEVER MERGE: the install proof for portals 0.1.1

`.github/workflows/portals-install-proof.yml` builds the engine from its `dist/` folder and packs it (0.1.1); downloads
the show rule's and atproto-core's 0.1.0 files from the portals repository's 0.1.0 release, as published, and refuses
unless their sha256 are the published ones (they are not rebuilt for 0.1.1); keeps the three tarballs and their sha256 as
the run's artefact; installs them with npm in an empty folder on Node 22.13.0; runs the show rule's and atproto-core's own
tests against the installed packages; holds the installed floor deep-equal to toolkit-framework's at the tip; builds the
two invented pages with the installed `portals` command and with the Hub's static public build; runs every starter the
command offers (`portals new` in an empty folder, then the build line it prints, as printed); and compares the two pages'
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
- `stand-in.mjs`: loaded into the installed command for the starter step. It replaces `node:dns/promises`' lookup,
  `node:https`' request and the global fetch in the process, so the published core's own read runs as on a group's machine
  up to the socket, and answers for three hosts only: `plc.directory` (an invented DID's document), `pds.tidepool.example`
  (an invented account with no notes and no profile) and `api.github.com` (one invented repository). Any other host is
  refused. What this does NOT reach: a real socket, TLS, and a real account's records; the group page's public build is
  proved only as far as its refusal (the invented account has no profile record).

The made-to-fail twin is this branch with `PROOF_FAULT: count-plus-one`: the built engine writes every number one too
many, and the run must fail at the gate. Never merged; deleted only on Luiz's word.
