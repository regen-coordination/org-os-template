# NEVER MERGE: P8, portals 0.1.0's install proof

`.github/workflows/portals-install-proof.yml` builds the three published packages from their `dist/` folders, packs them
(the three tarballs and their sha256 are the run's artefact, the files the release page carries), installs them with npm
in an empty folder on Node 22.13.0, runs the show rule's and atproto-core's own tests against the installed packages,
holds the installed floor deep-equal to toolkit-framework's, and builds the two invented pages with the installed
`portals` command and with the Hub's static public build, every file compared byte for byte (the public pair is the gate;
the preview pair is reported).

- `rkc/` and `net/`: the two invented pages, as the line d, words and line e proofs had them. `rkc/` has the shape of a
  real page with every name, text, address and account replaced; `net/` is a network of invented groups.
- `installed.mjs`, `installed-hooks.mjs`: a resolve hook that sends every source module a package's own tests reach to
  the installed file of the same name, and logs every installed module loaded, so the run shows the tests ran against
  what a group installs.
- `floor-equal.mjs`: the installed floor's lists and record map, value by value, against toolkit-framework's at the
  commit the run is on.

The made-to-fail twin is this branch with `PROOF_FAULT: count-plus-one`: the built engine writes every number one too
many, and the run must fail at the gate. Never merged; deleted only on Luiz's word.
