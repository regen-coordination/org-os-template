# NEVER MERGE: a byte-for-byte proof (show rule 0.5.0 + portals 0.4.8 against 0.4.6; first written for 0.4.2 against 0.4.1)

0.4.2 (one membership rule): base 0.4.1 (e80ec40d). The network fixture's links are now records the index reads, every
tie stated by both sides, with links/state.json written by the index's own function, at both commits: on the old fixture
0.4.2 draws no tie, because its link records are not ones the index reads. See the workflow's head.

Two invented pages, built at the commit named in `BASE` and at the commit under this branch's last one, every file
compared by `.github/workflows/portal-proof.yml`. `rkc/` has the shape of a real page with every name, text, address and
account replaced; `net/` is a network of invented groups. No group, person or account in either exists.

0.4.0 (one matcher, one gate): base 0.3.2, no allowance in either pair. `name-in-json.sh` makes the Hub put an invented
listed name into `api/portal.json` only: at the tip the build must be refused naming that file, its out folder empty;
at the base, with no gate, the same build must be written with the name in it.
