/** Reading lists (line e, phase A, 16 Dec 2026): the links a group gathered in Semble, read from its own account's
 *  records. Lexicons read at source, tangled.org/cosmik.network/semble, `src/modules/atproto/infrastructure/lexicons/`,
 *  main 7ef2e112. A page says "reading lists", never Semble's own word for them.
 *
 *  A pure reader: it is handed the records (`readReadingLists` is handed the way to list them) and reaches nothing itself.
 *  It returns what it read, not what a page may draw: every item still passes `admit` when it is wired in (phase B).
 *
 *  Read (p7D's ruling, 01:57Z 16 Dec):
 *  - a list (`network.cosmik.collection`): its `name`, open or closed alike (`accessType` says who may add, not who may read);
 *  - a card (`network.cosmik.card`), a URL card only: `content.url` (else `url`), https only, and `content.metadata.title`;
 *  - a card in a list (`network.cosmik.collectionLink`): `collection.uri`, `card.uri`, `addedBy` (must be the group),
 *    `addedAt` (the day a link and its list are dated by);
 *  - a link its keeper took out (`network.cosmik.collectionLinkRemoval`): `removedLink.uri`.
 *  Left: a list's `description`, `collaborators`, `createdAt`, `updatedAt`; a NOTE card (a person's own words); a card's
 *  `parentCard`, `originalCard`, `provenance`, `createdAt`, and of its metadata `description`, `author` (a person's name),
 *  `siteName`, `imageUrl` (a page loads no picture from an outside address), `publishedDate`, `type`, `retrievedAt`,
 *  `doi`, `isbn`; a link's `originalCard`, `provenance`, `createdAt`; a removal's `collection` and `removedAt`; every
 *  `cid`; `network.cosmik.connection` and `network.cosmik.follow`.
 *  Only records that sit in the group's own account: one whose address names another account is not read, whatever it
 *  points to. */

/** A record as an account's list of records gives it: its address, and the record. */
export type Held = { uri: string; value: Record<string, unknown> }
/** One link of a reading list: the card's address, the page's https address and title, and when it was added. */
export interface ReadingLink { uri: string; url: string; title?: string; added: string }
/** One reading list: the list's address and name, dated by its newest link, and its links, the newest first. */
export interface ReadingList { uri: string; name: string; date: string; links: ReadingLink[] }

const LIST = 'network.cosmik.collection', CARD = 'network.cosmik.card', LINK = 'network.cosmik.collectionLink', REMOVAL = 'network.cosmik.collectionLinkRemoval'
/** The kinds of Semble record a reading list is read from, each asked for once. */
export const READING_LIST_COLLECTIONS = [LIST, LINK, REMOVAL, CARD] as const

const HTTPS = /^https:\/\/[^\s/]+(\/\S*)?$/
const ISO = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const word = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const when = (v: unknown): string | undefined => { const s = word(v); return s && ISO.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined }
const uriOf = (v: unknown): string | undefined => (isObj(v) ? word(v.uri) : undefined)
// by the instant, not the text: two days written with different offsets still go in their order
const newestFirst = <T extends { uri: string }>(dated: (x: T) => string) => (a: T, b: T) => Date.parse(dated(b)) - Date.parse(dated(a)) || a.uri.localeCompare(b.uri)

/** The reading lists in an account's Semble records, the newest first; a list with no link to show is not one. */
export function readingListsOf(did: string, held: Partial<Record<string, Held[]>>): ReadingList[] {
  const own = (collection: string) => (held[collection] ?? []).filter(r => isObj(r) && typeof r.uri === 'string' && r.uri.startsWith(`at://${did}/${collection}/`) && r.uri.length > `at://${did}/${collection}/`.length && isObj(r.value))
  const names = new Map<string, string>()
  for (const r of own(LIST)) { const name = word(r.value.name); if (name) names.set(r.uri, name) }
  const pages = new Map<string, { url: string; title?: string }>()
  for (const r of own(CARD)) {
    if (r.value.type !== 'URL') continue
    const content = isObj(r.value.content) ? r.value.content : {}, url = word(content.url) ?? word(r.value.url)
    if (!url || !HTTPS.test(url)) continue
    const title = isObj(content.metadata) ? word(content.metadata.title) : undefined
    pages.set(r.uri, { url, ...(title ? { title } : {}) })
  }
  const removed = new Set(own(REMOVAL).map(r => uriOf(r.value.removedLink)).filter((u): u is string => u !== undefined))
  const lists = new Map<string, Map<string, ReadingLink>>()
  for (const r of own(LINK)) {
    const list = uriOf(r.value.collection), card = uriOf(r.value.card), added = when(r.value.addedAt)
    if (removed.has(r.uri) || r.value.addedBy !== did || !list || !names.has(list) || !card || !added) continue
    const page = pages.get(card)
    if (!page) continue
    const links = lists.get(list) ?? new Map<string, ReadingLink>(), had = links.get(card)
    if (!had || Date.parse(added) > Date.parse(had.added)) links.set(card, { uri: card, ...page, added })
    lists.set(list, links)
  }
  return [...lists].map(([uri, links]) => {
    const sorted = [...links.values()].sort(newestFirst(l => l.added))
    return { uri, name: names.get(uri)!, date: sorted[0]!.added, links: sorted }
  }).sort(newestFirst(l => l.date))
}

/** The reading lists of an account, asking the reader it is handed for each kind of Semble record once. */
export async function readReadingLists(did: string, list: (collection: string) => Promise<Held[]>): Promise<ReadingList[]> {
  const held: Record<string, Held[]> = {}
  for (const collection of READING_LIST_COLLECTIONS) held[collection] = await list(collection)
  return readingListsOf(did, held)
}
