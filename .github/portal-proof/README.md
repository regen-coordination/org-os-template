# NEVER MERGE: a byte-for-byte proof (portals 0.3.0, the publish with the address alone)

Two invented pages, built at the commit named in `BASE` and at the commit under this branch's last one, every file
compared by `.github/workflows/portal-proof.yml`. `rkc/` has the shape of a real page with every name, text, address and
account replaced; `net/` is a network of invented groups. No group, person or account in either exists.

0.4.0 (one matcher, one gate): base 0.3.2, no allowance in either pair. `name-in-json.sh` makes the Hub put an invented
listed name into `api/portal.json` only: at the tip the build must be refused naming that file, its out folder empty;
at the base, with no gate, the same build must be written with the name in it.
