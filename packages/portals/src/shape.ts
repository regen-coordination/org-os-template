/** The portal file's second shape (`portal: 2`, spec 2026-11-27 §3.1): a wall of boards, each with its own source.
 *  Read strictly, as the first shape is (config.ts): an unknown key or value, or a board given a source it does not
 *  read, stops the build and names the file. No key here can make something public: a source decides that (§3.4). */
import { parse } from 'yaml'
import { OWN_BOARD_ONLY, mayDraw, mayDrawForMembers } from './membrane.ts'
import { PortalConfigError } from './errors.ts'
import { ID, OWN_BOARDS, OWN_KEYS, readOwnFile, taken, type OwnLook, type OwnSentence, type OwnSubject, type OwnWords } from './ownFile.ts'
import { keptAddress, KEPT_URI, PUBLICATION_URI } from './discover.ts'

/** Two addresses that are one page: compared in the kept form; one that cannot be read as an address is no match. */
const sameAddress = (a: string, b: string): boolean => { try { return keptAddress(a) === keptAddress(b) } catch { return false } }
import { LANGS } from './words.ts'
import { BOARD_KINDS, LOOK_THEMES, MAILTO, NOTE_KINDS, VARIANTS_OF, variantsOf, type BoardKind, type NoteKind, type WallCopy } from './model.ts'
/** A slug or a label of nothing but what a slug is tidied of (own.ts subjectKey): hyphens, underscores and spaces. */
const SEPARATORS_ONLY = /^[-_\s]+$/
// Words of a caveat that say it may not be shown yet: the show rule's (line c), one pattern for a portal's file and a record.
import { ASK_FIRST } from './showRule.ts'

export { BOARD_KINDS, VARIANTS_OF, type BoardKind }

export const SOURCE_KINDS = ['list', 'development', 'repository', 'portals', 'index', 'account', 'funding', 'calendar', 'certified', 'library', 'shelves', 'members', 'space', 'writing', 'news', 'photos', 'books'] as const
export type SourceKind = typeof SOURCE_KINDS[number]
/** Which sources each board reads (§3.2): a wrong pair stops the build. */
export const SOURCES_OF: Record<BoardKind, readonly SourceKind[]> = {
  picture: ['list'], offer: ['list'], fund: ['list', 'funding'], list: ['list', 'members', 'space'], links: ['list', 'members', 'space', 'account'],
  standing: ['development', 'list'], with: ['portals'], build: ['repository', 'list'], cards: ['portals', 'list', 'members', 'space', 'account'], latest: ['index'],
  facts: ['list', 'account'], work: ['portals', 'list'], networks: ['index', 'list'], needs: ['account', 'index', 'list'],
  calls: ['calendar', 'list', 'members'], calendar: ['calendar', 'list', 'members'], joining: ['list'],
  map: ['index'], members: ['index'], knows: ['index'], asks: ['index', 'list'],
  libraries: ['index'], notes: ['index', 'account'], cites: ['index'], add: ['list'], pools: ['funding'],
  record: ['certified', 'shelves'], collections: ['library', 'shelves', 'index', 'account'], globe: ['certified'], runs: ['list'],
  writing: ['writing'], news: ['news'], photos: ['photos'], books: ['books'],
}
/** What else a links or cards board reads of the portal's own account: the words a file writes, never another app's own names. */
export const ACCOUNT_READS = { 'reading-lists': 'links', datasets: 'cards', needs: 'needs' } as const satisfies Record<string, BoardKind>
export type AccountReads = keyof typeof ACCOUNT_READS
export const STARTERS = ['project', 'group', 'network', 'collection', 'library'] as const
export const THEMES = ['house', 'bare', 'rc', 'plain', 'instance', ...LOOK_THEMES] as const
/** A page dressed in its own stylesheet (0.5.0, ownFile.ts): made by the command only, so it is not among the themes a
 *  screen offers, and it is none of the six looks. */
export const OWN_THEME = 'own'

/** A note on a subject: where it was read, how, and when. The file's keeper reads it and writes it here; the note stays in its library. */
export interface ShelfNote { title: string; library: string; how: 'site' | 'files' | 'account' | 'test'; read: string; /** The note's own day, where its keeper gives it: a record of shelves runs by it (0.4.1). */ published?: string; /** What its own line says beside it: drawn with it. */ caveat?: string; href?: string; /** The account it is on: only so that the leave-off list reaches it. On no page. */ account?: string; review?: 'unreviewed' | 'unclear'
  /** What kind of note it is, as its keeper read it: its tile's face. A note read from a site that says none is a site. */
  kind?: NoteKind }
/** A subject of a commons, with the notes it points to (spec 2026-11-29 §9). */
export interface Shelf { name: string; lead?: string; notes: ShelfNote[] }
export interface ListItem { title?: string; text?: string; href?: string; image?: string; caption?: string; date?: string; /** The day this group's own page was read: it did not ask to be here. */ read?: string }
export type SourceSpec =
  | { list: ListItem[] } | { development: string } | { repository: string } | { portals: string[] }
  /** `subjects`: how many subjects a collections board draws, `limit` notes of each. */
  | { index: { limit: number; subject?: string; member?: string; subjects?: number } }
  /** The portal's own account. `collection`: one kind of its records; with none, its notes of every kind (a notes or a
   *  collections board). `subjects`: as the index's, on a collections board. `reads`: its reading lists (a links board) or
   *  its datasets (a cards board), and nothing else of it (line e, phase B). */
  | { account: { did: string; collection?: string; limit: number; subjects?: number; reads?: AccountReads } }
  | { funding: { show: 'funders' | 'pools' | 'calls'; limit: number } }
  /** A public calendar's address, or the address and how many coming events to draw (ten where it says none, 0.4.1). */
  | { calendar: string } | { calendar: { url: string; limit: number } }
  /** `notes`: how many of the libraries' notes a record draws among the updates. */
  | { certified: { show: 'groups' | 'updates'; limit: number; notes?: number } }
  | { library: { name: string; limit: number } }
  /** `subjects`: on a collections board, the library's own notes grouped by subject, the most notes first (item J). */
  | { library: { own: true; limit: number; subjects?: number; /** A subject's label, by its slug: the file's words, drawn where the library has only a slug (Catalunya 16). */ labels?: Record<string, string> } }
  /** The file's own `shelves`. */
  | { shelves: true }
  | { members: string }
  /** An AT Proto space under the portal's own account (8 Dec 2026): named here, read only in a signed-in member's own session,
   *  never by a build. `collection`: the one kind of record the board draws from it. */
  | { space: { address: string; collection: string; limit: number } }
  /** Posts people wrote in their own tools, standard.site's documents (0.4.7): those on a publication's own account that name
   *  it, and every one on an account, by its DID or its handle; 1 to 20 names in all, and how many posts the board draws. */
  | { writing: WritingSpec }
  /** A group's own short posts, app.bsky.feed.post (0.4.8): of the one to five accounts named, by DID or handle, and how
   *  many posts the board draws. */
  | { news: NewsSpec }
  /** Galleries a group made on Grain (0.4.9): one to six, each by its at:// address, and how many photos of each are drawn. */
  | { photos: PhotosSpec }
  /** A group's own books on Bookhive (0.4.9), `buzz.bookhive.book`: of the portal's own account (its about), how many,
   *  and which statuses. */
  | { books: BooksSpec }
