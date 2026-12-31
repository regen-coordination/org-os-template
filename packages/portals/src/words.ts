/** The engine's own words (line d's language step; p7D's rulings of 15 Dec 2026, 06:09 UTC, and 16 Dec 2026, 01:53 UTC):
 *  every word a portal's page draws, in one entry per language. The portal file's `lang` picks the entry; a file without it
 *  is drawn in English, byte for byte as before the step. A group's own text (its copy, its boards' headings and leads, its
 *  notes' titles, the names it was read under) is never here: it is drawn as written.
 *
 *  Four rules (p7D, 15 Dec 2026). A sentence is one entry, never its pieces: what was built from pieces (an/a, a plural, a
 *  day) is one function of the values that returns the whole sentence. A sentence may return several pieces where the page
 *  has a link or an element inside it, in the order the page draws them. Dates and numbers belong to the language. What is
 *  not a word stays out: keys, class names, codes compared in code, and the builder's own warnings and refusals.
 *
 *  The membrane writes some of these words into an item when it admits it (a note's marks, how it was read), and the page
 *  and the wall split and compare them later: both always use the one entry the item was admitted with (p7D, condition 1).
 *  The show rule's sentences are its own: the English entry imports them, it never copies them (condition 2). */
import { CAVEAT_MARK, CAVEAT_UNWRITTEN, CAVEAT_WRITTEN, NETWORK, UNCLEAR, markOf, unwrittenOn } from './showRule.ts'
import type { BoardKind, Standing } from './model.ts'
import type { OwnPart } from './ownFile.ts'

/** A sentence with a link or an element inside it: its pieces in the page's order. `N` is what the page puts there. */
type Pieces<N> = (string | N | false | undefined)[]

/** The ways a source is said to have been read, in the foot and a board's head. */
type FromWords = Record<'certified' | 'certifiedAndLibraries' | 'own' | 'library' | 'index' | 'shelves' | 'pages' | 'file' | 'folder' | 'calendar' | 'account' | 'repository' | 'funding' | 'portals' | 'project' | 'writing' | 'news' | 'photos' | 'books', string>

export interface Words {
  /** The page's language, as its `lang` says it. */
  lang: string
  /** A number as the language writes it. */
  number: (n: number) => string
  /** A day (YYYY-MM-DD) as the page writes it: "3 Dec 2026". */
  day: (d: string) => string
  /** The same day without its year, where the month heads it: "3 Dec". */
  dayNoYear: (d: string) => string
  /** A month (YYYY-MM) as a ledger heads it, or the words for a line with no date. */
  month: (k: string) => string
  /** A time of a reading (ISO) as the foot and the counts say it, or the words for one that can't be read. */
  readTime: (iso: string) => string
  /** A date with what it is of (reviewed, first read, posted, read), where the page gives both. */
  when: (dated: string | undefined, day: string) => string
  /** What a date is of, by the code the reading gives it. */
  dated: Record<'reviewed' | 'first read' | 'posted' | 'read', string>

