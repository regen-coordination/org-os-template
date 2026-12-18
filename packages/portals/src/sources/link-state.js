// The state of a link between two organisations, computed from the records in both repositories (phase 3, DESIGN Q8).
// Each side publishes its own `org.orgosnetwork.link`, naming the other as its subject. The state is computed, never
// stored, and follows org-os's N2 reading (packages/admin/lib/federation/state.mjs) seen from outside, with neither
// side's federation.yaml:
//   - mutual: both sides state it (memberOf answered by hasMember, peerOf by peerOf);
//   - claimed: one side states it, and the other was read and does not;
//   - unknown: one side states it and the other was never read, or a side that stated it before cannot be read now;
//   - withdrawn: no side states it any more, and the earlier reading had one that did. Said once: the reading after
//     that no longer lists it.
// A failed read never moves a link: with an earlier success, that reading is used and its date is said.
// Pure: no network, no disk. A record outside its side's own repository, about anyone but the other side, or that the
// lexicon does not allow is not read.

export const LINK = 'org.orgosnetwork.link';
export const RELATIONS = Object.freeze(['memberOf', 'hasMember', 'peerOf']);
/** The lexicon's bounds on `network` (lexicons/org.orgosnetwork.link.json). */
const NETWORK_MAX_GRAPHEMES = 128;
const NETWORK_MAX_LENGTH = 1280;

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isDid = (v) => typeof v === 'string' && /^did:(plc:[a-z2-7]{24}|web:[A-Za-z0-9.-]+(%3A\d+)?(:[A-Za-z0-9._~%-]+)*)$/.test(v);

/** RFC 3339 with a time and a zone, naming a real moment, as atproto's datetime. Date.parse refuses month 13 and
 *  minute 60 by itself, and accepts 31 February and 24:00: those two are checked here. */
function isDatetime(v) {
  if (typeof v !== 'string' || v.length > 64) return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d, h] = m.slice(1, 5).map(Number);
  if (h > 23 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return false;
  return !Number.isNaN(Date.parse(v));
}

const graphemes = (s) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].length;
const isNetwork = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= NETWORK_MAX_LENGTH && graphemes(v) <= NETWORK_MAX_GRAPHEMES;

/** A link record's value as { subject, relation, network?, createdAt }, or null when the lexicon does not allow it. */
export function parseLink(value) {
  if (!isObj(value) || (value.$type !== undefined && value.$type !== LINK)) return null;
  const { subject, relation, network, createdAt } = value;
  if (!isDid(subject) || !RELATIONS.includes(relation) || !isDatetime(createdAt)) return null;
  if (network !== undefined && !isNetwork(network)) return null;
  return { subject, relation, ...(network !== undefined ? { network } : {}), createdAt };
}

/** The relation the other side states for the same link. */
export const reciprocal = (relation) => (relation === 'memberOf' ? 'hasMember' : relation === 'hasMember' ? 'memberOf' : 'peerOf');

/** Same relation, and the same network or one left unnamed. */
const sameLink = (x, y) => x.relation === y.relation && (x.network === y.network || x.network == null || y.network == null);

/** One side's statements about the other, as { relation (told from the first side), network, uris, since }. */
function statements(self, other, toFirst) {
  const out = new Map();
  for (const r of self.reading?.records ?? []) {
    if (typeof r?.uri !== 'string' || !r.uri.startsWith(`at://${self.did}/${LINK}/`)) continue;
    const v = parseLink(r.value);
    if (!v || v.subject !== other.did) continue;
    const relation = toFirst(v.relation);
    const key = `${relation}|${v.network ?? ''}`;
    const s = out.get(key) ?? { relation, network: v.network ?? null, uris: [], since: v.createdAt };
    s.uris.push(r.uri);
    if (v.createdAt < s.since) s.since = v.createdAt;
    out.set(key, s);
  }
  return [...out.values()];
}

