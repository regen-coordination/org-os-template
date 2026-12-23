import { describe, expect, it, vi } from 'vitest'
import { parseWallConfig } from '@org-os/portals/shape'
import { VARIANTS_OF } from '@org-os/portals/model'
import { buildWall, type WallDeps } from '@org-os/portals/wall'
import { accountReader } from '@org-os/portals/reader'
import { admit } from '@org-os/portals/membrane'
import { WORDS } from '../../src/words.ts'
import { leftOutSaid, readWriting } from '../../src/sources/writing.ts'

/** Portals 0.4.7, the Writing board (docs/temp/2026-12-23-writing-board/DESIGN.md, as p7D ruled it, 23 Dec 2026): posts
 *  people wrote in their own tools, standard.site's `site.standard.document`, read from the accounts that hold them. A named
 *  publication is read on its own account only; a named account, every document on it. A post is drawn at the address its
 *  publication (or its loose site) and its path make, newest first; one with no address, a self-label, a date to come or
 *  none, a name on the list or an amount is left out and counted, never named. A publication is verified by its
 *  well-known file; a loose post by a publication of its account at that site, else by its own page's link tag; a post
 *  that passes neither is drawn marked. The writer is named by a handle verified both ways, and by nothing else.
 *  Every account, handle, host, title and name here is invented; nothing is contacted but the stand-in server below. */
const plc = (s: string, pad: string) => `did:plc:${s.padEnd(24, pad)}`
const GROUP = plc('tidepoolgroup', 'a'), PRESS = plc('riverpress', 'b'), FERN = plc('fernwriter', 'c'), OTHER = plc('stoneguild', 'd')
const PDS = 'https://pds.writing.example'
const DOC = 'site.standard.document', PUB = 'site.standard.publication'
const PRESS_PUB = `at://${PRESS}/${PUB}/3mpressaaaaa2`, ARCHIVE_PUB = `at://${PRESS}/${PUB}/3marchiveaa22`
const FERN_PUB = `at://${FERN}/${PUB}/3mfernaaaaaa2`, GONE_PUB = `at://${OTHER}/${PUB}/3mgoneaaaaaa2`
const docUri = (did: string, rkey: string) => `at://${did}/${DOC}/${rkey}`

type Rec = { rkey: string; value: Record<string, unknown> }
interface Account { handle?: string; /** What the handle's own file answers, where not this account's DID. */ handleSays?: string; records: Record<string, Rec[]> }
const post = (rkey: string, site: string, title: string, publishedAt: string, o: Record<string, unknown> = {}): Rec => ({ rkey, value: { $type: DOC, site, title, publishedAt, ...o } })

/** The stand-in network: DID documents, handles' files, one PDS for every account, and the pages of a few hosts. `asked`:
 *  every address read, in order. */
function standIn(accounts: Record<string, Account>, pages: Record<string, string> = {}, pageLimit = 100) {
  const asked: string[] = []
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
  const text = (v: string, type = 'text/plain') => new Response(v, { status: 200, headers: { 'content-type': type } })
  const f = async (input: string | URL | Request): Promise<Response> => {
    const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    asked.push(u.href)
    if (u.hostname === 'plc.directory') {
      const did = decodeURIComponent(u.pathname.slice(1)), a = accounts[did]
      if (!a) return json({ message: 'DID not registered' }, 404)
      return json({ id: did, alsoKnownAs: a.handle ? [`at://${a.handle}`] : [], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }] })
    }
    if (u.pathname === '/.well-known/atproto-did') {
      const hit = Object.entries(accounts).find(([, a]) => a.handle === u.hostname)
      return hit ? text(hit[1].handleSays ?? hit[0]) : new Response('not here', { status: 404 })
    }
    if (u.origin === PDS) {
      const repo = u.searchParams.get('repo') ?? '', c = u.searchParams.get('collection') ?? '', a = accounts[repo]
      const held = a?.records[c] ?? []
      if (u.pathname === '/xrpc/com.atproto.repo.listRecords') {
        const from = Number(u.searchParams.get('cursor') ?? 0), n = Math.min(Number(u.searchParams.get('limit') ?? 50), pageLimit)
        return json({ records: held.slice(from, from + n).map(r => ({ uri: `at://${repo}/${c}/${r.rkey}`, cid: 'bafyreistandin', value: r.value })), ...(from + n < held.length ? { cursor: String(from + n) } : {}) })
      }
      if (u.pathname === '/xrpc/com.atproto.repo.describeRepo') {
        if (!a) return json({ error: 'RepoNotFound' }, 400)
        return json({ did: repo, handle: a.handle ?? 'handle.invalid', collections: Object.entries(a.records).filter(([, rs]) => rs.length > 0).map(([k]) => k) })
      }
      if (u.pathname === '/xrpc/com.atproto.repo.getRecord') {
        const r = held.find(x => x.rkey === u.searchParams.get('rkey'))
        return r ? json({ uri: `at://${repo}/${c}/${r.rkey}`, cid: 'bafyreistandin', value: r.value }) : json({ error: 'RecordNotFound', message: 'Could not locate record' }, 400)
      }
      return json({ error: 'MethodNotImplemented' }, 501)
    }
    if (u.href in pages) return text(pages[u.href]!, u.pathname.startsWith('/.well-known/') ? 'text/plain' : 'text/html')
    return new Response('not here', { status: 404 })
  }
  return { f, asked, pagesRead: (host: string) => asked.filter(a => new URL(a).hostname === host && !a.includes('/.well-known/')) }
}

/** A writing board's file: one board, on a public page of the group's. */
const file = (writing: string, top = '') => parseWallConfig(`portal: 2\nstarter: group\nabout: "${GROUP}"\ntheme: linen\n${top}copy: { title: Tidepool, headline: What the tidepool reads. }\nboards:\n  - kind: writing\n    source: { writing: ${writing} }\n`, 'x')
const NAMES = /Listed Person|listed-writer\.example/
const deps = (s: ReturnType<typeof standIn>, more: Partial<WallDeps> = {}) => {
  const said: string[] = []
  return { said, deps: { fetch: s.f as typeof fetch, reader: accountReader({ fetchImpl: s.f as never, lookup: async () => ['93.184.216.34'] }), names: () => (t: string | undefined) => !NAMES.test(t ?? ''), say: (x: string) => said.push(x), ...more } as WallDeps }
}