  headings: Record<BoardKind, string>
  skipPortal: string; skipTable: string
  foot: { howH: string; howP: string; readH: string; leftH: string }
  leaveOff: { text: string; link: string }
  /** A page with its own look (0.5.0, OwnPage.tsx). The file may give its own words for the review line and the headings. */
  own: {
    skip: string; library: string; card: string; link: string; showEverything: string
    count: (cards: number, links: number) => string; firstOf: (n: number, all: number) => string
    /** What a page says of an entry's review: `own` is the file's words for it, without a day. */
    reviewed: (day: string, own?: string) => string; aiReviewed: (day: string, own?: string) => string
    parts: Record<'sources' | OwnPart, string>
  }
  back: (title: string) => string
  notesCount: (n: number) => string; linesCount: (n: number) => string
  wholeTable: (title: string) => string
  boardHeads: readonly string[]
  postedAnUpdate: string
  variants: Record<string, string>; graph: string; variant: string; drawAs: string
  inShelf: <N>(shelf: N) => Pieces<N>
  readOn: (day: string) => string
  datedOn: (day: string) => string
  openNote: string; openNoteLabel: (title: string | undefined) => string
  more: (n: number) => string
  viaLibrary: string; viaCertified: string
  /** A note in a record: who, through what, what it added, and when. */
  noteBy: <N>(who: N, via: N | false, kind: string | undefined, when: N | undefined) => Pieces<N>
  /** An update in a record: who, through what, and when. */
  updateBy: <N>(who: N, via: N, when: N | undefined) => Pieces<N>
  readItWhere: string
  readFrom: { certified: string; index: string }
  postingLately: string; postingP: string; howLineH: string; howLineP: string
  aboutIt: string; aboutNote: (title: string) => string
  card: { library: string; subject: string; kind: string; how: string; review: string; caveat: string }
  madeFrom: <N>(host: N) => Pieces<N>
  close: string
  rowScrolls: string; viaTestAccount: string
  /** A board's head: where it was read from, and when. */
  readFromLine: <N>(words: N, at: N | false | undefined) => Pieces<N>
  kindsOfSupport: readonly (readonly [string, string])[]; kindsLabel: string
  waiting: string
  /** A preview's mark on screen (0.3.1, item F): drawn only in a preview, never on a public page. */
  preview: { mark: string; note: string }
  show: string; filters: { all: string; updates: string; notes: string }
  find: { subject: string; allSubjects: string; kind: string; allKinds: string; label: (heading: string) => string; heads: readonly string[] }
  allInTable: (n: number) => string
  standing: string; steps: Record<Standing, string>; today: string; next: string
  alongside: string
  beginFrom: string
  turnTo: string; mapOf: (n: number) => string; pointed: (placed: number, of: number) => string; noPoint: (n: number) => string
  groupsLinks: (groups: number, links: number) => string; noLinks: string; linksBoth: (both: number, of: number) => string
  tiesScroll: string
  tieWords: (names: number, namedBy: number, both: number) => string[]
  tiesCaption: (ties: number, groups: number, both: number) => string
  tieKey: { publishes: string; named: string; notes: string; both: string; one: string }
  noTies: string
  tieRow: (a: string, b: string, both: boolean) => string; bothSay: string; oneSays: string
  portalNav: string; members: string; menu: string
  /** What a group publishes, as the index writes it on a node of the ties and the page reads it back. */
  says: { notes: string; some: string; none: string }
  /** Whether a tie was published from both sides, as the index writes it and the page reads it back. */
  edge: { both: string; one: string }
  /** Said after the name of an account the portal's file says is a test, wherever the name is. */
  fromATest: string

  from: FromWords
  through: (words: string, at?: string) => string
  theReading: (at?: string) => string
  leftOut: { asked: string; tests: string; updates: string; closer: string; notPublic: string }
  counts: {
    certifiedLabel: string; librariesLabel: string; indexLabel: string
    accountsRead: (n: number) => string; notes: (n: number) => string; collections: (n: number) => string
    certifiedText: (updates: number, places: number) => string
    librariesText: (libraries: number) => string
    indexText: string
    readWhen: (time: string) => string
    onPage: string; read: string
    inOwnWords: (one: boolean) => string
    readFromPage: (one: boolean) => string
    notesFrom: (notes: number, libraries: number) => string
  }
  /** What stands beside a subject: how many notes, from how many libraries. */
  notesFromLibraries: (notes: number, libraries: number) => string
  firstReading: (time: string) => string

