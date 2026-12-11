// packages/org-os-kms/src/static/site-address.mjs — whether publish.base_url can be the address the public files are served at.
// The files carry it and whoever reads them believes it, so it is an https address of a real host: never loopback, a private
// name or an address literal, and has no port. Exactly what the org-os network's reader takes (one table of addresses, in both
// repositories: test/fixtures/site-addresses.json), or a library could write files no commons can read. Pure, no imports. The Hub's launcher asks the same of its answer (packages/admin
// lib/open-instance.mjs, held equal to this by a test), because an instance may have the Hub without kms.

const SET = 'set it in kms.yaml to the https address the public files are really served at';

/** Why `url` is not such an address, in a sentence starting `publish.base_url `; null when it is one. The address is never
 *  repeated in the sentence: one with a user in it may hold a password. */
export function siteAddressProblem(url) {
  if (url === undefined || url === null || (typeof url === 'string' && url.trim() === '')) return `publish.base_url is required for the static surface: ${SET}.`;
  const no = (why) => `publish.base_url ${why}: ${SET}.`;
  if (typeof url !== 'string' || url !== url.trim() || !/^https:\/\//i.test(url)) return no('does not start with https://');
  let u;
  try { u = new URL(url); } catch { return no('cannot be read as an address'); }
  if (u.username || u.password || /[?#]/.test(url)) return no('carries a user, a query or a fragment');
  if (u.port) return no('has a port in it, and no commons reads one');
  // A name with a dot in it, whose last part starts with a letter (URL has already turned 127.1 and 2130706433 into 127.0.0.1).
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/.test(u.hostname)) return no('does not name a public host');
  if (/\.(local|localhost|internal|lan|home|test|arpa)$/.test(u.hostname)) return no('names a host only this machine or network can reach');
  return null;
}