/** The press: its publication, at https://press.example, verified; its posts, every way one is left out among them. */
const PRESS_POSTS: Rec[] = [
  post('3mspringaaaa2', PRESS_PUB, 'Spring flood notes', '2026-11-20T10:00:00Z', {
    path: '/spring-flood', description: 'What the river did.', tags: ['river', 'flood', 'spring', 'a fourth tag'],
    coverImage: { $type: 'blob', ref: { $link: 'bafkreicover' }, mimeType: 'image/png', size: 10 }, textContent: 'The whole post, never copied.',
    content: { $type: 'pub.example.content', text: 'The whole post again.' }, contributors: [{ did: OTHER, role: 'editor', displayName: 'Someone Who Helped' }], updatedAt: '2026-11-21T10:00:00Z',
  }),
  post('3mwinteraaaa2', PRESS_PUB, 'Winter count', '2026-12-01T10:00:00Z', { path: '/winter' }),
  post('3marchpostaa2', ARCHIVE_PUB, 'An archive post', '2026-12-02T10:00:00Z', { path: '/old' }),
  post('3mnopathaaaa2', PRESS_PUB, 'No path given', '2026-12-03T10:00:00Z'),
  post('3mlabelledaa2', PRESS_PUB, 'A labelled post', '2026-12-03T10:00:00Z', { path: '/labelled', labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'graphic-media' }] } }),
  post('3mfutureaaaa2', PRESS_PUB, 'A post to come', '2099-01-01T00:00:00Z', { path: '/to-come' }),
  post('3mundatedaaa2', PRESS_PUB, 'An undated post', 'yesterday', { path: '/undated' }),
  post('3mnamedaaaaa2', PRESS_PUB, 'A walk with Listed Person', '2026-11-25T10:00:00Z', { path: '/walk' }),
  post('3mnameddescr2', PRESS_PUB, 'A quiet walk', '2026-11-24T10:00:00Z', { path: '/quiet', description: 'Written with Listed Person.' }),
  post('3mnamedtagaa2', PRESS_PUB, 'Tagged', '2026-11-23T10:00:00Z', { path: '/tagged', tags: ['Listed Person'] }),
  post('3msumtitleaa2', PRESS_PUB, 'A 50,000 EUR grant', '2026-11-22T10:00:00Z', { path: '/grant' }),
  post('3msumdescraa2', PRESS_PUB, 'The year in short', '2026-11-21T10:00:00Z', { path: '/year', description: 'We raised 20,000 EUR this year.' }),
]
const PRESS_ACCOUNT = (o: { name?: string; handle?: string } = {}): Account => ({ handle: o.handle ?? 'riverpress.example', records: {
  [PUB]: [{ rkey: '3mpressaaaaa2', value: { $type: PUB, url: 'https://press.example', name: o.name ?? 'River Press' } }, { rkey: '3marchiveaa22', value: { $type: PUB, url: 'https://press.example/archive', name: 'River Archive' } }],
  [DOC]: PRESS_POSTS,
} })
const PRESS_PAGES = { 'https://press.example/.well-known/site.standard.publication': PRESS_PUB }