  /** A record's kind in a word, by its collection. */
  kindOf: (collection: string) => string
  /** A link's relation in words; one not known is the record's own word, as it wrote it. */
  relation: (rel: string | undefined) => string | undefined
  certifiedProfile: string
  /** A funding entry's line: what it is, and where and when it was read. */
  funding: (kind: 'funder' | 'pool' | 'call', closes: string | undefined, host: string | undefined, day: string | undefined) => string
  howRead: Record<'site' | 'files' | 'account' | 'test', readonly [string, string]>
  howIndex: string
  repository: { address: string; licence: string; none: string; release: string }
  unreviewed: string; unclear: string; reviewedSaid: string
  caveatMark: string; caveatWritten: string; caveatUnwritten: string
  unwrittenOn: (n: number, of: number) => string | undefined
  noAccount: string; publishingNoWords: string; accountNothing: string
  notesN: (n: number) => string; inCollection: (n: number) => string; memberOf: string; memberOfOwnWord: string; theIndex: string
  /** A dataset's card: where its link leads (line e, phase B). */
  toMetadata: string
  /** A Datasets board that read as many of the account's records as a page reads, and was told there are more. */
  newestOfRead: (read: number) => string
  /** A post on a Writing board whose publication, or loose site, does not tie back to it (0.4.7): said beside it, once. */
  notVerified: string
  /** A Writing board that read as many of an account's posts as a page reads, and was told there are more (0.4.7). */
  postsNewestOfRead: (read: number) => string
  /** A short post on a News board of which something is not drawn (a video, a picture with no alt or not kept, an embed of
   *  another kind): said on its card, once (0.4.8). */
  seeThePost: string
  /** A gallery on a Photos board of which something is not drawn (more photos than the board draws, a photo left out or
   *  not kept): said on its card, once (0.4.9). */
  seeTheGallery: string
  /** A Photos board that read as many of an account's gallery items as a page reads, and was told there are more (0.4.9). */
  galleryItemsOfRead: (read: number) => string
  /** A book's status on a Books board, as one word (0.4.9): read, being read, or to read. An abandoned book is never drawn. */
  bookStatus: Record<'finished' | 'reading' | 'wantToRead', string>
  /** A Books board that read as many of the account's books as a page reads, and was told there are more (0.4.9). */
  booksNewestOfRead: (read: number) => string
  /** A board whose minute ended in the middle of listing an account (0.4.9, N6): it draws what was read before, and says
   *  the time ran out, never that the account holds more. */
  timeRanOutMidList: string
  /** Said to whoever builds a preview of an account with no organisation's profile: why the page is a preview only. */
  previewNoProfile: string
  /** Said once by the build, and once on the page, of a page whose own account is named by its ordinary profile (0.4.3, Q21). */
  namedOrdinary: string
  /** Why a public page of an account with neither an organisation's profile nor a display name is not built, and what to do. */
  noAccountName: string
  /** Why an ordinary profile's display name is not used: it holds a name on the list, or states an amount. It never says the name. */
  ordinaryNameHeld: string
  /** Why a publish dry run of a page named from an ordinary profile is refused without --names (0.4.3, p7D's lead 2). */
  ordinaryNeedsNames: string
  /** Said by a publish dry run, and in the Hub's manifest: whether the page is listed in discovery, and why (0.4.3, Q21 x Explore). */
  listing: (ordinary: boolean, shown: boolean) => string
  /** Said by a publish dry run of a file whose publish is an address alone (0.3.0). */
  addressOnly: (url: string) => string
  /** Said by a publish of such a file, which it refuses: there is nowhere for it to send the page. */
  addressOnlyNotPublished: (url: string) => string
  /** Said by a build and a publish dry run of a page whose address has a path: where its well-known file goes instead. */
  wellKnownElsewhere: (at: string, record: string | undefined) => string
  /** Said by `portals record` (0.4.6): what it would do, or did, with the portal's record on the account. `uri`: the kept
   *  address, where the file has one; `file`, where the first write keeps it. */
  recordPlan: (plan: 'create' | 'update' | 'again' | 'unchanged', uri: string | undefined) => string
  recordDone: (plan: 'create' | 'update' | 'again', uri: string, file: string) => string
  /** Said after a write of the record of a page at its domain's root: where the proof file must answer, and who writes it. */
  recordProof: (at: string, uri: string) => string
  /** Said by `portals record --apply` with no app password in the environment: nothing was contacted. */
  notSignedIn: (variable: string) => string
  recordElsewhere: (uri: string, other: string, ours: string) => string
  recordMovedFrom: (other: string, ours: string) => string
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const number = (n: number) => n.toLocaleString('en-GB')
const day = (d: string) => { const [y, m, n] = d.split('-').map(Number); return `${n} ${MONTHS[(m ?? 1) - 1]!.slice(0, 3)} ${y}` }
const counted = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const some = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`
const aKind = (k: string) => `${/^[aeiou]/.test(k) ? 'an' : 'a'} ${k}`
const KIND_WORDS: Record<string, string> = {
  'xyz.regencoordination.kb.claimEvidence': 'claim', 'xyz.regencoordination.kb.conceptLineage': 'lineage', 'xyz.regencoordination.kb.encyclopediaEntry': 'entry',
  [`${NETWORK}.need`]: 'need', [`${NETWORK}.offer`]: 'offer', 'app.certified.actor.organization': 'Certified profile',
}
const UNREVIEWED_MARK: string = markOf(undefined, false, false)!

const en: Words = {
  lang: 'en',
  number,
  day,
  dayNoYear: d => day(d).replace(/ \d{4}$/, ''),
  month: k => k ? `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}` : 'No date',
  readTime: iso => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? 'date unknown' : `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC` },
  when: (dated, d) => [dated, d].filter(Boolean).join(' '),
  dated: { reviewed: 'reviewed', 'first read': 'first read', posted: 'posted', read: 'read' },

  headings: {
    picture: 'What it looks like', offer: 'What it gives your group', standing: 'Standing', with: 'Its other pages',
    build: 'If you build', fund: 'If you fund', cards: 'Projects', list: 'More', links: 'Links', latest: 'Published lately',
    facts: 'At a glance', work: 'What it works on', networks: 'Networks', needs: 'What it needs', calls: 'Calls and ways in',
    calendar: 'Coming up', joining: 'Joining', map: 'Map', members: 'Members', knows: 'What they know', asks: 'Asked and offered',
    record: 'The record', collections: 'Collections', globe: 'Where they are', runs: 'What it runs on', writing: 'Writing', news: 'News', photos: 'Photos', books: 'Reading',
    libraries: 'Libraries in this collection', notes: 'Notes', cites: 'Cited', add: 'Put notes in this collection', pools: 'Funders and pools',
  },
  skipPortal: 'Skip to the portal', skipTable: 'Skip to the table',
  foot: { howH: 'How this page is made', howP: 'A portal is what a group or a network chooses to make visible. This one is a file: boards, each read from a source, in a variant, in a theme.', readH: 'Read from', leftH: 'Left out' },
  own: {
    skip: 'Skip to the page', library: 'Library', card: 'Card', link: 'Link', showEverything: 'Show everything',
    count: (cards, links) => [cards > 0 || links === 0 ? some(cards, 'card') : '', links > 0 ? some(links, 'link') : ''].filter(Boolean).join(' and '),
    firstOf: (n, all) => `The first ${number(n)} of ${number(all)}`,
    reviewed: (d, own) => own ? `${own.replace(/\.$/, '')}, ${d}.` : `Reviewed ${d}.`,
    aiReviewed: (d, own) => own ? `${own.replace(/\.$/, '')}, ${d}.` : `Drafted with AI. Reviewed ${d}.`,
    parts: {
      sources: 'Sources', known_tensions: 'What goes wrong', toolkit_usage: 'How the word is used here', adjacent_meanings: 'Near meanings', important_distinctions: 'What it is not',
      evidence: 'Evidence', not_for: 'Not for', context: 'Context', scale: 'Scale', failure_modes: 'What goes wrong',
    },
  },
  leaveOff: { text: 'Is your group here and would rather not be? Ask to be left off this page.', link: 'Ask to be left off this page.' },
  back: t => `← ${t}`,
  notesCount: n => counted(n, 'note'), linesCount: n => counted(n, 'line'),
  wholeTable: t => `${t}, the whole table`,
  boardHeads: ['What', 'Whose', 'Subject', 'Kind', 'When', 'It says'],
  postedAnUpdate: 'posted an update',
  variants: { rows: 'Rows', cards: 'Cards', map: 'Map', globe: 'Globe', flat: 'Flat map', stream: 'Stream', ledger: 'Ledger', tiles: 'Tiles', grid: 'Grid', table: 'Table' },
  graph: 'Graph', variant: 'Variant', drawAs: 'Draw as',
  inShelf: shelf => [' in ', shelf],
  readOn: d => `read ${d}`,
  datedOn: d => `dated ${d}`,
  openNote: 'Open the note', openNoteLabel: t => `Open the note: ${t}`,
  more: n => `${n} more`,
  viaLibrary: 'via its library', viaCertified: 'via Certified',
  noteBy: (who, via, kind, when) => [who, ' ', via, kind && ` added ${aKind(kind)}`, when],
  updateBy: (who, via, when) => [who, ' ', via, ' posted an update', when],
  readItWhere: 'Read it where the group published it',
  readFrom: { certified: 'read from Certified', index: 'read from the network index' },
  postingLately: 'Posting lately', postingP: 'Groups post updates on their work to their own accounts. This page reads them, newest first.',
  howLineH: 'How a line reads', howLineP: 'Who, via the account or library it came through, what they did, and when. Where a record was read is not who confirmed it.',
  aboutIt: 'About it', aboutNote: t => `About this note: ${t}`,
  card: { library: 'Library', subject: 'Subject', kind: 'Kind', how: 'How', review: 'Review', caveat: 'Caveat' },
  madeFrom: host => ['made from ', host],
  close: 'Close',
  rowScrolls: 'Notes, in a row that scrolls', viaTestAccount: 'via a test account',
  readFromLine: (words, at) => ['Read from ', words, at],
  kindsOfSupport: [['Li', 'Land and living things'], ['Ma', 'Tools and equipment'], ['In', 'Knowledge'], ['Ex', 'Skills and know-how'], ['So', 'Relationships'], ['Fi', 'Money'], ['Cu', 'Culture and story'], ['Sp', 'Care and spirit']],
  kindsLabel: 'The eight kinds of support',
  waiting: 'Waiting',
  preview: { mark: 'A preview', note: 'Not published: this page is looked at before it is, and may show what a public page leaves out.' },
  show: 'Show', filters: { all: 'All', updates: 'Updates', notes: 'Notes' },
  find: { subject: 'Subject', allSubjects: 'All subjects', kind: 'Kind', allKinds: 'All kinds', label: h => `${h}, a table`, heads: ['Note', 'Kind', 'Subject', 'Library', 'When', 'It says'] },
  allInTable: n => `All ${number(n)}, in one table`,
  standing: 'Standing', steps: { idea: 'idea', built: 'built', 'in-first-use': 'in first use', open: 'open' }, today: 'Today', next: 'Next',
  alongside: 'Works with the same accounts · not read by this page yet',
  beginFrom: 'Begin from this',
  turnTo: 'Turn to',
  mapOf: n => `A map of ${n} place${n === 1 ? '' : 's'}`,
  pointed: (p, n) => `${p} of ${n} have a point on the map, to about 10 km.`,
  noPoint: n => `${n} with no point on the map`,
  groupsLinks: (g, l) => `${g} group${g === 1 ? '' : 's'}, ${l} link${l === 1 ? '' : 's'}`,
  noLinks: 'No links published between these groups yet.',
  linksBoth: (b, n) => `${b} of ${n} links published by both sides (solid); the rest by one side (faint).`,
  tiesScroll: 'The drawing, which scrolls sideways where it is wider than the page',
  tieWords: (o, i, b) => [o ? `names ${o}` : '', i ? `named by ${i}` : '', b ? `${b} both sides` : ''].filter(Boolean),
  tiesCaption: (t, g, b) => `${counted(t, 'tie')} between ${counted(g, 'group')}; ${b || 'none'} said by both sides${b ? '' : ' yet'}.`,
  tieKey: { publishes: 'publishes on its own account (larger: more ties)', named: 'named by a group, publishes nothing yet', notes: 'publishes notes to the index', both: 'named from both sides', one: 'named from one side, toward the one named' },
  noTies: 'no ties yet',
  tieRow: (a, b, both) => `${a} ${both ? 'and' : 'names'} ${b}`, bothSay: 'both sides say it', oneSays: 'one side says it',
  portalNav: 'The portal', members: 'Members', menu: 'Menu',
  says: { notes: 'publishes notes', some: 'publishes', none: 'publishes nothing yet' },
  edge: { both: 'both published', one: 'one side published' },
  fromATest: ', from a test account',

  from: {
    certified: 'Certified', certifiedAndLibraries: 'Certified and libraries', own: 'this group’s own library', library: 'a library’s own files',
    index: 'the network index', shelves: 'libraries, each read in its own place', pages: 'their public pages', file: 'this portal’s file',
    folder: 'the group’s own folder', calendar: 'a public calendar', account: 'its own account', repository: 'a public repository',
    funding: 'parties’ public pages', portals: 'other portals', project: 'the project record', writing: 'the accounts that wrote them', news: 'the accounts that posted them', photos: 'the accounts that made the galleries', books: 'its own account, on Bookhive',
  },
  through: (w, at) => `${w}, through the network’s reading${at ? `, ${at}` : ''}`,
  theReading: at => `the network’s reading${at ? `, ${at}` : ''}`,
  leftOut: { asked: 'Groups that asked to be left off', tests: 'Accounts Certified marks as tests', updates: 'What a group wrote in an update', closer: 'Where a group is, closer than about 10 km', notPublic: 'Notes not marked for public use' },
  counts: {
    certifiedLabel: 'Certified accounts', librariesLabel: 'Libraries', indexLabel: 'The network index',
    accountsRead: n => n === 1 ? 'account read' : 'accounts read', notes: n => n === 1 ? 'note' : 'notes', collections: n => n === 1 ? 'collection' : 'collections',
    certifiedText: (u, p) => `${some(u, 'update')} on their work. ${p} ${p === 1 ? 'names' : 'name'} a country.`,
    librariesText: l => `From ${some(l, 'library', 'libraries')}, each note in its own place.`,
    indexText: 'Their profiles, links and notes.',
    readWhen: t => `read ${t}`,
    onPage: 'on this page', read: 'read',
    inOwnWords: one => `in ${one ? 'its' : 'their'} own words`,
    readFromPage: one => `Read from ${one ? 'its' : 'each one’s'} public page.`,
    notesFrom: (n, l) => `${some(n, 'note')} from ${some(l, 'library', 'libraries')}, each in its own place.`,
  },
  notesFromLibraries: (n, l) => `${some(n, 'note')} from ${some(l, 'library', 'libraries')}`,
  firstReading: t => `This is the first reading of the network (${t}): nothing has an order of publishing yet. Until the next reading, these are the notes by the date each gives itself.`,

  kindOf: c => KIND_WORDS[c] ?? (c.split('.').pop() ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase(),
  relation: rel => rel === 'memberOf' ? 'member of' : rel === 'hasMember' ? 'has member' : rel === 'peerOf' ? 'peer of' : rel,
  certifiedProfile: 'its Certified profile',
  funding: (kind, closes, host, d) => `${kind === 'call' ? (closes ? `open call, closes ${closes}` : 'open call') : kind} · ${['read', host ? `from ${host}` : undefined, d].filter(Boolean).join(' · ')}`,
  howRead: { site: ['read on its public site', 'via its public site'], files: ['read from its own files', 'via its own files'], account: ['read from its own account', 'via its own account'], test: ['read from a test account', 'via a test account'] },
  howIndex: 'read from the network index',
  repository: { address: 'Repository', licence: 'Licence', none: 'no licence file', release: 'Latest release' },
  unreviewed: UNREVIEWED_MARK, unclear: UNCLEAR, reviewedSaid: 'its record says reviewed',
  caveatMark: CAVEAT_MARK, caveatWritten: CAVEAT_WRITTEN, caveatUnwritten: CAVEAT_UNWRITTEN,
  unwrittenOn: (n, of) => unwrittenOn(n, of),
  noAccount: 'no account yet', publishingNoWords: 'publishing · nothing in its own words yet', accountNothing: 'account · nothing published yet',
  notesN: n => counted(n, 'note'), inCollection: n => `${counted(n, 'note')} in this collection`, memberOf: 'member of', memberOfOwnWord: 'says it is a member (the network does not say so)', theIndex: 'the index',
  toMetadata: 'The link leads to this dataset\'s metadata.',
  newestOfRead: read => `The newest of the first ${number(read)} datasets read from the account: it holds more than were read.`,
  notVerified: 'not verified',
  postsNewestOfRead: read => `The newest of the first ${number(read)} posts read from an account: it holds more than were read.`,
  seeThePost: 'Not all of this post is drawn here: see the post.',
  seeTheGallery: 'Not all of this gallery is drawn here: see the gallery.',
  galleryItemsOfRead: read => `The photos found among the first ${number(read)} gallery items read from an account: it holds more than were read.`,
  bookStatus: { finished: 'Read', reading: 'Reading', wantToRead: 'To read' },
  booksNewestOfRead: read => `The newest of the first ${number(read)} books read from its account: it holds more than were read.`,
  timeRanOutMidList: 'The board\'s time to read ran out in the middle of a list: it draws what was read before then.',
  previewNoProfile: 'no profile on the account yet: this preview takes the group\'s name from the portal file, and a public page cannot be built until the account has one',
  namedOrdinary: 'This page is named from its account\'s ordinary profile, by the display name the account\'s holder set: it is not an organisation\'s own record.',
  noAccountName: 'it has no organisation\'s profile, and its ordinary profile has no display name: set a display name on the account, or publish an organisation\'s profile record (org-os publishes one); --preview builds the page without it',
  listing: (ordinary, shown) => `${shown ? 'listed' : 'not listed'} in discovery (showInDiscover: ${shown}): ${ordinary ? `the page is named from its account's ordinary profile, which is listed only where the file says listed: true, and it ${shown ? 'does' : 'does not'}` : shown ? 'the file does not say listed: false' : 'the file says listed: false'}`,
  ordinaryNeedsNames: 'publish --dry-run of a page named from its account\'s ordinary profile needs --names <file>, as its public build does: the display name is checked against it',
  ordinaryNameHeld: 'the display name on its ordinary profile is not used: it holds a name on the names list, or states an amount. Change the display name, or publish an organisation\'s profile record (org-os publishes one); --preview builds the page without it',
  addressOnly: url => `this portal gives an address only: the page is the group's to host at ${url}, and nothing is sent anywhere`,
  addressOnlyNotPublished: url => `this portal gives an address only, so a publish has nowhere to send it: the page is the group's to host at ${url}, and nothing is sent anywhere`,
  recordPlan: (plan, uri) => plan === 'create' ? 'it would create the record: a new one on the account, its address then kept in the portal\'s file as publication:'
    : plan === 'update' ? `it would update the record at ${uri}: what it holds differs from this`
    : plan === 'again' ? 'the account holds no record at the kept address: --apply writes it again; take publication: out of the file if the group deleted it'
    : `unchanged: the record at ${uri} already holds this, and nothing would be written`,
  recordDone: (plan, uri, file) => plan === 'create' ? `created the record at ${uri}; its address is kept in ${file} as publication:`
    : plan === 'update' ? `updated the record at ${uri}` : `wrote the record again at ${uri}`,
  recordProof: (at, uri) => `readers tie the page to its record at ${at}, which must answer ${uri} as plain text: the next public build writes that file into its folder, since the page is its domain's root`,
  notSignedIn: variable => `not signed in: ${variable} holds no app password. Make an app password for the account on its server, give it in ${variable} to this command, and run it again; nothing was contacted`,
  recordElsewhere: (uri, other, ours) => `the record at ${uri} is for ${other}: an update would move it to ${ours}. If the portal moved there, run it with --moved; if that record is another publication of the group's, such as its blog, take publication: out of the file: one publication per site, and a portal's record is its own`,
  recordMovedFrom: (other, ours) => `the record's address was moved from ${other} to ${ours}`,
  wellKnownElsewhere: (at, record) => `this page is not at its domain's root, so the file that ties it to its record is not in this folder: it must be served at ${at}, outside this folder, by whoever holds the domain's root, as plain text holding ${record ?? 'the record\'s at:// address, once a publish has written it'}`,
}

/** The languages the engine has words for. A portal file's `lang` must be one of them. */
export const WORDS = { en } as const satisfies Record<string, Words>
export const LANGS = Object.keys(WORDS) as (keyof typeof WORDS)[]
/** The words of a language the engine has; none named is English. */
export const wordsOf = (lang?: string): Words => {
  if (lang === undefined) return WORDS.en
  if (!Object.hasOwn(WORDS, lang)) throw new Error(`the engine has no words in ${JSON.stringify(lang)}: it has ${LANGS.join(', ')}`)
  return WORDS[lang as keyof typeof WORDS]
}

/** A mark the show rule gives of a note's review, in the language's words. */
export const markIn = (W: Words, mark: ReturnType<typeof markOf>): string | undefined => mark === undefined ? undefined : mark === UNCLEAR ? W.unclear : W.unreviewed

/** What a date is of, in the language's words; a code it has no word for is drawn as the reading wrote it. */
export const datedIn = (W: Words, dated: string): string => (W.dated as Record<string, string>)[dated] ?? dated