/** What a writing board reads (0.4.7): publications by their at:// address, accounts by their DID or handle, and its limit. */
export interface WritingSpec { publications?: string[]; accounts?: string[]; limit: number }
/** The most names a writing board reads, the most posts it draws, and how many it draws where its file says none. */
export const WRITING_NAMES_MAX = 20, WRITING_LIMIT_MAX = 50, WRITING_LIMIT = 12
/** What a news board reads (0.4.8): accounts by their DID or handle, and its limit. */
export interface NewsSpec { accounts: string[]; limit: number }
/** The most accounts a news board reads, the most posts it draws, and how many it draws where its file says none. */
export const NEWS_ACCOUNTS_MAX = 5, NEWS_LIMIT_MAX = 30, NEWS_LIMIT = 10
/** What a photos board reads (0.4.9): galleries by their at:// address, one by one, and how many photos of each. */
export interface PhotosSpec { galleries: string[]; perGallery: number }
/** The most galleries a photos board names, the most photos it draws of one, and how many where its file says none. */
export const PHOTOS_GALLERIES_MAX = 6, PHOTOS_PER_GALLERY_MAX = 24, PHOTOS_PER_GALLERY = 12
/** A book's status a books board may draw (0.4.9): an abandoned book never is. */
export const BOOK_STATUSES = ['finished', 'reading', 'wantToRead'] as const
export type BookStatus = typeof BOOK_STATUSES[number]
/** What a books board reads (0.4.9): the portal's own account, named by its about and never in the source; how many books;
 *  and, where it says, only these statuses. */