describe('the file: a writing board names publications and accounts, and nothing else', () => {
  it('reads its publications, its accounts and its limit, twelve where it gives none', () => {
    const w = file(`{ publications: ["${PRESS_PUB}"], accounts: ["${FERN}", "fern.example"] }`)
    expect(w.boards[0]).toEqual({ kind: 'writing', source: { writing: { publications: [PRESS_PUB], accounts: [FERN, 'fern.example'], limit: 12 } } })
    expect(file(`{ accounts: ["${FERN}"], limit: 50 }`).boards[0]!.source).toEqual({ writing: { accounts: [FERN], limit: 50 } })
    expect(file(`{ publications: ["${PRESS_PUB}"], limit: 1 }`).boards[0]!.source).toEqual({ writing: { publications: [PRESS_PUB], limit: 1 } })
  })
  it('draws as rows or as cards, and is headed Writing where its file gives no heading', () => {
    expect(VARIANTS_OF.writing).toEqual(['rows', 'cards'])
    expect(WORDS.en.headings.writing).toBe('Writing')
  })
  it.each([
    ['nothing to read', '{ limit: 3 }', /names nothing to read/],
    ['an empty list', '{ publications: [], accounts: [] }', /names nothing to read/],
    ['more than twenty names', `{ accounts: [${Array.from({ length: 21 }, (_, i) => `"w${i}.example"`).join(', ')}] }`, /from 1 to 20/],
    ['a publication that is not one\'s address', '{ publications: ["https://press.example"] }', /site\.standard\.publication/],
    ['an account that is neither a DID nor a handle', '{ accounts: ["not a handle!"] }', /DID or a handle/],
    ['a limit of nought', `{ accounts: ["${FERN}"], limit: 0 }`, /from 1 to 50/],
    ['a limit past fifty', `{ accounts: ["${FERN}"], limit: 51 }`, /from 1 to 50/],
    ['an unknown key', `{ accounts: ["${FERN}"], feeds: true }`, /unknown key "feeds"/],
    ['a name twice', `{ accounts: ["${FERN}", "${FERN}"] }`, /twice/],
  ])('refuses %s', (_what, writing, why) => { expect(() => file(writing)).toThrow(why) })
  it('a writing board is never a members\' board, and no other board reads writing', () => {
    expect(() => parseWallConfig(`portal: 2\nstarter: group\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - kind: writing\n    layer: member\n    source: { writing: { accounts: ["${FERN}"] } }\n`, 'x')).toThrow(/not a kind a members' board may be/)
    expect(() => parseWallConfig(`portal: 2\nstarter: group\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - kind: links\n    source: { writing: { accounts: ["${FERN}"] } }\n`, 'x')).toThrow(/links reads .*not writing/)
    expect(() => parseWallConfig(`portal: 2\nstarter: group\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - kind: writing\n    source: { list: [{ title: A }] }\n`, 'x')).toThrow(/writing reads writing, not list/)
  })
})

describe('a named publication: the posts on its own account that name it, newest first', () => {
  it('draws title, description, day, a few tags, the link, the publication\'s name and the writer\'s verified handle; nothing else', async () => {
    const s = standIn({ [PRESS]: PRESS_ACCOUNT() }, PRESS_PAGES), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"] }`), d)).boards
    expect(b!.kind).toBe('writing'); expect(b!.heading).toBe('Writing'); expect(b!.variant).toBe('rows')
    expect(b!.items).toEqual([
      { title: 'Winter count', href: 'https://press.example/winter', date: '2026-12-01', dated: 'posted', meta: 'River Press · @riverpress.example' },
      { title: 'Spring flood notes', text: 'What the river did.', href: 'https://press.example/spring-flood', date: '2026-11-20', dated: 'posted', meta: 'River Press · @riverpress.example · river · flood · spring' },
    ])
    const all = JSON.stringify(b)
    for (const never of ['The whole post', 'Someone Who Helped', 'bafkreicover', 'a fourth tag', 'An archive post']) expect(all, never).not.toContain(never)
  })

  it('every post left out is counted by why, never named', async () => {
    const s = standIn({ [PRESS]: PRESS_ACCOUNT() }, PRESS_PAGES), { deps: d, said } = deps(s)
    await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"] }`), d)
    expect(said).toEqual(expect.arrayContaining([
      'board 1: 1 post is left out: it carries a self-label',
      'board 1: 2 posts are left out: their date is in the future or not a date',
      'board 1: 1 post is left out: no address to read it at',
      'board 1: 3 posts are left out: the name check refused their words',
      'board 1: 2 posts are left out: their title or description states an amount of money',
    ]))
    for (const never of ['Listed Person', 'A walk', 'Tagged', '50,000', '20,000', 'No path given', 'A labelled post', 'A post to come']) expect(said.join('\n'), never).not.toContain(never)
  })

  it('a publication its site does not tie back to it is drawn marked, never as verified', async () => {
    const s = standIn({ [PRESS]: PRESS_ACCOUNT() }, { 'https://press.example/.well-known/site.standard.publication': ARCHIVE_PUB }), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"], limit: 1 }`), d)).boards
    expect(WORDS.en.notVerified).toBe('not verified')
    expect(b!.items.map(i => i.meta)).toEqual(['River Press · not verified · @riverpress.example'])
  })

  it('its well-known place is read once a build, below its root where its address has a path', async () => {
    const s = standIn({ [PRESS]: PRESS_ACCOUNT() }, { ...PRESS_PAGES, 'https://press.example/.well-known/site.standard.publication/archive': ARCHIVE_PUB }), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}", "${ARCHIVE_PUB}"] }`), d)).boards
    expect(b!.items.map(i => [i.title, i.meta])).toEqual([['An archive post', 'River Archive · @riverpress.example'], ['Winter count', 'River Press · @riverpress.example'], ['Spring flood notes', 'River Press · @riverpress.example · river · flood · spring']])
    expect(s.asked.filter(a => a.includes('/.well-known/site.standard.publication')).sort()).toEqual(['https://press.example/.well-known/site.standard.publication', 'https://press.example/.well-known/site.standard.publication/archive'])
  })

  it('a publication whose name, or whose writer\'s handle, the name check refuses: none of its posts is drawn', async () => {
    for (const account of [PRESS_ACCOUNT({ name: 'Listed Person\'s Press' }), PRESS_ACCOUNT({ handle: 'listed-writer.example' })]) {
      const s = standIn({ [PRESS]: account }, PRESS_PAGES), { deps: d, said } = deps(s)
      const model = await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"] }`), d)
      expect(model.boards).toEqual([])
      expect(said.join('\n')).not.toMatch(/Listed|listed-writer/)
    }
  })
})

/** Fern writes on its own account: in its publication, at its site with no record named, and at another site. */
const FERN_ACCOUNT = (o: Partial<Account> = {}): Account => ({ handle: 'fern.example', records: {
  [PUB]: [{ rkey: '3mfernaaaaaa2', value: { $type: PUB, url: 'https://fern.example/notes', name: 'Fern\'s notes' } }],
  [DOC]: [
    post('3mmossaaaaaa2', FERN_PUB, 'Moss in December', '2026-12-05T08:00:00Z', { path: '/moss' }),
    post('3mlichenaaaa2', 'https://fern.example/notes', 'Lichen, slowly', '2026-12-04T08:00:00Z', { path: '/lichen' }),
    post('3mbedsaaaaaa2', 'https://garden.example', 'Raised beds', '2026-12-03T08:00:00Z', { path: '/beds' }),
    post('3mpathsaaaaa2', 'https://garden.example', 'Garden paths', '2026-12-02T08:00:00Z', { path: 'paths' }),
    post('3minsecureaa2', 'http://insecure.example', 'Over plain http', '2026-12-01T08:00:00Z', { path: '/x' }),
    post('3morphanaaaa2', GONE_PUB, 'In a publication nobody holds', '2026-11-30T08:00:00Z', { path: '/y' }),
  ],
}, ...o })
const FERN_PAGES = {
  'https://fern.example/.well-known/site.standard.publication/notes': FERN_PUB,
  'https://garden.example/beds': `<!doctype html><html><head><title>Raised beds</title><link href="${docUri(FERN, '3mbedsaaaaaa2')}" rel="alternate site.standard.document"></head><body>Beds.</body></html>`,
  'https://garden.example/paths': '<!doctype html><html><head><title>Garden paths</title><link rel="site.standard.document" href="at://did:plc:someoneelseentirelyaaaaa/site.standard.document/3mpathsaaaaa2"></head><body>Paths.</body></html>',
}