/**
 * Every link between two organisations, each with its state, told from the first side (`relation` is how `a` relates
 * to `b`). Each side is { did, reading: { records: [{ uri, value }], readAt } | null, failedAt?: string | null }:
 * `reading` is the last successful reading of its link records, null when it was never read; `failedAt`, a later read
 * that failed. `previous` is this function's earlier answer for the same pair, so a deleted record reads as withdrawn.
 * A network named on one side only is the same link; two different networks are two links.
 * @returns {{ relation: string, network: string | null, state: 'mutual' | 'claimed' | 'unknown' | 'withdrawn',
 *   by: string[], withdrawnBy: string[], since: string | null, uris: Record<string, string[]>, reason: string | null }[]}
 */
export function linkStates(a, b, { previous = [] } = {}) {
  if (!isDid(a?.did) || !isDid(b?.did) || a.did === b.did) throw new Error('linkStates: give two organisations, each by its DID');
  const before = (previous ?? []).filter(isObj);

  const links = [];
  const add = (did, s) => {
    const same = links.filter((l) => !l.uris[did] && sameLink(l, s));
    const link = same.length === 1 ? same[0] : { relation: s.relation, network: s.network, uris: {}, sinces: [] };
    if (same.length !== 1) links.push(link);
    link.network ??= s.network;
    link.uris[did] = s.uris;
    link.sinces.push(s.since);
  };
  for (const s of statements(a, b, (r) => r)) add(a.did, s);
  for (const s of statements(b, a, reciprocal)) add(b.did, s);
  // An earlier link that no side states now stays until it is said to be withdrawn.
  for (const p of before) {
    if (p.by?.length && !links.some((l) => sameLink(l, p))) links.push({ relation: p.relation, network: p.network ?? null, uris: {}, sinces: [] });
  }

  const usedEarlier = [a, b].filter((s) => s.reading && s.failedAt)
    .map((s) => `${s.did} could not be read at ${s.failedAt}; its reading of ${s.reading.readAt} is used`);
  return links
    .map((l) => {
      const by = [a.did, b.did].filter((d) => l.uris[d]);
      const was = before.find((p) => sameLink(p, l))?.by ?? [];
      const withdrawnBy = [a, b].filter((s) => s.reading && was.includes(s.did) && !by.includes(s.did)).map((s) => s.did);
      const unread = [a, b].filter((s) => !s.reading && ((by.length && !by.includes(s.did)) || was.includes(s.did)));
      const state = unread.length ? 'unknown' : by.length === 2 ? 'mutual' : by.length === 1 ? 'claimed' : 'withdrawn';
      const reason = [
        ...unread.map((s) => `${s.did} was never read${s.failedAt ? `; the read at ${s.failedAt} failed` : ''}`),
        ...usedEarlier,
      ].join('. ') || null;
      const since = state === 'mutual' || state === 'claimed' ? l.sinces.reduce((x, y) => (x > y ? x : y)) : null;
      return { relation: l.relation, network: l.network, state, by, withdrawnBy, since, uris: l.uris, reason };
    })
    .sort((x, y) => `${x.relation}|${x.network ?? ''}`.localeCompare(`${y.relation}|${y.network ?? ''}`));
}

/**
 * Every link between the accounts of a network, as the snapshot writes it and the portal draws it: `readings` maps each
 * account's DID to its reading ({ records, readAt }) or to null when it was never read. Each pair is told from its first
 * DID in sort order, so a later reading can take this answer back as `previous`. Pairs with no link are left out.
 * @returns {({ a: string, b: string } & ReturnType<typeof linkStates>[number])[]}
 */
export function networkLinks(readings, { previous = [] } = {}) {
  const dids = [...readings.keys()].filter(isDid).sort();
  const out = [];
  for (let i = 0; i < dids.length; i++) {
    for (let j = i + 1; j < dids.length; j++) {
      const [a, b] = [dids[i], dids[j]];
      const before = (previous ?? []).filter((p) => p?.a === a && p?.b === b);
      for (const l of linkStates({ did: a, reading: readings.get(a) ?? null }, { did: b, reading: readings.get(b) ?? null }, { previous: before })) {
        out.push({ a, b, ...l });
      }
    }
  }
  return out;
}