export interface BooksSpec { limit: number; status?: BookStatus[] }
/** The most books a books board draws, and how many where its file says none. */
export const BOOKS_LIMIT_MAX = 50, BOOKS_LIMIT = 20
/** A gallery's address: its account's DID, the gallery type, a TID as its key (the type's `key: tid`). Never a handle. */
export const GALLERY_URI = /^at:\/\/did:(?:plc:[a-z2-7]{24}|web:[a-z0-9.-]+)\/social\.grain\.gallery\/[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/
/** What a board says while its source has nothing to show (4 Dec 2026): a sentence of the file's, and a page to go to. */
export interface Waits { text: string; href?: string; link?: string }
export interface BoardSpec { /** With `theme: own` (0.5.0): what the board is called in the page, for its sheet and its links. */ id?: string; /** Drawn only in a preview: a public build leaves it out before its source is read (item J). */ preview?: true; /** The address of the Open yours step: each card with a page gets a Begin from this link there (Explore, LD-2026-077). */ begin?: string; /** A runs board's second row: apps that work with the same accounts, which the page does not read (wall6). */ alongside?: ListItem[]; /** Kept on the page while its source has nothing, saying this. Never a members' board. */ waits?: Waits; /** A members' board shown on a public page as a lock and this sentence, its source never read. */ locked?: string; kind: BoardKind; source: SourceSpec; layer?: 'member'; variant?: string; heading?: string; lead?: string; /** What the way in to it says, at the top of the page. */ way?: string; /** It has a page of its own, with everything it reads in one table. */ page?: true; today?: string[]; next?: string[] }
export interface WallConfig {
  shape: 2; file: string; name: string
  starter: typeof STARTERS[number]; about?: string; theme: typeof THEMES[number] | typeof OWN_THEME
  /** the half of a look theme it is drawn in, where not the theme's own (wall6, 8 Dec 2026) */
  mode?: 'light' | 'dark'
  /** The language the engine's own words are drawn in (words.ts), and the page's lang; English where it names none. A
   *  group's own text is drawn as written, in any language. */
  lang?: string
  copy: WallCopy
  boards: BoardSpec[]
  /** Where the page is published: on GitHub Pages from a repository, or at an address alone, the group's to host there
   *  (portals 0.3.0: a page taken away from the website goes on any static host). */
  publish?: { target: 'github-pages'; repo: string; url: string } | { target?: undefined; repo?: undefined; url: string }
  audience: 'public' | 'members'
  /** An https page where a group asks not to be shown. Never an address or a number (LD-2026-054 item 5). */
  leaveOff?: string
  /** The line at the foot in the file's own words: its text, and the words in it that carry the link to leave_off. A page
   *  with them shows the line whatever it reads (a hand-made list of groups is groups too); one without keeps the rule. */
  leaveOffWords?: { text: string; link: string }
  /** The counts at the top: what the snapshot holds, or the page's own boards. */
  opening?: 'reads' | 'boards' | 'subjects'
  /** With `theme: own` only (0.5.0): its sheet and fonts, the subjects it may show, the opening's sentence, a few words. */
  look?: OwnLook; subjects?: OwnSubject[]; sentence?: OwnSentence; words?: OwnWords
  /** Accounts the keeper knows are tests: whatever is read from them says so. */
  testAccounts?: string[]
  /** The subjects of a commons, for its Collections and Record. */
  shelves?: Shelf[]
  /** Explore (LD-2026-077): false asks readers not to list it; unset or true, it is listed. Public portals only. */
  listed?: boolean
  /** The page it began from: a standard.site publication's at:// address, or an https page. Public portals only. */
  beganFrom?: string
  /** Where this portal's own publication is, at://<did>/site.standard.publication/<key>: written here at its first publish, so
   *  that a republish updates the same record (architect's ruling, 12 Dec 2026). */
  publication?: string
  /** `own_amounts: preview` (0.4.2): the group's own notes whose titles state an amount are drawn in a preview only; a public
   *  build leaves them out, counted by the board's place. Unset, as released: drawn everywhere. */
  ownAmounts?: 'preview'
  /** `workings: false` (0.4.5): the page leaves off the engine's workings: each board's switch between drawings, the line
   *  saying where it reads from, and the foot on how the page is made. Unset or true, as released: they are drawn. */
  workings?: false
}

const NAME = /^[a-z0-9][a-z0-9-]*$/
const SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const HTTPS = /^https:\/\/[^\s/]+(\/\S*)?$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const DID = /^did:(plc:[a-z2-7]{24}|web:[a-z0-9.-]+|plc:[a-z0-9]{3,32})$/
/** An account's handle, as AT Proto writes one: a host name of two labels or more. */
export const HANDLE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/
const NSID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+\.[a-zA-Z][a-zA-Z0-9]*$/
/** A space's address (proposal 0016): `at:space/<authority>/<space type>/<key>`, the space itself and nothing in it. */
const SPACE = /^at:space\/(did:(?:plc:[a-z2-7]{24}|web:[a-z0-9.-]+))\/([a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+\.[a-zA-Z][a-zA-Z0-9]*)\/([A-Za-z0-9._:~-]{1,512})$/
const TOP = ['portal', 'starter', 'about', 'theme', 'mode', 'copy', 'boards', 'publish', 'audience', 'leave_off', 'leave_off_words', 'opening', 'shelves', 'test_accounts', 'listed', 'began_from', 'publication', 'lang', 'own_amounts', 'workings', ...OWN_KEYS]
const BOARD = ['kind', 'id', 'source', 'layer', 'variant', 'heading', 'lead', 'way', 'page', 'today', 'next', 'waits', 'locked', 'alongside', 'begin', 'preview']
const SHELF = ['name', 'lead', 'notes'], NOTE_KEYS = ['title', 'library', 'how', 'read', 'published', 'href', 'account', 'review', 'caveat', 'ask', 'kind']
const ITEM = ['title', 'text', 'href', 'image', 'caption', 'date', 'read', 'ask']

/** The boards that may have a page of their own: those that draw a part of what they read. */
const PAGED: readonly BoardKind[] = ['record', 'collections', 'latest', 'notes']
/** What a members' board may be (decisions, calls, working notes): never a list of people or groups. */
const MEMBER_KINDS: readonly BoardKind[] = ['list', 'links', 'cards', 'calls', 'calendar']

/** Whether a wall draws groups or notes the page read for itself, from groups who never asked to be on it: any board that
 *  reads the network's snapshot or index, whatever of it, and any list that says a group's page was read. */
/** Whether a page draws groups that did not ask to be on it. A board drawn only in a preview counts only for a preview: a
 *  public build leaves it out before it is read (swarm V 9). */
/** Whether the page draws, from its own file, groups read from their pages (a list's read items, a shelf's notes, a runs
 *  board's read items beside it): the list of who asked to be left off is applied to them, so a public build needs one
 *  (A LEAVE-OFF FAULT, 17 Dec 2026). */
export const drawsWrittenReads = (w: WallConfig): boolean => w.boards.some(b => b.preview !== true && ('shelves' in b.source
  || ('list' in b.source && b.source.list.some(i => i.read !== undefined)) || (b.alongside ?? []).some(i => i.read !== undefined)))

/** Whether the page draws groups through the index or the network's snapshot (its opening, or a board that reads them):
 *  the list of who asked to be left off reaches those only through the index it opened. */
export const drawsIndexReads = (w: WallConfig): boolean => w.opening === 'reads' || w.boards.some(b => b.preview !== true && ('certified' in b.source || 'index' in b.source || ('library' in b.source && !('own' in b.source.library))))

export const drawsReadGroups = (w: WallConfig, o: { preview?: boolean } = {}): boolean => w.opening === 'reads' || w.boards.some(b => (o.preview === true || b.preview !== true) && ('certified' in b.source || 'index' in b.source || 'shelves' in b.source || ('list' in b.source && b.source.list.some(i => i.read !== undefined)) || ('library' in b.source && !('own' in b.source.library))))

const MESSENGERS = /(^|\.)(wa\.me|whatsapp\.com|whatsapp\.net|t\.me|telegram\.(me|org|dog)|signal\.(me|group|org)|m\.me|messenger\.com|line\.me|viber\.com|wechat\.com|discord\.(gg|com))$/
/** The page where a group asks to be left off: a plain https page, with nothing in its address that is a person's: no
 *  message app, sign-in, query, number long enough to be a phone's, or address. */
function contactPage(v: string): boolean {
  let u: URL
  try { u = new URL(v) } catch { return false }
  return u.protocol === 'https:' && !/\s/.test(v) && !u.username && !u.password && !u.port && !u.search && !u.hash && /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname)
    && !MESSENGERS.test(u.hostname) && !/@|%40/i.test(v) && !/(\d[\s().+_-]*){7,}/.test(decodeURIComponent(u.pathname)) && !/[?#]/.test(v)
}

/** Whether a file is in this shape: its top mapping has `portal`. A file that is not YAML is not. */
export function isWallFile(text: string): boolean {
  try { const d = parse(text); return d !== null && typeof d === 'object' && !Array.isArray(d) && 'portal' in d } catch { return false }
}

export function parseWallConfig(text: string, name: string, file = `portals/${name}.yaml`): WallConfig {
  const bad = (why: string): never => { throw new PortalConfigError(`${file}: ${why}`) }
  const show = (v: unknown) => (typeof v === 'string' ? `"${v}"` : JSON.stringify(v))
  if (!NAME.test(name)) bad(`the name ${show(name)} must be lowercase letters, digits and hyphens`)
  let doc: unknown
  try { doc = parse(text) } catch (e) { return bad(`not valid YAML (${(e as Error).message.split('\n')[0]})`) }
  const mapping = (v: unknown, at: string, keys: string[]): Record<string, any> => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) bad(`${at} must be a mapping, not ${show(v)}`)
    for (const k of Object.keys(v as object)) if (!keys.includes(k)) bad(`${at === 'the file' ? '' : `${at}: `}unknown key "${k}" (expected ${keys.join(', ')})`)
    return v as Record<string, any>
  }
  const text1 = (v: unknown, at: string): string => { if (typeof v !== 'string' || v.trim() === '') bad(`${at} must be a non-empty string, not ${show(v)}`); return v as string }
  const strings = (v: unknown, at: string): string[] => { if (!Array.isArray(v)) bad(`${at} must be a list, not ${show(v)}`); return (v as unknown[]).map((x, i) => text1(x, `${at}[${i}]`)) }
  const oneOf = <T extends string>(v: unknown, all: readonly T[], at: string): T => {
    if (typeof v !== 'string' || !(all as readonly string[]).includes(v)) bad(`${at} ${show(v)} must be one of ${all.join(', ')}`)
    return v as T
  }

  const top = mapping(doc, 'the file', TOP)
  if (top.portal !== 2) bad(`portal must be 2 (the shape of the file), not ${show(top.portal)}`)
  if (top.starter === 'shelf') bad('starter "shelf" is called collection now: write starter: collection')
  const starter = oneOf(top.starter, STARTERS, 'starter')
  const theme = top.theme === OWN_THEME ? OWN_THEME : oneOf(top.theme, THEMES, 'theme')
  const mode = top.mode === undefined ? undefined : oneOf(top.mode, ['light', 'dark'] as const, 'mode')
  if (mode && !(LOOK_THEMES as readonly string[]).includes(theme)) bad(`mode is for the six themes (${LOOK_THEMES.join(', ')}), not ${theme}`)
  const isOwn = theme === OWN_THEME
  for (const k of OWN_KEYS) if (!isOwn && top[k] !== undefined) bad(`${k} is read only with theme: own, a page with its own stylesheet`)
  if (isOwn) for (const k of ['shelves', 'test_accounts'] as const) if (top[k] !== undefined) bad(`${k}: an own look draws the library's own notes and the file's own lists, so it has none`)
  if (isOwn && top.audience === 'members') bad('theme: own is for a public page')
  const own = isOwn ? readOwnFile(top, { bad, show, mapping, text1, oneOf }) : undefined
  // a language the engine has no words in is refused by name, never drawn half in English (p7D, 15 Dec 2026)
  const lang = top.lang === undefined ? undefined : text1(top.lang, 'lang')
  if (lang !== undefined && !(LANGS as readonly string[]).includes(lang)) bad(`lang ${show(lang)}: the engine has no words in it yet; it has ${LANGS.join(', ')}`)
  const c = mapping(top.copy, 'copy', ['title', 'eyebrow', 'headline', 'description', 'accent'])
  const copy: WallConfig['copy'] = { title: text1(c.title, 'copy.title'), headline: text1(c.headline, 'copy.headline') }
  if (isOwn) for (const k of ['eyebrow', 'accent'] as const) if (c[k] !== undefined) bad(`copy.${k}: an own look draws no ${k}: it has a title, a headline and a description`)
  if (c.eyebrow !== undefined) copy.eyebrow = text1(c.eyebrow, 'copy.eyebrow')
  if (c.description !== undefined) copy.description = text1(c.description, 'copy.description')
  if (c.accent !== undefined) { copy.accent = text1(c.accent, 'copy.accent'); if (!copy.headline.includes(copy.accent)) bad(`copy.accent ${show(copy.accent)} must be words the headline has`) }
  // eyebrow reads before headline in the file and on the page
  const ordered: WallConfig['copy'] = { title: copy.title, ...(copy.eyebrow ? { eyebrow: copy.eyebrow } : {}), headline: copy.headline, ...(copy.description ? { description: copy.description } : {}), ...(copy.accent ? { accent: copy.accent } : {}) }

  const dayOf = (v: unknown, at: string): string => { const d = text1(v instanceof Date ? v.toISOString().slice(0, 10) : v, at); if (!DAY.test(d) || Number.isNaN(Date.parse(d))) bad(`${at} ${show(d)} must be a day, YYYY-MM-DD`); return d }
  const item = (v: unknown, at: string): ListItem => {
    const m = mapping(v, at, ITEM)
    if (m.ask !== undefined) bad(`${at} says to ask ${text1(m.ask, `${at}.ask`)} before it is shown: ask first, and take ask out when they have answered`)
    const out: ListItem = {}
    for (const k of ['title', 'text', 'caption'] as const) if (m[k] !== undefined) out[k] = text1(m[k], `${at}.${k}`)
    // a contact item may link an email (0.4.5, item d): mailto: one address, nothing after it
    if (m.href !== undefined) { const h = text1(m.href, `${at}.href`); if (!HTTPS.test(h) && !MAILTO.test(h)) bad(`${at}.href ${show(h)} must be an https:// address or mailto: one email address, with nothing after it`); out.href = h }
    if (m.image !== undefined) {
      const p = text1(m.image, `${at}.image`)
      if (p.startsWith('/') || p.split('/').includes('..') || /^[a-z]+:/i.test(p)) bad(`${at}.image ${show(p)} must be a path inside the repo`)
      if (!/\.(png|jpe?g|webp|gif|avif)$/i.test(p)) bad(`${at}.image ${show(p)} must end in .png, .jpg, .jpeg, .webp, .gif or .avif: a picture is carried into the build, and never .svg`)
      out.image = p
    }
    if (m.date !== undefined) { const d = m.date instanceof Date ? m.date.toISOString().slice(0, 10) : text1(m.date, `${at}.date`); if (!DAY.test(d)) bad(`${at}.date ${show(d)} must be a day, YYYY-MM-DD`); out.date = d }
    if (m.read !== undefined) {
      const d = dayOf(m.read, `${at}.read`)
      if (out.date) bad(`${at} has a date and read: an item has one day`)
      if (!out.href || !HTTPS.test(out.href)) bad(`${at}.read: a page that was read has an https:// href`)
      out.read = d
    }
    if (!out.title && !out.image) bad(`${at} needs a title or an image`)
    return out
  }
  const source = (v: unknown, at: string, kind: BoardKind): SourceSpec => {
    const m = mapping(v, at, [...SOURCE_KINDS])
    const keys = Object.keys(m)
    if (keys.length !== 1) bad(`${at} names ${keys.length === 0 ? 'no source' : keys.join(' and ')}; a board reads one source`)
    const k = keys[0] as SourceKind
    if (!SOURCES_OF[kind].includes(k)) bad(`${at}: ${kind} reads ${SOURCES_OF[kind].join(' or ')}, not ${k}`)
    const val = m[k]
    if (k === 'list') { if (!Array.isArray(val)) bad(`${at}.list must be a list, not ${show(val)}`); return { list: (val as unknown[]).map((x, i) => item(x, `${at}.list[${i}]`)) } }
    if (k === 'development') { const id = text1(val, `${at}.development`); if (!NAME.test(id)) bad(`${at}.development ${show(id)} must be a project id`); return { development: id } }
    if (k === 'repository') { const s = text1(val, `${at}.repository`); if (!SLUG.test(s)) bad(`${at}.repository ${show(s)} must be owner/name`); return { repository: s } }
    if (k === 'portals') {
      const names = strings(val, `${at}.portals`)
      for (const n of names) if (!NAME.test(n)) bad(`${at}.portals: ${show(n)} is not a portal name`)
      return { portals: names }
    }
    const limitOf = (m: Record<string, any>, where: string, max = 50) => {
      const n = m.limit === undefined ? 10 : m.limit
      if (!Number.isInteger(n) || n < 1 || n > max) bad(`${where}.limit ${show(n)} must be a whole number from 1 to ${max}`)
      return n as number
    }
    const didOf = (v: unknown, where: string) => { const d = text1(v, where); if (!DID.test(d)) bad(`${where} ${show(d)} must be a DID (did:plc:… or did:web:…)`); return d }
    if (k === 'account') {
      const a = mapping(val, `${at}.account`, ['did', 'collection', 'limit', 'subjects', 'reads'])
      if (a.subjects !== undefined && kind !== 'collections') bad(`${at}.account.subjects: only a collections board has subjects`)
      // a links or a cards board reads the account only for what `reads` names, and only that (line e, phase B)
      const wants = (Object.keys(ACCOUNT_READS) as AccountReads[]).find(r => ACCOUNT_READS[r] === kind)
      // a needs board may still name its type, as files written before 0.3.1 do (item C)
      if (a.reads === undefined && wants && !(wants === 'needs' && a.collection !== undefined)) bad(`${at}.account: a ${kind} board reads the portal's own account only with reads: ${wants}`)
      if (a.reads !== undefined) {
        const reads = oneOf(a.reads, Object.keys(ACCOUNT_READS) as AccountReads[], `${at}.account.reads`)
        if (ACCOUNT_READS[reads] !== kind) bad(`${at}.account: reads: ${reads} is read only on a ${ACCOUNT_READS[reads]} board`)
        if (a.collection !== undefined) bad(`${at}.account: reads: ${reads} takes no collection`)
        const did = didOf(a.did, `${at}.account.did`)
        if (top.about !== did) bad(`${at}.account reads only the portal's own account: the file's about must be ${show(did)}`)
        return { account: { did, reads, limit: limitOf(a, `${at}.account`) } }
      }
      if (kind === 'collections') {
        if (a.collection !== undefined) bad(`${at}.account: a collections board is of every note of the account, not of one collection`)
        if (!Number.isInteger(a.subjects) || a.subjects < 1 || a.subjects > 50) bad(`${at}.account.subjects ${show(a.subjects)} must be a whole number from 1 to 50: how many subjects the board draws`)
      }
      const every = kind === 'collections' || (kind === 'notes' && a.collection === undefined)
      const coll = every ? undefined : text1(a.collection, `${at}.account.collection`)
      if (coll !== undefined && !NSID.test(coll)) bad(`${at}.account.collection ${show(coll)} must be a collection id (an NSID)`)
      if (coll !== undefined && OWN_BOARD_ONLY.has(coll) && !coll.startsWith('site.standard.')) bad(`${at}.account.collection ${show(coll)} is read by its own board only, never as an account board's collection`)
      if (coll !== undefined && !mayDraw(coll)) bad(`${at}.account.collection ${show(coll)} is not a collection a page may draw`)
      if (coll === 'site.standard.document' || coll === 'site.standard.publication') bad(`${at}.account.collection ${show(coll)} is read by a writing board only: kind: writing, source: { writing: { accounts: [...] } }`)
      const did = didOf(a.did, `${at}.account.did`)
      if (top.about !== did) bad(`${at}.account reads only the portal's own account: the file's about must be ${show(did)}`)
      return { account: { did, ...(coll !== undefined ? { collection: coll } : {}), limit: limitOf(a, `${at}.account`), ...(kind === 'collections' ? { subjects: a.subjects as number } : {}) } }
    }
    if (k === 'funding') {
      const f = mapping(val, `${at}.funding`, ['show', 'limit'])
      return { funding: { show: oneOf(f.show, ['funders', 'pools', 'calls'] as const, `${at}.funding.show`), limit: limitOf(f, `${at}.funding`) } }
    }
    if (k === 'calendar') {
      const ics = (u: string, where: string) => { if (!HTTPS.test(u)) bad(`${where} ${show(u)} must be an https:// address of a public calendar`); return u }
      if (typeof val === 'string') return { calendar: ics(text1(val, `${at}.calendar`), `${at}.calendar`) }
      const c = mapping(val, `${at}.calendar`, ['url', 'limit'])
      return { calendar: { url: ics(text1(c.url, `${at}.calendar.url`), `${at}.calendar.url`), limit: limitOf(c, `${at}.calendar`) } }
    }
    if (k === 'certified') {
      const f = mapping(val, `${at}.certified`, ['show', 'limit', 'notes'])
      const what = oneOf(f.show, ['groups', 'updates'] as const, `${at}.certified.show`)
      if (kind === 'globe' && what !== 'groups') bad(`${at}: globe reads certified groups, not ${what}`)
      if (f.notes !== undefined && (kind !== 'record' || what !== 'updates' || !Number.isInteger(f.notes) || f.notes < 1 || f.notes > 50)) bad(`${at}.certified.notes ${show(f.notes)}: a record of updates may have from 1 to 50 of the libraries' notes among them`)
      return { certified: { show: what, limit: limitOf(f, `${at}.certified`, what === 'groups' ? 500 : 50), ...(f.notes !== undefined ? { notes: f.notes as number } : {}) } }
    }
    if (k === 'library') {
      const f = mapping(val, `${at}.library`, ['name', 'own', 'limit', 'subjects', 'labels'])
      if (f.own !== undefined) {
        if (f.own !== true || f.name !== undefined) bad(`${at}.library is own: true, or a name; not both, and own is nothing else`)
        if (f.subjects !== undefined && kind !== 'collections') bad(`${at}.library.subjects: only a collections board has subjects`)
        if (f.subjects !== undefined && (!Number.isInteger(f.subjects) || (f.subjects as number) < 1 || (f.subjects as number) > 50)) bad(`${at}.library.subjects ${show(f.subjects)} must be a whole number from 1 to 50: how many subjects the board draws`)
        let labels: Record<string, string> | undefined
        if (f.labels !== undefined) {
          if (f.subjects === undefined) bad(`${at}.library.labels: a subject is labelled only with subjects`)
          const m = f.labels
          if (typeof m !== 'object' || m === null || Array.isArray(m) || Object.keys(m).length === 0) bad(`${at}.library.labels must map a subject's slug to its label`)
          labels = {}
          for (const [slug, label] of Object.entries(m as Record<string, unknown>)) {
            if (slug.trim() === '' || typeof label !== 'string' || label.trim() === '' || label.length > 80) bad(`${at}.library.labels.${slug}: a label is the words a page draws for that subject, 1 to 80 characters`)
            // hyphens, underscores and spaces are how a slug is tidied: of nothing else, a label names no subject and a slug
            // matches none a note carries; refused here in the file's own words, never dropped (0.4.1, swarm A3 lead 4)
            if (SEPARATORS_ONLY.test(slug)) bad(`${at}.library.labels.${slug}: a slug of nothing but hyphens, underscores and spaces is no subject's: name the subject a note carries`)
            if (SEPARATORS_ONLY.test(label as string)) bad(`${at}.library.labels.${slug}: a label of nothing but hyphens, underscores and spaces names no subject: write the words a page draws for it`)
            labels[slug] = (label as string).trim()
          }
        }
        return { library: { own: true, limit: limitOf(f, `${at}.library`), ...(f.subjects !== undefined ? { subjects: f.subjects as number } : {}), ...(labels ? { labels } : {}) } }
      }
      if (f.subjects !== undefined || f.labels !== undefined) bad(`${at}.library.${f.subjects !== undefined ? 'subjects' : 'labels'}: only a library's own notes are grouped by subject here`)
      const n = text1(f.name, `${at}.library.name`); if (!NAME.test(n)) bad(`${at}.library.name ${show(n)} must be a library's name (lowercase letters, digits and hyphens)`)
      return { library: { name: n, limit: limitOf(f, `${at}.library`) } }
    }
    if (k === 'shelves') { if (val !== true) bad(`${at}.shelves must be true: the subjects are the file's own shelves`); if (top.shelves === undefined) bad(`${at}.shelves: the file has no shelves`); return { shelves: true } }
    if (k === 'space') {
      const sp = mapping(val, `${at}.space`, ['address', 'collection', 'limit'])
      const address = text1(sp.address, `${at}.space.address`), m = SPACE.exec(address)
      if (!m || m[3] === '.' || m[3] === '..') bad(`${at}.space.address ${show(address)} must be a space's address, at:space/<the account's DID>/<space type>/<key>, and nothing after it`)
      if (top.about !== m![1]) bad(`${at}.space: a members' board reads a space under the portal's own account: the file's about must be ${show(m![1])}`)
      const coll = text1(sp.collection, `${at}.space.collection`)
      if (!NSID.test(coll) || !mayDrawForMembers(coll)) bad(`${at}.space.collection ${show(coll)} is not one a members' board may draw (needs, offers or notes; never people or groups)`)
      return { space: { address, collection: coll, limit: limitOf(sp, `${at}.space`) } }
    }
    if (k === 'writing') {
      const w = mapping(val, `${at}.writing`, ['publications', 'accounts', 'limit'])
      const publications = w.publications === undefined ? [] : strings(w.publications, `${at}.writing.publications`)
      const accounts = w.accounts === undefined ? [] : strings(w.accounts, `${at}.writing.accounts`)
      for (const p of publications) if (!PUBLICATION_URI.test(p)) bad(`${at}.writing.publications: ${show(p)} must be a standard.site publication's address, at://<did>/site.standard.publication/<key>`)
      for (const a of accounts) if (!DID.test(a) && !HANDLE.test(a)) bad(`${at}.writing.accounts: ${show(a)} must be an account's DID or a handle: did:plc:…, did:web:…, or a name such as someone.example`)
      const all = [...publications, ...accounts]
      if (all.length === 0) bad(`${at}.writing names nothing to read: give publications, accounts, or both`)
      if (all.length > WRITING_NAMES_MAX) bad(`${at}.writing names ${all.length} publications and accounts; a board reads from 1 to ${WRITING_NAMES_MAX}`)
      for (const [i, x] of all.entries()) if (all.indexOf(x) !== i) bad(`${at}.writing names ${show(x)} twice`)
      const limit = w.limit === undefined ? WRITING_LIMIT : w.limit
      if (!Number.isInteger(limit) || limit < 1 || limit > WRITING_LIMIT_MAX) bad(`${at}.writing.limit ${show(limit)} must be a whole number from 1 to ${WRITING_LIMIT_MAX}`)
      return { writing: { ...(publications.length > 0 ? { publications } : {}), ...(accounts.length > 0 ? { accounts } : {}), limit: limit as number } }
    }
    if (k === 'news') {
      const w = mapping(val, `${at}.news`, ['accounts', 'limit'])
      const accounts = w.accounts === undefined ? [] : strings(w.accounts, `${at}.news.accounts`)
      if (accounts.length === 0) bad(`${at}.news names no account to read: give accounts, from 1 to ${NEWS_ACCOUNTS_MAX}, each a DID or a handle`)
      if (accounts.length > NEWS_ACCOUNTS_MAX) bad(`${at}.news names ${accounts.length} accounts; a board reads from 1 to ${NEWS_ACCOUNTS_MAX}`)
      for (const a of accounts) if (!DID.test(a) && !HANDLE.test(a)) bad(`${at}.news.accounts: ${show(a)} must be an account's DID or a handle: did:plc:…, did:web:…, or a name such as someone.example`)
      for (const [i, x] of accounts.entries()) if (accounts.indexOf(x) !== i) bad(`${at}.news names ${show(x)} twice`)
      const limit = w.limit === undefined ? NEWS_LIMIT : w.limit
      if (!Number.isInteger(limit) || limit < 1 || limit > NEWS_LIMIT_MAX) bad(`${at}.news.limit ${show(limit)} must be a whole number from 1 to ${NEWS_LIMIT_MAX}`)
      return { news: { accounts, limit: limit as number } }
    }
    if (k === 'photos') {
      const w = mapping(val, `${at}.photos`, ['galleries', 'perGallery'])
      const galleries = w.galleries === undefined ? [] : strings(w.galleries, `${at}.photos.galleries`)
      if (galleries.length === 0) bad(`${at}.photos names no gallery to read: give galleries, from 1 to ${PHOTOS_GALLERIES_MAX}, each by its at:// address`)
      if (galleries.length > PHOTOS_GALLERIES_MAX) bad(`${at}.photos names ${galleries.length} galleries; a board reads from 1 to ${PHOTOS_GALLERIES_MAX}`)
      for (const g of galleries) if (!GALLERY_URI.test(g)) bad(`${at}.photos.galleries: ${show(g)} must be the at:// address of a gallery, with its account's DID: at://did:plc:…/social.grain.gallery/<its record key>`)
      for (const [i, x] of galleries.entries()) if (galleries.indexOf(x) !== i) bad(`${at}.photos names ${show(x)} twice`)
      const per = w.perGallery === undefined ? PHOTOS_PER_GALLERY : w.perGallery
      if (!Number.isInteger(per) || per < 1 || per > PHOTOS_PER_GALLERY_MAX) bad(`${at}.photos.perGallery ${show(per)} must be a whole number from 1 to ${PHOTOS_PER_GALLERY_MAX}`)
      return { photos: { galleries, perGallery: per as number } }
    }
    if (k === 'books') {
      const w = mapping(val, `${at}.books`, ['limit', 'status'])
      // only the portal's own account, the one its about names: the source names none (never another's books)
      if (typeof top.about !== 'string' || !DID.test(top.about)) bad(`${at}.books reads only the portal's own account: the file's about must be that account's DID (did:plc:… or did:web:…)`)
      const limit = w.limit === undefined ? BOOKS_LIMIT : w.limit
      if (!Number.isInteger(limit) || limit < 1 || limit > BOOKS_LIMIT_MAX) bad(`${at}.books.limit ${show(limit)} must be a whole number from 1 to ${BOOKS_LIMIT_MAX}`)
      if (w.status === undefined) return { books: { limit: limit as number } }
      if (!Array.isArray(w.status) || w.status.length === 0) bad(`${at}.books.status must be a list of one or more of finished, reading or wantToRead, not ${show(w.status)}`)
      const status = w.status as unknown[]
      for (const x of status) {
        if (x === 'abandoned') bad(`${at}.books.status: an abandoned book is never drawn, so abandoned is not a status a board lists`)
        if (!(BOOK_STATUSES as readonly unknown[]).includes(x)) bad(`${at}.books.status: ${show(x)} must be finished, reading or wantToRead`)
      }
      for (const [i, x] of status.entries()) if (status.indexOf(x) !== i) bad(`${at}.books.status names ${show(x)} twice`)
      return { books: { limit: limit as number, status: status as BookStatus[] } }
    }
    if (k === 'members') { const n = text1(val, `${at}.members`); if (!NAME.test(n)) bad(`${at}.members ${show(n)} must be the name of a file in private/portal (lowercase letters, digits and hyphens)`); return { members: n } }
    const ix = mapping(val, `${at}.index`, ['limit', 'subject', 'member', 'subjects'])
    if (ix.subjects !== undefined && kind !== 'collections') bad(`${at}.index.subjects: only a collections board has subjects`)
    if (kind === 'collections') {
      if (!Number.isInteger(ix.subjects) || ix.subjects < 1 || ix.subjects > 50) bad(`${at}.index.subjects ${show(ix.subjects)} must be a whole number from 1 to 50: how many subjects the board draws`)
      if (ix.subject !== undefined || ix.member !== undefined) bad(`${at}.index: a collections board is of subjects, not of one subject or one member`)
      return { index: { subjects: ix.subjects as number, limit: limitOf(ix, `${at}.index`) } }
    }
    return { index: { limit: limitOf(ix, `${at}.index`), ...(ix.subject !== undefined ? { subject: text1(ix.subject, `${at}.index.subject`) } : {}), ...(ix.member !== undefined ? { member: didOf(ix.member, `${at}.index.member`) } : {}) } }
  }
  let shelves: Shelf[] | undefined
  if (top.shelves !== undefined) {
    if (!Array.isArray(top.shelves) || top.shelves.length === 0) bad(`shelves must be a list of at least one subject, not ${show(top.shelves)}`)
    shelves = (top.shelves as unknown[]).map((v, i) => {
      const at = `shelves[${i}]`, m = mapping(v, at, SHELF)
      if (!Array.isArray(m.notes) || m.notes.length === 0) bad(`${at}.notes must be a list of at least one note, not ${show(m.notes)}`)
      const notes = (m.notes as unknown[]).map((x, j) => {
        const w = `${at}.notes[${j}]`, n = mapping(x, w, NOTE_KEYS)
        const how = oneOf(n.how, ['site', 'files', 'account', 'test'] as const, `${w}.how`)
        const read = dayOf(n.read, `${w}.read`)
        const note: ShelfNote = { title: text1(n.title, `${w}.title`), library: text1(n.library, `${w}.library`), how, read }
        if (n.href !== undefined) { const h = text1(n.href, `${w}.href`); if (!HTTPS.test(h)) bad(`${w}.href ${show(h)} must be an https:// address`); note.href = h }
        if (n.account !== undefined) { const a = text1(n.account, `${w}.account`); if (!DID.test(a)) bad(`${w}.account ${show(a)} must be a DID (did:plc:… or did:web:…)`); note.account = a }
        if (!note.href && !note.account) bad(`${w} needs an href or an account: with neither, no one could ever be left off`)
        if (n.ask !== undefined) bad(`${w} says to ask ${text1(n.ask, `${w}.ask`)} before it is shown: ask first, and take ask out when they have answered`)
        if (n.caveat !== undefined) { const v = text1(n.caveat, `${w}.caveat`).replace(/\s+/g, ' ').trim(); if (ASK_FIRST.test(v)) bad(`${w}.caveat says to ask first, not to show it, or that it needs permission: it is not shown until that is answered`); note.caveat = v }
        if (n.review !== undefined) note.review = oneOf(n.review, ['unreviewed', 'unclear'] as const, `${w}.review`)
        if (n.kind !== undefined) note.kind = oneOf(n.kind, NOTE_KINDS, `${w}.kind`)
        if (n.published !== undefined) note.published = dayOf(n.published, `${w}.published`)
        return note
      })
      const out: Shelf = { name: text1(m.name, `${at}.name`), notes }
      if (m.lead !== undefined) out.lead = text1(m.lead, `${at}.lead`)
      return { name: out.name, ...(out.lead ? { lead: out.lead } : {}), notes }
    })
    for (const [i, x] of shelves!.entries()) if (shelves!.slice(0, i).some(y => y.name === x.name)) bad(`shelves: "${x.name}" is there twice`)
  }
  if (!Array.isArray(top.boards) || top.boards.length === 0) bad(`boards must be a list of at least one board, not ${show(top.boards)}`)
  const boards: BoardSpec[] = (top.boards as unknown[]).map((v, i) => {
    const at = `boards[${i}]`
    const b = mapping(v, at, BOARD)
    if (b.id !== undefined && !isOwn) bad(`${at}.id is read only with theme: own, a page with its own stylesheet`)
    if (isOwn) {
      const other = Object.keys(b).find(k => !['kind', 'id', 'heading', 'lead', 'source', 'preview'].includes(k))
      if (other !== undefined) bad(`${at}.${other}: an own look draws a board's heading, its lead and what it holds, and nothing else of it`)
      if (b.id !== undefined && (typeof b.id !== 'string' || !ID.test(b.id) || b.id.length > 60 || taken(b.id))) bad(`${at}.id ${show(b.id)} must be lowercase letters, digits and hyphens, and none the page has already (main, board-1)`)
      // read back from what the Hub wrote, the wall of the library's own notes has the engine's name for it
      if (b.kind !== 'collections') oneOf(b.kind, OWN_BOARDS, `${at}.kind`)
    }
    // the file's word for the wall of the library's own notes is the engine's collections board (0.5.0)
    const kind = isOwn && b.kind === 'library' ? 'collections' as const : oneOf(b.kind, BOARD_KINDS, `${at}.kind`)
    const layer = b.layer === undefined ? undefined : oneOf(b.layer, ['member'] as const, `${at}.layer`)
    if (layer && !MEMBER_KINDS.includes(kind)) bad(`${at}: ${kind} is not a kind a members' board may be (${MEMBER_KINDS.join(', ')})`)
    const out: BoardSpec = { kind, ...(b.id !== undefined ? { id: b.id as string } : {}), source: source(b.source, `${at}.source`, kind), ...(layer ? { layer } : {}) }
    if (isOwn) {
      const s = out.source
      if (kind === 'collections' && !('library' in s && 'own' in s.library)) bad(`${at}.source: the library an own look draws is the page's own: { library: { own: true, limit: 50 } }`)
      if ('library' in s && 'own' in s.library && (s.library.subjects !== undefined || s.library.labels !== undefined)) bad(`${at}.source.library: with theme: own the subjects and their labels stand under subjects, at the top of the file`)
      if (kind !== 'collections' && !('list' in s)) bad(`${at}.source: an own look draws a list written in the file here`)
      if ('list' in s) s.list.forEach((x, j) => { if (Object.keys(x).some(k => !['title', 'text', 'href'].includes(k)) || x.title === undefined) bad(`${at}.source.list[${j}]: an own look draws an item's title, text and href, and nothing else of it`) })
    }
    // a portal file is published whole, so a members' board's items are never in it (§11.2)
    if (layer && !('members' in out.source) && !('calendar' in out.source) && !('space' in out.source)) bad(`${at}: a members' board reads members or calendar, or a space`)
    if (!layer && 'members' in out.source) bad(`${at}: only a board with layer: member reads members`)
    if (!layer && 'space' in out.source) bad(`${at}: only a board with layer: member reads a space`)
    if (b.variant !== undefined) out.variant = oneOf(b.variant, variantsOf(kind, theme), `${at}.variant`)
    // a library's own subjects in a look are drawn as tiles or as a table; any other variant would be silently overridden (swarm V 8)
    if (out.variant !== undefined && out.variant !== 'tiles' && out.variant !== 'table' && (LOOK_THEMES as readonly string[]).includes(theme) && 'library' in out.source && 'own' in out.source.library && out.source.library.subjects !== undefined) bad(`${at}.variant: a library's own subjects are drawn as tiles or as a table; ${out.variant} is neither`)
    if (b.heading !== undefined) out.heading = text1(b.heading, `${at}.heading`)
    if (b.lead !== undefined) out.lead = text1(b.lead, `${at}.lead`)
    if (b.page !== undefined) {
      if (b.page !== true) bad(`${at}.page must be true, or not there`)
      if (layer || !PAGED.includes(kind) || !('index' in out.source || 'certified' in out.source || 'library' in out.source || ('account' in out.source && out.source.account.collection === undefined))) bad(`${at}.page: only a ${PAGED.join(', ')} board that reads a part of something has a page of its own`)
      out.page = true
    }
    if (b.preview !== undefined) { if (b.preview !== true) bad(`${at}.preview must be true, or not there`); out.preview = true }
    if (b.waits !== undefined) {
      if (layer) bad(`${at}: a members' board does not wait: it is locked, or left out of a public page`)
      const w = mapping(b.waits, `${at}.waits`, ['text', 'href', 'link'])
      const waits: Waits = { text: text1(w.text, `${at}.waits.text`) }
      if (w.href !== undefined) { const h = text1(w.href, `${at}.waits.href`); if (!HTTPS.test(h)) bad(`${at}.waits.href ${show(h)} must be an https:// address`); waits.href = h }
      if (w.link !== undefined) { if (waits.href === undefined) bad(`${at}.waits.link needs waits.href: the page its words go to`); waits.link = text1(w.link, `${at}.waits.link`) }
      out.waits = waits
    }
    if (b.begin !== undefined) {
      const h = text1(b.begin, `${at}.begin`)
      if (!HTTPS.test(h)) bad(`${at}.begin ${show(h)} must be an https:// address: the Open yours step`)
      if (layer || !('list' in out.source)) bad(`${at}.begin: only a public board that lists pages in the portal file says where to begin from them`)
      out.begin = h
    }
    if (b.alongside !== undefined) {
      if (kind !== 'runs') bad(`${at}: only a runs board has alongside (the apps that work with the same accounts)`)
      if (!Array.isArray(b.alongside) || b.alongside.length === 0) bad(`${at}.alongside must be a list of at least one app`)
      out.alongside = (b.alongside as unknown[]).map((v, j) => item(v, `${at}.alongside[${j}]`))
    }
    if (b.locked !== undefined) { if (!layer) bad(`${at}.locked: only a members' board is locked`); out.locked = text1(b.locked, `${at}.locked`) }
    if (b.way !== undefined) { out.way = text1(b.way, `${at}.way`); if (out.way.length > 60) bad(`${at}.way must be 60 characters at most: it is a button`) }
    for (const k of ['today', 'next'] as const) {
      if (b[k] === undefined) continue
      if (kind !== 'standing') bad(`${at}.${k}: only a standing board has ${k}`)
      out[k] = strings(b[k], `${at}.${k}`)
    }
    return out
  })
  if (isOwn) {
    if (boards.filter(b => b.kind === 'collections').length > 1) bad('boards: an own look draws one library')
    boards.forEach((b, i) => { if (b.id !== undefined && boards.slice(0, i).some(x => x.id === b.id)) bad(`boards: the id ${show(b.id)} is there twice`) })
  }

  let publish: WallConfig['publish']
  if (top.publish !== undefined) {
    const p = mapping(top.publish, 'publish', ['target', 'repo', 'url'])
    if (p.target === undefined && p.repo !== undefined) bad('publish.repo needs target: github-pages, the only place a repository is published to')
    if (p.target !== undefined) oneOf(p.target, ['github-pages'] as const, 'publish.target')
    const repo = p.target === undefined ? undefined : text1(p.repo, 'publish.repo'); if (repo !== undefined && !SLUG.test(repo)) bad(`publish.repo ${show(repo)} must be owner/name`)
    const url = text1(p.url, 'publish.url'); if (!HTTPS.test(url)) bad(`publish.url ${show(url)} must be an https:// address`)
    // one address, one form (p7D, 16 Dec 2026): what could make two strings of it, or name a file, is refused here; it is
    // read as a browser reads it (new URL), and what is typed must already be its one kept form, so no reader meets a raw error
    if (url.includes('\\')) bad(`publish.url ${show(url)} must have no backslash: a browser reads it as a slash, so write the address with /`)
    let parsed: URL | undefined
    try { parsed = new URL(url) } catch { bad(`publish.url ${show(url)} is not an address a browser can open: check its host and port`) }
    if (parsed!.hostname.endsWith('.')) bad(`publish.url ${show(url)} : its host must not end in a dot: write ${parsed!.hostname.slice(0, -1)}`)
    const raw = url.slice('https://'.length), cut = raw.search(/[/?#]/), authority = cut < 0 ? raw : raw.slice(0, cut), rest = cut < 0 ? '' : raw.slice(cut)
    if (authority.includes('@')) bad(`publish.url ${show(url)} must carry no login (a name or password before @): give the page's public address`)
    if (rest.includes('?')) bad(`publish.url ${show(url)} must have no query (?…): give the page's own address`)
    if (rest.includes('#')) bad(`publish.url ${show(url)} must have no fragment (#…): give the page's own address`)
    const segments = rest.split('/').slice(1)
    if (segments.some(x => /^(\.|%2e){1,2}$/i.test(x))) bad(`publish.url ${show(url)} must have no . or .. segment: give the address the page is reached at`)
    if (rest.replace(/\/+$/, '').includes('//')) bad(`publish.url ${show(url)} must have no empty segment (a doubled slash): give the address the page is reached at`)
    // what is typed, with its host in lowercase, a default port dropped and its trailing slashes trimmed, is the kept form
    const kept = keptAddress(url), typed = `https://${authority.toLowerCase().replace(/:443$/, '')}${rest.replace(/\/+$/, '')}`
    if (typed !== kept) bad(`publish.url ${show(url)} is not written in its one form: write ${kept}`)
    // the last segment read decoded: an encoded dot hides no file name (swarm Q, 0.4.1)
    const lastTyped = kept.slice('https://'.length).split('/').slice(1).at(-1) ?? ''
    let last = lastTyped
    try { last = decodeURIComponent(lastTyped) } catch { last = lastTyped }
    // a file name is one of twelve endings, and only those: any other dotted last segment is read as a folder (a
    // repository named after a domain, a version), p7D, 16 Dec 2026
    if (/\.(html?|xhtml|php|aspx?|jsp|json|xml|txt|md|pdf)$/i.test(last)) bad(`publish.url ${show(url)} ends in a file name (${last}): give the folder's address, which serves the page`)
    // the file keeps the kept form: every reader of it is handed the one address (swarm Q, 0.4.1)
    publish = repo === undefined ? { url: kept } : { target: 'github-pages', repo, url: kept }
  }
  const audience = top.audience === undefined ? 'public' : oneOf(top.audience, ['public', 'members'] as const, 'audience')
  const about = top.about === undefined ? undefined : text1(top.about, 'about')

  let testAccounts: string[] | undefined
  if (top.test_accounts !== undefined) { testAccounts = strings(top.test_accounts, 'test_accounts'); if (testAccounts.length === 0 || !testAccounts.every(d => DID.test(d))) bad('test_accounts must be a list of at least one DID (did:plc:… or did:web:…)') }
  shelves?.forEach((x, i) => x.notes.forEach((n, j) => { if (n.how === 'account' && n.account !== undefined && testAccounts?.includes(n.account)) bad(`shelves[${i}].notes[${j}].how says the group's own account, which test_accounts calls a test: say how: test`) }))
  let leaveOff: string | undefined
  if (top.leave_off !== undefined) { const u = text1(top.leave_off, 'leave_off'); let ok = false; try { ok = contactPage(u) } catch { /* an address that cannot be read is not a page */ } if (!ok) bad('leave_off must be a plain https:// page where a group can ask not to be shown: no message app, email, phone number, sign-in or query in its address'); leaveOff = u }
  let leaveOffWords: WallConfig['leaveOffWords']
  if (top.leave_off_words !== undefined) {
    if (leaveOff === undefined) bad('leave_off_words needs leave_off: the page its link goes to')
    const w = mapping(top.leave_off_words, 'leave_off_words', ['text', 'link'])
    const text = text1(w.text, 'leave_off_words.text'), link = text1(w.link, 'leave_off_words.link')
    if (text.split(link).length !== 2) bad(`leave_off_words.link ${show(link)} must be words its text has, once`)
    leaveOffWords = { text, link }
  }

  if (top.workings !== undefined && typeof top.workings !== 'boolean') bad(`workings ${show(top.workings)} must be true or false`)
  let listed: boolean | undefined, beganFrom: string | undefined
  if (top.listed !== undefined) {
    if (typeof top.listed !== 'boolean') bad(`listed ${show(top.listed)} must be true or false`)
    if (audience === 'members') bad('listed: a members\' portal is never listed (it has no publication)')
    listed = top.listed as boolean
  }
  if (top.began_from !== undefined) {
    const b = text1(top.began_from, 'began_from')
    if (audience === 'members') bad('began_from: a members\' portal names nothing it began from (it has no publication)')
    if (!PUBLICATION_URI.test(b) && !HTTPS.test(b)) bad(`began_from ${show(b)} must be a standard.site publication (at://<did>/site.standard.publication/<key>) or an https:// page`)
    if (publish && HTTPS.test(b) && sameAddress(b, publish.url)) bad('began_from is this portal\'s own address: a portal does not begin from itself')
    beganFrom = b
  }
  let publication: string | undefined
  if (top.publication !== undefined) {
    const p = text1(top.publication, 'publication'), m = KEPT_URI.exec(p)
    if (audience === 'members') bad('publication: a members\' portal has none')
    if (!publish) bad('publication needs publish: the address the record gives')
    if (!m) bad(`publication ${show(p)} must be this portal's own record, at://<did>/site.standard.publication/<key>, as its first publish wrote it`)
    if (about?.startsWith('did:') && m![1] !== about) bad('publication is on another account than the file\'s about')
    if (p === beganFrom) bad('began_from is this portal\'s own publication: a portal does not begin from itself')
    publication = p
  }

  return { shape: 2, file, name, starter, ...(about ? { about } : {}), theme, ...(lang !== undefined ? { lang } : {}), ...(mode ? { mode } : {}), copy: ordered, boards, ...(publish ? { publish } : {}), audience, ...(leaveOff ? { leaveOff } : {}), ...(leaveOffWords ? { leaveOffWords } : {}), ...(own ?? {}), ...(shelves ? { shelves } : {}), ...(testAccounts ? { testAccounts } : {}), ...(top.opening !== undefined ? { opening: isOwn ? 'subjects' as const : oneOf(top.opening, ['reads', 'boards'] as const, 'opening') } : {}), ...(listed !== undefined ? { listed } : {}), ...(beganFrom ? { beganFrom } : {}), ...(publication ? { publication } : {}), ...(top.own_amounts !== undefined ? { ownAmounts: oneOf(top.own_amounts, ['preview'] as const, 'own_amounts') } : {}), ...(top.workings === false ? { workings: false as const } : {}) }
}