describe('a named account: every post on it, each read with its own publication', () => {
  it('a post in its publication, a loose post at that publication\'s site, a loose post its page ties back, and one it does not', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES), { deps: d, said } = deps(s)
    const [b] = (await buildWall('/nowhere', file('{ accounts: ["fern.example"] }'), d)).boards
    expect(b!.items).toEqual([
      { title: 'Moss in December', href: 'https://fern.example/notes/moss', date: '2026-12-05', dated: 'posted', meta: 'Fern\'s notes · @fern.example' },
      { title: 'Lichen, slowly', href: 'https://fern.example/notes/lichen', date: '2026-12-04', dated: 'posted', meta: 'Fern\'s notes · @fern.example' },
      { title: 'Raised beds', href: 'https://garden.example/beds', date: '2026-12-03', dated: 'posted', meta: 'garden.example · @fern.example' },
      { title: 'Garden paths', href: 'https://garden.example/paths', date: '2026-12-02', dated: 'posted', meta: 'garden.example · not verified · @fern.example' },
    ])
    expect(said).toContain('board 1: 2 posts are left out: no address to read them at')
    // a loose post at its publication's site is verified by the publication, never by reading its page
    expect(s.pagesRead('fern.example')).toEqual([])
    expect(s.pagesRead('garden.example')).toEqual(['https://garden.example/beds', 'https://garden.example/paths'])
  })

  it('a post naming another account\'s publication is not verified by that publication: only by its own page', async () => {
    // the lead's review of the build: a publication's well-known file vouches for the publication, never for a post another
    // account wrote naming it; such a post is checked as a loose one is, by its own page's link tag
    const guest = docUri(FERN, '3mguestaaaaa2')
    const fern: Account = { handle: 'fern.example', records: { [DOC]: [
      post('3mforgedaaaa2', PRESS_PUB, 'Not by the press', '2026-12-06T10:00:00Z', { path: '/forged' }),
      post('3mguestaaaaa2', PRESS_PUB, 'A guest post', '2026-12-05T10:00:00Z', { path: '/guest' }),
    ] } }
    const pages = { ...PRESS_PAGES, 'https://press.example/guest': `<html><head><link rel="site.standard.document" href="${guest}"></head></html>` }
    const s = standIn({ [FERN]: fern, [PRESS]: PRESS_ACCOUNT() }, pages), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ accounts: ["${FERN}"] }`), d)).boards
    expect(b!.items.map(i => [i.title, i.meta])).toEqual([
      ['Not by the press', 'River Press · not verified · @fern.example'],
      ['A guest post', 'River Press · @fern.example'],
    ])
    expect(s.pagesRead('press.example')).toEqual(['https://press.example/forged', 'https://press.example/guest'])
  })

  it('reads at most as many posts\' own pages as the board draws', async () => {
    const loose = Array.from({ length: 6 }, (_, i) => post(`3mlooseaaaa${'234567'[i]}2`, 'https://garden.example', `Loose ${i}`, `2026-11-0${i + 1}T08:00:00Z`, { path: `/loose-${i}` }))
    const s = standIn({ [FERN]: { handle: 'fern.example', records: { [DOC]: loose } } }), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ accounts: ["${FERN}"], limit: 2 }`), d)).boards
    expect(b!.items.map(i => i.title)).toEqual(['Loose 5', 'Loose 4'])
    expect(b!.items.every(i => i.meta === 'garden.example · not verified · @fern.example')).toBe(true)
    expect(s.pagesRead('garden.example').length).toBeLessThanOrEqual(2)
  })

  it('an account with more posts than a page reads: the newest of those read, and the board says so', async () => {
    const many = Array.from({ length: 1001 }, (_, i) => post(`3mmany${String(i).padStart(6, '0')}a`, 'https://garden.example', `Post ${i}`, '2026-10-01T08:00:00Z', { path: `/p-${i}` }))
    const s = standIn({ [FERN]: { handle: 'fern.example', records: { [DOC]: many } } }), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ accounts: ["${FERN}"], limit: 2 }`), d)).boards
    expect(b!.items.length).toBe(2)
    expect(b!.partial).toBe(WORDS.en.postsNewestOfRead(1000))
  })

  it('a handle that is not verified both ways names nobody: the post is drawn without a writer', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT({ handleSays: OTHER }) }, FERN_PAGES), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ accounts: ["${FERN}"], limit: 1 }`), d)).boards
    expect(b!.items).toEqual([{ title: 'Moss in December', href: 'https://fern.example/notes/moss', date: '2026-12-05', dated: 'posted', meta: 'Fern\'s notes' }])
  })

  it('a post named by its publication and by its account is drawn once', async () => {
    const s = standIn({ [PRESS]: PRESS_ACCOUNT() }, { ...PRESS_PAGES, 'https://press.example/.well-known/site.standard.publication/archive': ARCHIVE_PUB }), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"], accounts: ["${PRESS}", "riverpress.example"] }`), d)).boards
    const titles = b!.items.map(i => i.title)
    expect(titles).toEqual(['An archive post', 'Winter count', 'Spring flood notes'])
  })

  it('an account that cannot be read is left out, said by its place, and the rest is drawn', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES), { deps: d, said } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ accounts: ["${OTHER}", "${FERN}"], limit: 1 }`), d)).boards
    expect(b!.items.map(i => i.title)).toEqual(['Moss in December'])
    expect(said.some(x => x.startsWith('board 1: the account named 1st is not read:'))).toBe(true)
  })
})

describe('who may build it', () => {
  it('a build given no names list is refused before anything is read', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES), { deps: d } = deps(s, { names: undefined })
    await expect(buildWall('/nowhere', file(`{ accounts: ["${FERN}"] }`), d)).rejects.toThrow(/no names list/)
    expect(s.asked).toEqual([])
  })
  it('a members\' portal reads it as a public board', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES), { deps: d } = deps(s, { audience: 'members' })
    const [b] = (await buildWall('/nowhere', file(`{ accounts: ["${FERN}"], limit: 1 }`, 'audience: members\n'), d)).boards
    expect(b!.items.map(i => i.title)).toEqual(['Moss in December'])
  })
})

/** p7C's read of the board, ruled by p7D ("THE WRITING BOARD, p7C'S READ RULED", 23 Dec 2026). S1: a post's own page vouches
 *  for it only as read from its canonical address (no query, no fragment), and only by a link tag in its head, outside
 *  scripts, styles and comments. S2: the show rule now lists the two types, and no other reader draws them. S3: a title and
 *  a publication's name are cut as other boards cut. */
const LOOSE = (path: string, title = 'A loose post') => ({ handle: 'fern.example', records: { [DOC]: [post('3mlooseaaaaa2', 'https://garden.example', title, '2026-12-05T08:00:00Z', { path })] } }) as Account
const LOOSE_URI = docUri(FERN, '3mlooseaaaaa2')
const TAG = `<link rel="site.standard.document" href="${LOOSE_URI}">`
const looseBoard = async (account: Account, pages: Record<string, string>) => {
  const s = standIn({ [FERN]: account }, pages), { deps: d } = deps(s)
  const [b] = (await buildWall('/nowhere', file(`{ accounts: ["${FERN}"] }`), d)).boards
  return { s, items: b!.items }
}

describe('S1: a post\'s own page vouches for it only from its canonical address, by a tag in its head', () => {
  it('a path with a query is not read for the tag: a page that echoes its query cannot vouch', async () => {
    const path = `/search?q=${encodeURIComponent(TAG)}`
    const { s, items } = await looseBoard(LOOSE(path), { [`https://garden.example${path}`]: `<html><head><title>Search</title></head><body>${TAG}</body></html>` })
    expect(items.map(i => i.meta)).toEqual(['garden.example · not verified · @fern.example'])
    expect(s.pagesRead('garden.example')).toEqual([])
  })
  it('a path with a fragment is not read for the tag', async () => {
    const { s, items } = await looseBoard(LOOSE('/post#part'), { 'https://garden.example/post#part': `<html><head>${TAG}</head></html>` })
    expect(items.map(i => i.meta)).toEqual(['garden.example · not verified · @fern.example'])
    expect(s.pagesRead('garden.example')).toEqual([])
  })
  it.each([
    ['in the body', `<html><head><title>T</title></head><body>${TAG}</body></html>`],
    ['in a script in the head', `<html><head><script>window.state = '${TAG}'</script></head><body></body></html>`],
    ['in a comment in the head', `<html><head><!-- ${TAG} --></head><body></body></html>`],
    ['in a style in the head', `<html><head><style>/* ${TAG} */</style></head><body></body></html>`],
    ['after the head, with no head closed', `<html><body>${TAG}</body></html>`],
  ])('a tag %s does not vouch', async (_where, page) => {
    const { items } = await looseBoard(LOOSE('/post'), { 'https://garden.example/post': page })
    expect(items.map(i => i.meta)).toEqual(['garden.example · not verified · @fern.example'])
  })
  it('a tag in the head, beside a script, still vouches', async () => {
    const { items } = await looseBoard(LOOSE('/post'), { 'https://garden.example/post': `<html><head><script>var a = 1</script>${TAG}</head><body>${TAG}</body></html>` })
    expect(items.map(i => i.meta)).toEqual(['garden.example · @fern.example'])
  })
})

describe('S2: the two types are drawn by a Writing board only', () => {
  const doc = { $type: DOC, site: 'https://garden.example', path: '/p', title: 'A post', publishedAt: '2026-12-01T00:00:00Z', public_use: 'reviewed-for-explanation' }
  const pub = { $type: PUB, url: 'https://garden.example', name: 'Garden', public_use: 'reviewed-for-explanation' }
  it('an account board may not name either as its collection', () => {
    for (const c of [DOC, PUB]) expect(() => parseWallConfig(`portal: 2\nstarter: group\nabout: "${GROUP}"\ntheme: linen\ncopy: { title: T, headline: H. }\nboards:\n  - kind: notes\n    source: { account: { did: "${GROUP}", collection: ${c}, limit: 5 } }\n`, 'x'), c).toThrow(/writing board/)
  })
  it.each(['on the account', 'published to the index'] as const)('a document or a publication read %s draws nothing', (why) => {
    for (const [collection, record] of [[DOC, doc], [PUB, pub]] as const) {
      expect(admit(why, { member: { name: 'Garden', did: GROUP }, collection, uri: `at://${GROUP}/${collection}/3mxaaaaaaaaa2`, record }), collection).toBeNull()
    }
  })
})

describe('S3: a post\'s title and its publication\'s name are cut as other boards cut', () => {
  it('a title past 120 characters and a name past 60 end in an ellipsis at those lengths', async () => {
    const title = 'T'.repeat(300), name = 'N'.repeat(5000)
    const press: Account = { ...PRESS_ACCOUNT({ name }), records: { ...PRESS_ACCOUNT({ name }).records, [DOC]: [post('3mlongaaaaaa2', PRESS_PUB, title, '2026-12-01T10:00:00Z', { path: '/long' })] } }
    const s = standIn({ [PRESS]: press }, PRESS_PAGES), { deps: d } = deps(s)
    const [b] = (await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"] }`), d)).boards
    const [i] = b!.items
    expect([...i!.title!].length).toBe(120); expect(i!.title!.endsWith('…')).toBe(true)
    const from = i!.meta!.split(' · ')[0]!
    expect([...from].length).toBe(60); expect(from.endsWith('…')).toBe(true)
  })
})

/** p7D's three notes on p7C's read ("p7C's THREE NOTES RULED", 23 Dec 2026). n1: the board asks the show rule for each
 *  collection it reads. n2: a publication the file names is read whatever its showInDiscover says, but a post is never
 *  drawn from a publication on another account that says false. n3: one deadline over a whole board's reads, the rest
 *  left out and counted. */
const direct = (s: ReturnType<typeof standIn>, more: Record<string, unknown> = {}) => ({ reader: accountReader({ fetchImpl: s.f as never, lookup: async () => ['93.184.216.34'] }), guard: { fetch: s.f as typeof fetch, lookup: async () => ['93.184.216.34'] }, cache: new Map(), now: Date.parse('2026-12-23T00:00:00Z'), ...more })
const listedOf = (s: ReturnType<typeof standIn>, c: string) => s.asked.filter(a => a.includes('listRecords') && a.includes(`collection=${encodeURIComponent(c)}`))

describe('n1: the board asks the show rule for each collection it reads', () => {
  it('a show rule that does not list documents: nothing is read of them, nothing drawn', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES)
    const got = await readWriting({ accounts: [FERN], limit: 12 }, direct(s, { mayDraw: (c: string) => c !== DOC }) as never, () => null)
    expect(got.posts).toEqual([])
    expect(listedOf(s, DOC)).toEqual([])
  })
  it('a show rule that does not list publications: none is read, a post that names one has no address', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES)
    const got = await readWriting({ accounts: [FERN], limit: 12 }, direct(s, { mayDraw: (c: string) => c !== PUB }) as never, () => null)
    expect(s.asked.some(a => a.includes(encodeURIComponent(PUB)) || a.includes(`collection=${PUB}`))).toBe(false)
    expect(got.posts.map(p => p.title)).not.toContain('Moss in December')
  })
})

describe('n2: showInDiscover false', () => {
  const quiet = (o: { name?: string } = {}): Account => { const a = PRESS_ACCOUNT(o); return { ...a, records: { ...a.records, [PUB]: a.records[PUB]!.map(r => ({ ...r, value: { ...r.value, preferences: { showInDiscover: false } } })) } } }
  it('a publication the file names is read whatever the flag says', async () => {
    const s = standIn({ [PRESS]: quiet() }, PRESS_PAGES)
    const got = await readWriting({ publications: [PRESS_PUB], limit: 12 }, direct(s) as never, () => null)
    expect(got.posts.map(p => p.title)).toContain('Winter count')
  })
  it('a post on one account naming another account\'s publication that says false is never drawn, and is counted', async () => {
    const fern: Account = { handle: 'fern.example', records: { [DOC]: [post('3mquietaaaaa2', PRESS_PUB, 'Under a quiet name', '2026-12-06T10:00:00Z', { path: '/quiet' })] } }
    const s = standIn({ [FERN]: fern, [PRESS]: quiet() }, { ...PRESS_PAGES, 'https://press.example/quiet': `<html><head><link rel="site.standard.document" href="${docUri(FERN, '3mquietaaaaa2')}"></head></html>` })
    const got = await readWriting({ accounts: [FERN], limit: 12 }, direct(s) as never, () => null)
    expect(got.posts).toEqual([])
    expect(got.left.unlisted).toBe(1)
    expect(leftOutSaid(got.left).join('\n')).toMatch(/asks not to be listed/)
  })
  it('a post in its own account\'s publication that says false is drawn: the account named it', async () => {
    const a = FERN_ACCOUNT(), fern: Account = { ...a, records: { ...a.records, [PUB]: a.records[PUB]!.map(r => ({ ...r, value: { ...r.value, preferences: { showInDiscover: false } } })) } }
    const s = standIn({ [FERN]: fern }, FERN_PAGES)
    const got = await readWriting({ accounts: [FERN], limit: 12 }, direct(s) as never, () => null)
    expect(got.posts.map(p => p.title)).toContain('Moss in December')
  })
})

describe('n3: one deadline over a whole board\'s reads', () => {
  it('past it, nothing more is read: what is left is counted, and an account not reached is said by its place', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT(), [PRESS]: PRESS_ACCOUNT() }, { ...FERN_PAGES, ...PRESS_PAGES })
    let t = 0
    const ticking: typeof s = { ...s, f: (async (i: string | URL | Request) => { t += 400; return s.f(i) }) as typeof s.f }
    const said: string[] = []
    const got = await readWriting({ accounts: [FERN, PRESS], limit: 12 }, direct(ticking, { budgetMs: 1400, clock: () => t, say: (x: string) => said.push(x) }) as never, () => null)
    expect(said.join('\n')).toMatch(/the account named 2nd is not read: the board's time to read ran out/)
    expect(got.left.late).toBeGreaterThan(0)
    expect(leftOutSaid(got.left).join('\n')).toMatch(/the board's time to read ran out/)
    expect(t).toBeLessThanOrEqual(1400 + 400)
  })
})

/** p7C's last pass on 0.4.7, ruled by p7D ("0.4.7 AT a315c8c5, p7C's LAST PASS RULED", 23 Dec 2026). F1: the names check and
 *  the amount rule read the whole title, description and publication name as read; the cut comes after they pass. F2: a
 *  link tag counts only as a real element of the head, never as text inside another tag's attribute. F3: the board's minute
 *  is a hard stop: each read's own deadline is what is left of the board's. */
describe('F1: the names check reads the whole text, and the cut comes after it', () => {
  const lying = (cutAt: number) => `${'A'.repeat(cutAt - 6)} Listed Person ends here`
  const pressWith = (o: { title?: string; description?: string; name?: string }) => {
    const a = PRESS_ACCOUNT(o.name ? { name: o.name } : {})
    return { ...a, records: { ...a.records, [DOC]: [post('3mcutaaaaaaa2', PRESS_PUB, o.title ?? 'A plain title', '2026-12-01T10:00:00Z', { path: '/cut', ...(o.description ? { description: o.description } : {}) })] } } as Account
  }
  it.each([
    ['a title, the name across 120', { title: lying(120) }],
    ['a description, the name across 280', { description: lying(280) }],
    ['a publication\'s name, the name across 60', { name: lying(60) }],
  ])('%s: the post is left out, counted, and no part of the name is drawn', async (_what, o) => {
    const s = standIn({ [PRESS]: pressWith(o) }, PRESS_PAGES), { deps: d, said } = deps(s)
    const { boards } = await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/name check/)
    expect(JSON.stringify(boards)).not.toMatch(/Listed|Liste…|Lis…/)
  })
})

describe('F2: a link tag counts only as a real element of the head', () => {
  it.each([
    ['inside a meta tag\'s content', `<html><head><meta name="description" content="${TAG.replace(/"/g, '')}"></head><body></body></html>`],
    ['inside a meta tag\'s content, quoted the other way', `<html><head><meta name='bio' content='${TAG}'></head><body></body></html>`],
    ['with its rel inside an earlier attribute', `<html><head><meta title="rel=site.standard.document"><link href="${LOOSE_URI}"></head><body></body></html>`],
    ['in a bogus comment', `<html><head><! ${TAG} ></head><body></body></html>`],
  ])('a tag %s does not vouch', async (_where, page) => {
    const { items } = await looseBoard(LOOSE('/post'), { 'https://garden.example/post': page })
    expect(items.map(i => i.meta)).toEqual(['garden.example · not verified · @fern.example'])
  })
  it('a real tag after a meta whose content holds a ">" still vouches', async () => {
    const { items } = await looseBoard(LOOSE('/post'), { 'https://garden.example/post': `<html><head><meta content="a > b">${TAG}</head><body></body></html>` })
    expect(items.map(i => i.meta)).toEqual(['garden.example · @fern.example'])
  })
})

describe('F3: the board\'s minute is a hard stop', () => {
  it('a server that never answers: the board ends within a second of its time, and says why', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT(), [PRESS]: PRESS_ACCOUNT() }, { ...FERN_PAGES, ...PRESS_PAGES })
    const slow = ((input: string | URL | Request, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const u = String(input instanceof Request ? input.url : input)
      if (!u.includes('listRecords')) { s.f(input).then(resolve, reject); return }
      const t = setTimeout(() => s.f(input).then(resolve, reject), 20_000)
      init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')) })
    })) as typeof s.f
    const said: string[] = [], began = Date.now()
    const got = await readWriting({ accounts: [FERN, PRESS], limit: 12 }, direct({ ...s, f: slow }, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, () => null)
    expect(Date.now() - began).toBeLessThan(1300)
    expect(got.posts).toEqual([])
    expect(said.join('\n')).toMatch(/time to read ran out/)
  }, 10_000)
})

/** p7D, 'NEWS (engine 0.4.8, 69307f87)' (9), for the Writing board's description (0.4.8): read by the amount rule over a
 *  longer text, in overlapping windows; at 0.4.7 a description longer than 300 units was left out as an amount. */
describe('a long description is read by the amount rule over a longer text', () => {
  const withDescription = (description: string) => { const a = PRESS_ACCOUNT(); return { ...a, records: { ...a.records, [DOC]: [post('3mlongdesc2a2', PRESS_PUB, 'Winter notes', '2026-12-01T10:00:00Z', { path: '/winter', description })] } } as Account }
  const board = async (description: string) => {
    const s = standIn({ [PRESS]: withDescription(description) }, PRESS_PAGES), { deps: d, said } = deps(s)
    return { items: (await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"] }`), d)).boards.flatMap(b => b.items), said }
  }
  it('a description of 200 emoji (400 units) and no amount is drawn', async () => {
    const { items } = await board('🌊'.repeat(200))
    expect(items.map(i => i.title)).toEqual(['Winter notes'])
  })
  it('an amount written past the first 300 units of a description leaves the post out as one', async () => {
    const { items, said } = await board(`${'the tide came in slowly over the flats '.repeat(14)} it raised EUR 20,000 for the boats.`)
    expect(items).toEqual([]); expect(said.join('\n')).toMatch(/amount/)
  })
})

/** p7D, "NEWS, p7C's READ RULED" M1, for the Writing board (0.4.8): an account whose profile carries the self-label asking
 *  not to be shown to logged-out viewers has none of its posts drawn, said by place; a profile that cannot be read is
 *  treated the same way. An account with no profile record (the server answers that there is none) is drawn. */
describe('M1: an account that asks not to be shown to logged-out viewers', () => {
  const PROFILE = 'app.bsky.actor.profile'
  const hiding = { rkey: 'self', value: { $type: PROFILE, displayName: 'Fern', labels: { $type: 'com.atproto.label.defs#selfLabels', values: [{ val: '!no-unauthenticated' }] } } }
  const withProfile = (a: Account, rec?: typeof hiding): Account => ({ ...a, records: { ...a.records, ...(rec ? { [PROFILE]: [rec] } : {}) } })
  it('a named account with the label: none of its posts is drawn, and the build says so by place', async () => {
    const s = standIn({ [FERN]: withProfile(FERN_ACCOUNT(), hiding) }, FERN_PAGES), { deps: d, said } = deps(s)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${FERN}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/the account named 1st is not read: its profile asks not to be shown to people who are not signed in/)
  })
  // the should of "0.4.8 AT bee25cbb, p7C's ONE READ RULED": only a profile that is not there is "no profile"
  it('a profile read answering 400 with another error, on an account that holds a profile: nothing drawn, said', async () => {
    const s = standIn({ [FERN]: withProfile(FERN_ACCOUNT(), hiding) }, FERN_PAGES)
    const odd = { ...s, f: (async (i: string | URL | Request) => { const u = String(i instanceof Request ? i.url : i); return u.includes('getRecord') && u.includes(encodeURIComponent(PROFILE)) ? new Response(JSON.stringify({ error: 'InvalidRequest' }), { status: 400, headers: { 'content-type': 'application/json' } }) : s.f(i as never) }) as typeof s.f }
    const { deps: d, said } = deps(odd)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${FERN}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/its profile could not be read/)
  })
  it('a named publication whose account carries the label: none of its posts is drawn', async () => {
    const s = standIn({ [PRESS]: withProfile(PRESS_ACCOUNT(), hiding) }, PRESS_PAGES), { deps: d, said } = deps(s)
    const { boards } = await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/the publication named 1st is not read: its account's profile asks not to be shown/)
  })
  it('a profile that cannot be read: nothing of the account is drawn, said', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES)
    const broken = { ...s, f: (async (i: string | URL | Request) => (String(i instanceof Request ? i.url : i).includes(encodeURIComponent(PROFILE)) || String(i).includes(PROFILE) ? new Response('down', { status: 502 }) : s.f(i))) as typeof s.f }
    const { deps: d, said } = deps(broken)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${FERN}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/the account named 1st is not read: its profile could not be read/)
  })
  // p7D, "0.4.9 AT 40073da6, THE LEFTOVERS RULED" (i): the shared profile guard fails closed
  it.each([
    ['whose value is not an object', (did: string) => ({ uri: `at://${did}/${PROFILE}/self`, cid: 'bafyreistandin', value: 'Fern' })],
    ['whose uri is another account\'s profile', (_did: string) => ({ uri: `at://did:plc:someoneelseaaaaaaaaaaaaaa/${PROFILE}/self`, cid: 'bafyreistandin', value: { $type: PROFILE } })],
  ])('a profile answer %s: nothing of the account is drawn, said', async (_what, answer) => {
    const s = standIn({ [FERN]: withProfile(FERN_ACCOUNT(), { ...hiding, value: { ...hiding.value, labels: { ...hiding.value.labels, values: [] } } }) }, FERN_PAGES)
    const odd = { ...s, f: (async (i: string | URL | Request) => { const u = String(i instanceof Request ? i.url : i); return u.includes('getRecord') && u.includes(encodeURIComponent(PROFILE)) ? new Response(JSON.stringify(answer(FERN)), { status: 200, headers: { 'content-type': 'application/json' } }) : s.f(i) }) as typeof s.f }
    const { deps: d, said } = deps(odd)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${FERN}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
    expect(said.join('\n')).toMatch(/the account named 1st is not read: its profile could not be read/)
  })
  it('an account with no profile record is drawn as before', async () => {
    const s = standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES), { deps: d } = deps(s)
    const { boards } = await buildWall('/nowhere', file(`{ accounts: ["${FERN}"] }`), d)
    expect(boards.flatMap(b => b.items).length).toBeGreaterThan(0)
  })
})

/** p7D, "NEWS, p7C's READ RULED" M2, on the Writing board: the checks read the drawn text and the raw text too. Drawing takes
 *  out a turning mark, which joins what was around it; the raw text, read too, still shows the name. */
describe('M2: the checks read the raw text too', () => {
  it('a listed name split by a turning mark in a title: the post is left out', async () => {
    const a = PRESS_ACCOUNT()
    const press: Account = { ...a, records: { ...a.records, [DOC]: [post('3mrawaaaaaaa2', PRESS_PUB, 'Notes by Listed\u202ePerson', '2026-12-01T10:00:00Z', { path: '/raw' })] } }
    // the names list's matcher crosses any gap that is not a letter or a digit (show rule's nameFinder); this one does the same
    const finder = () => (t: string | undefined) => !NAMES.test((t ?? '').replace(/[^\p{L}\p{N}]+/gu, ' '))
    const s = standIn({ [PRESS]: press }, PRESS_PAGES), { deps: d } = deps(s, { names: finder })
    const { boards } = await buildWall('/nowhere', file(`{ publications: ["${PRESS_PUB}"] }`), d)
    expect(boards.flatMap(b => b.items)).toEqual([])
  })
})

/** p7D, "PHOTOS' SIX AND BOOKS' TWENTY-ONE" (23 Dec 2026): 'late' on the profile check is nothing of that account drawn,
 *  said as late, in the one wording of the shared module (guards/profile.ts), and counted where the board counts what its
 *  minute left. Until 0.4.9 the Writing board said a late profile as one that "could not be read". */
describe('a profile check the board\'s minute ran out on: nothing of the account drawn, said as late', () => {
  const PROFILE = 'app.bsky.actor.profile'
  // the profile read never answers, until the board's minute stops it
  const stalled = (s: ReturnType<typeof standIn>): ReturnType<typeof standIn> => ({ ...s, f: ((input: string | URL | Request, init?: RequestInit) => {
    const u = String(input instanceof Request ? input.url : input)
    if (!(u.includes('getRecord') && u.includes(encodeURIComponent(PROFILE)))) return s.f(input)
    return new Promise<Response>((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))) })
  }) as typeof s.f })
  it('a named account: said as the board\'s time to read ran out, not as a profile that could not be read; no post counted', async () => {
    const s = stalled(standIn({ [FERN]: FERN_ACCOUNT() }, FERN_PAGES)), said: string[] = []
    const got = await readWriting({ accounts: [FERN], limit: 12 }, direct(s, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, () => null)
    expect(got.posts).toEqual([])
    expect(said).toEqual(['the account named 1st is not read: the board\'s time to read ran out'])
    // an account is not a post: none was read, so none is counted as left out (said once, by the account's place)
    expect(got.left.late).toBe(0)
    expect(leftOutSaid(got.left)).toEqual([])
  }, 10_000)
  it('a named publication: the same', async () => {
    const s = stalled(standIn({ [PRESS]: PRESS_ACCOUNT() }, PRESS_PAGES)), said: string[] = []
    const got = await readWriting({ publications: [PRESS_PUB], limit: 12 }, direct(s, { budgetMs: 300, say: (x: string) => said.push(x) }) as never, () => null)
    expect(got.posts).toEqual([])
    expect(said).toEqual(['the publication named 1st is not read: the board\'s time to read ran out'])
    expect(got.left.late).toBe(0)
    expect(leftOutSaid(got.left)).toEqual([])
  }, 10_000)
})

/** p7D, "0.4.9 AT e7abdc25, p7C's ONE READ RULED" (N6): when the board's minute ends in the middle of a listing, the board's
 *  line says the time ran out, never that the account holds more than was read. The board's clock is the build's own
 *  (Date.now): the stand-in moves it to `at` ms into the minute as it answers a listing's first page; a later page never
 *  answers until its read is stopped. 59,700: the second page is asked, and stalls; 60,001: it is never asked. */
const minuteEndsMidListing = <S extends { f: (input: string | URL | Request, init?: RequestInit) => Promise<Response> }>(base: S, at: number) => {
  let offset = 0
  const real = Date.now.bind(Date), clock = vi.spyOn(Date, 'now').mockImplementation(() => real() + offset)
  const s: S = { ...base, f: ((i: string | URL | Request, init?: RequestInit) => {
    const u = new URL(typeof i === 'string' ? i : i instanceof URL ? i.href : i.url)
    if (u.pathname === '/xrpc/com.atproto.repo.listRecords') {
      if (u.searchParams.has('cursor')) return new Promise<Response>((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))) })
      offset = at
    }
    return base.f(i, init)
  }) as S['f'] }
  return { s, restore: () => clock.mockRestore() }
}
describe('N6: a minute that ends in the middle of a listing (Writing)', () => {
  const five = () => Array.from({ length: 5 }, (_, i) => post(`3mfive${String(i).padStart(6, '0')}a`, 'https://garden.example', `Post ${i}`, '2026-10-01T08:00:00Z', { path: `/p-${i}` }))
  // a Writing board draws nothing its minute did not reach, so the board is not drawn at all: what it says is said once in the
  // build, by its place; the board's own word, as its reader gives it, is never that the account holds more
  it.each([59_700, 60_001])('at %i ms: the reader never says the account holds more, and nothing says so', async at => {
    const { s, restore } = minuteEndsMidListing(standIn({ [FERN]: { handle: 'fern.example', records: { [DOC]: five() } } }, {}, 2), at)
    try {
      const said: string[] = []
      const got = await readWriting({ accounts: [FERN], limit: 4 }, direct(s, { say: (x: string) => said.push(x) }) as never, () => null)
      expect(got.stopped).toBe(false)
      expect(said.join('\n')).not.toMatch(/holds more/)
    } finally { restore() }
  }, 15_000)
  it.each([59_700, 60_001])('at %i ms: no board line says the account holds more', async at => {
    const { s, restore } = minuteEndsMidListing(standIn({ [FERN]: { handle: 'fern.example', records: { [DOC]: five() } } }, {}, 2), at)
    try {
      const { deps: d, said } = deps(s)
      const model = await buildWall('/nowhere', file(`{ accounts: ["${FERN}"], limit: 4 }`), d)
      for (const b of model.boards) expect(b.partial ?? '').not.toMatch(/holds more/)
      expect(said.join('\n')).toMatch(/time to read ran out/)
      expect(said.join('\n')).not.toMatch(/holds more/)
    } finally { restore() }
  }, 15_000)
})
