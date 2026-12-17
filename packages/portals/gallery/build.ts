/** The gallery, built by the engine (boards library, step 3). Every board kind of boards.yaml is drawn from the invented
 *  world (world.ts) in each of its variants and each look asked for, and the six starters as whole pages: each one a
 *  portal file built as the portals command builds one, through the one gate, so a gallery page is a portal. Beside them, gallery.json (what the website's Boards and Starters sections are made from, and what
 *  docs/BOARDS.md is written from) and the gallery's own plain pages to look at them with.
 *
 *  The drawn pages are the engine's bytes: each names what it loads from its own folder, and the pages of a look share
 *  one, drawn/<look>/ (a name drawn twice is the same file, or the build stops). Its bytes do not move with the day it is
 *  built on: the world has its own day, and every build is given it as the build's day (0.4.1). */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, stringify } from 'yaml'
import { BOARD_KINDS, LOOK_THEMES, variantsOf, type BoardKind, type WallModel } from '../src/model.ts'
import { parseWallConfig, SOURCES_OF, STARTERS, type BoardSpec } from '../src/shape.ts'
import { WRITTEN_SOURCES } from '../src/wallCore.ts'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { buildInMemory } from '../src/memory.ts'
import { writeThroughGate } from '../src/gateWrite.ts'
import { gateSet, GateRefusal } from '../src/gate.ts'
import { readSite } from '../src/siteCore.ts'
import { DISK } from '../src/disk.ts'
import { finderOf, pageProblemsOf, titleRuleOf } from '../src/nameRules.ts'
import { fillStarter, starterFileOf } from '../src/starter.ts'
import { buildLine } from '../src/cli.ts'
import { WORDS } from '../src/words.ts'
import { openWorld, type World } from './world.ts'
import type { LeaveOff } from '../src/leaveOff.ts'

const HERE = fileURLToPath(new URL('./', import.meta.url))
const PACKAGE = fileURLToPath(new URL('../', import.meta.url))
const ASSETS = fileURLToPath(new URL('../assets/', import.meta.url))
const utf8 = new TextEncoder()
/** Where each look's files are, beside its pages: every address in the gallery is relative to its root (0.3.2). */
export const ASSETS_AT = 'drawn/{look}/assets/'
/** Where a group asks to be left off, on every page of the gallery that draws groups it read: the foot says so. */
const LEAVE_OFF = 'https://estuary.example/leave-off'

type Never = string | { engine: keyof typeof WORDS.en.leftOut }
interface BoardData { lead: string; reads: { source: string; says: string }[]; never: Never[]; mark: 'ready' | 'thin' | 'stub'; markLine?: string; pairedWith?: string; drawn?: false; entry: BoardSpec & Record<string, unknown> }
interface LibraryData { families: { id: string; name: string; lead: string; kinds: string[] }[]; boards: Record<string, BoardData>; starters: { starter: string; name: string; page: string; lead: string }[] }

export interface GalleryKind {
  kind: string; family: string; heading: string; lead: string
  variants: Record<string, string[]>
  reads: { source: string; says: string; written: boolean }[]
  written: boolean; page: boolean; starters: string[]; pairedWith: string | null
  lines: string; never: string[]; mark: 'ready' | 'thin' | 'stub'; markLine: string | null
  drawn?: { anchor: string; pages: Record<string, Record<string, string>> }
}
export interface GalleryStarter {
  starter: string; name: string; look: string; lead: string; command: string; build: string
  boards: { heading: string; kind: string; drawn: boolean; why?: string }[]
  drawn: Record<string, string>
}
export interface GalleryJson { engine: string; /** The engine's last commit, and whether that version is released: until it is, every page says so. */ engineCommit: string; released: boolean; looks: string[]; assets: string; families: { id: string; name: string; lead: string; kinds: string[] }[]; kinds: GalleryKind[]; starters: GalleryStarter[] }

/** The engine's last commit: the newest that touched what the engine is made of, never the gallery's own (p7D, 17 Dec 2026:
 *  until a version is released, the gallery says the commit beside it, never an older version for newer content). Its
 *  folders are what the engine's file is made from: its own, and the show rule's and the core's sources it packs (0.4.1's
 *  matcher lives in the show rule). Not package.json: the gallery's own two script lines are in it. */
const ENGINE_PATHS = ['src', 'assets', 'starters', 'scripts', 'README.dist.md', '../show-rule/src', '../atproto-core/src']
export function engineCommit(): string {
  const at = execFileSync('git', ['log', '-1', '--format=%H', '--', ...ENGINE_PATHS], { cwd: PACKAGE, encoding: 'utf8' }).trim()
  if (!/^[0-9a-f]{40}$/.test(at)) throw new Error('the gallery cannot tell which commit the engine is at: build it in the repository')
  return at
}

/** What the gallery's pages say of the engine: its version, and until it is released, "unreleased" with its commit. */
export const engineLineOf = (g: Pick<GalleryJson, 'engine' | 'engineCommit' | 'released'>): string =>
  g.released ? g.engine : `${g.engine}, unreleased (commit ${g.engineCommit.slice(0, 8)})`

/** The engine's version: the package's, or, in the repository (where the package says 0.0.0), the one its release build stamps. */
export function engineVersion(): string {
  const own = (JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')) as { version?: string }).version
  if (own && own !== '0.0.0') return own
  const stamped = /^const VERSION = '(\d+\.\d+\.\d+)'/m.exec(readFileSync(join(PACKAGE, 'scripts', 'build-dist.mjs'), 'utf8'))?.[1]
  if (!stamped) throw new Error('the gallery cannot tell which engine it is: no version in package.json or scripts/build-dist.mjs')
  return stamped
}

/** The library's data, held to the model: every kind once, in one family, with an entry of its own kind. */
export function readLibrary(text = readFileSync(join(HERE, 'boards.yaml'), 'utf8')): LibraryData {
  const lib = parse(text) as LibraryData
  const listed = lib.families.flatMap(f => f.kinds)
  const missing = BOARD_KINDS.filter(k => !listed.includes(k)), extra = listed.filter(k => !(BOARD_KINDS as readonly string[]).includes(k))
  const twice = listed.filter((k, i) => listed.indexOf(k) !== i)
  if (missing.length || extra.length || twice.length) throw new Error(`gallery/boards.yaml: families must hold every board kind once (missing: ${missing.join(', ') || 'none'}; not a kind: ${extra.join(', ') || 'none'}; twice: ${twice.join(', ') || 'none'})`)
  for (const k of listed) { const b = lib.boards[k]; if (!b) throw new Error(`gallery/boards.yaml: no board entry for ${k}`); if (b.entry.kind !== k) throw new Error(`gallery/boards.yaml: ${k}'s entry is of kind ${b.entry.kind}`) }
  const named = Object.keys(lib.boards).filter(k => !listed.includes(k))
  if (named.length) throw new Error(`gallery/boards.yaml: boards in no family: ${named.join(', ')}`)
  return lib
}

/** A board's lines in a portal file, as a group copies them: under `boards:`, folded near 60 characters. */
export const linesOf = (entry: object): string => stringify([entry], { lineWidth: 60, minContentWidth: 20 }).trimEnd().split('\n').map(l => `  ${l}`).join('\n')

const files = (dir: string): string[] => readdirSync(dir).flatMap((f: string) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p] })

/** Whether a kind may have a page of its own: asked of the engine's reader of a file, never written here. */
function mayHavePage(kind: string, source: object, about: string): boolean {
  try { parseWallConfig(stringify({ portal: 2, starter: 'group', about, theme: 'linen', copy: { title: 'x', headline: 'x' }, boards: [{ kind, source, page: true }], audience: 'public' }), 'gallery-page-check'); return true } catch { return false }
}

interface Drawn { model: WallModel; warnings: string[]; files: string[] }

/** One portal, built as the command builds one (0.4.0): drawn in memory, passed through the one gate and written by it
 *  into a folder of its own; then its page moved into the look's folder, under `file`. The model the
 *  gallery reads (which board drew, under which heading) is read again by the engine's reader with the same inputs. */
async function drawOne(world: World, out: string, text: string, name: string, look: string, file: string, theme?: string): Promise<Drawn> {
  const dir = `drawn/${look}`, page = `${dir}/${file}.html`
  const wall = parseWallConfig(text, name)
  if (theme) { wall.theme = theme as typeof wall.theme; delete wall.mode }
  const tmp = mkdtempSync(join(tmpdir(), 'portals-gallery-page-'))
  try {
    const check = (html: string, file = 'portal.html') => { if (pageProblemsOf(world.names, html).length > 0) throw new Error(`gallery: ${page} (${file}) would name somebody on the names list`) }
    const reading = { repo: world.repo, disk: DISK, wall, preview: false, leaveUnindexed: true as const, fetch: world.fetch, reader: world.reader,
      names: () => titleRuleOf(world.names), index: world.index, leaveOff: world.leaveOff, funding: world.funding, today: world.day.slice(0, 10) }
    const { files: set, warnings, shipped } = await buildInMemory({ ...reading, check, finder: finderOf(world.names),
      asset: async p => new Uint8Array(readFileSync(join(ASSETS, p))) })
    await writeThroughGate(tmp, set, { check, shipped, sha256: async b => createHash('sha256').update(b).digest('hex') })
    const { model } = await readSite({ ...reading, audience: 'public' })
    const site = join(tmp, 'site'), moved: string[] = []
    // since 0.3.2 a page names every file it loads from its own folder, so the pages of one look share one: each page
    // there under a name of its own, beside what it loads as the engine wrote it, which is the same for every page of the
    // look; only what is a site's own (its index, _headers, robots.txt, .well-known/) stays behind
    for (const f of files(site)) {
      const rel = relative(site, f)
      if (rel === 'index.html' || rel === '_headers' || rel === 'robots.txt' || rel.startsWith('.well-known/')) continue
      if (rel === 'portal.html') { mkdirSync(join(out, dir), { recursive: true }); copyFileSync(f, join(out, page)); moved.push(page); continue }
      if (rel.endsWith('.html')) throw new Error(`gallery: ${page} drew a page of its own, ${rel}, which the gallery has no place for`)
      const to = join(out, dir, rel)
      if (existsSync(to)) { if (!readFileSync(to).equals(readFileSync(f))) throw new Error(`gallery: two pages of ${look} drew ${rel} differently`) }
      else { mkdirSync(dirname(to), { recursive: true }); copyFileSync(f, to) }
    }
    return { model, warnings: warnings.map(w => w.replace(/^portals\/[a-z0-9-]+\.yaml: /, '')), files: moved }
  } finally { rmSync(tmp, { recursive: true, force: true }) }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** What the library says of each kind, in its families' order, with what the engine knows of it: everything gallery.json
 *  and docs/BOARDS.md say of a kind but its drawn pages. */
export function libraryOf(lib: LibraryData, looks: readonly string[]): GalleryKind[] {
  const W = WORDS.en, usedBy = new Map<string, string[]>()
  // which starters use each kind, read from the starters themselves (any account stands in for the group's here)
  for (const s of lib.starters) for (const b of parseWallConfig(starterTextOf(s.starter, s.page, ANY_DID), s.page).boards) usedBy.set(b.kind, [...new Set([...(usedBy.get(b.kind) ?? []), s.starter])])
  return lib.families.flatMap(family => (family.kinds as BoardKind[]).map((kind): GalleryKind => {
    const b = lib.boards[kind]!, source = Object.keys(b.entry.source)[0]!
    return {
      kind, family: family.id, heading: W.headings[kind], lead: b.lead,
      variants: Object.fromEntries(looks.map(l => [l, [...variantsOf(kind, l)]])),
      reads: b.reads.map(r => ({ ...r, written: (WRITTEN_SOURCES as readonly string[]).includes(r.source) })),
      written: (WRITTEN_SOURCES as readonly string[]).includes(source),
      page: mayHavePage(kind, b.entry.source, ANY_DID),
      starters: (usedBy.get(kind) ?? []).sort(), pairedWith: b.pairedWith ?? null,
      lines: linesOf(b.entry), never: b.never.map(n => (typeof n === 'string' ? n : W.leftOut[n.engine])),
      mark: b.mark, markLine: b.markLine ?? null,
    }
  }))
}
/** An account that stands in for the group's where only the shape of a file is asked. */
export const ANY_DID = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'

/** `library`: the library's text, where it is not boards.yaml's (a test's broken one). */
export async function buildGallery(o: { out: string; looks?: string[]; library?: string; /** Said only once the version is out: until then every page says unreleased. */ released?: boolean; /** A test's leave-off list in place of the world's (B4). */ leaveOff?: LeaveOff }): Promise<{ pages: number }> {
  const looks = o.looks ?? [...LOOK_THEMES]
  for (const l of looks) if (!(LOOK_THEMES as readonly string[]).includes(l)) throw new Error(`gallery: ${l} is not one of the six looks (${LOOK_THEMES.join(', ')})`)
  if (existsSync(o.out) && readdirSync(o.out).length > 0) throw new Error(`gallery: the out folder is not empty: ${o.out}`)
  // as the gate writes a build (gateWrite.ts): everything into a fresh folder beside <out>, moved into place in one step
  // at the end; a gallery that stops part way writes nothing, and <out> is as it was
  const parent = dirname(resolve(o.out))
  mkdirSync(parent, { recursive: true })
  const out = mkdtempSync(join(parent, '.gallery-'))
  const lib = readLibrary(o.library), world = openWorld(o.leaveOff ? { leaveOff: o.leaveOff } : {}), W = WORDS.en
  let pages = 0
  try {
    const starterTexts = lib.starters.map(s => ({ ...s, text: starterTextOf(s.starter, s.page, world.group.did) }))
    const kinds = libraryOf(lib, looks)
    for (const k of kinds) {
      const b = lib.boards[k.kind]!, family = lib.families.find(f => f.id === k.family)!, kind = k.kind as BoardKind, heading = k.heading
      if (b.drawn !== false) {
        const drawn: NonNullable<GalleryKind['drawn']> = { anchor: 'board-1', pages: {} }
        for (const look of looks) {
          drawn.pages[look] = {}
          for (const variant of variantsOf(kind, look)) {
            const text = stringify({ portal: 2, starter: 'group', about: world.group.did, theme: look, copy: { title: heading, eyebrow: family.name, headline: b.lead }, boards: [{ ...b.entry, variant }], leave_off: LEAVE_OFF, audience: 'public' })
            const d = await drawOne(world, out, text, `gallery-${kind}`, look, `${kind}.${variant}`)
            const at = d.model.boards.findIndex(x => x.kind === kind)
            if (at < 0) throw new Error(`gallery: the ${kind} board drew nothing in ${look} (${variant}): ${d.warnings.join('; ')}`)
            drawn.anchor = `board-${at + 1}`
            drawn.pages[look]![variant] = d.files[0]!
            pages += d.files.length
          }
        }
        k.drawn = drawn
      }
    }

    const starters: GalleryStarter[] = []
    for (const s of starterTexts) {
      const wall = parseWallConfig(s.text, s.page), drawnAt: Record<string, string> = {}
      let first: Drawn | undefined
      for (const look of looks) {
        const d = await drawOne(world, out, s.text, s.page, look, `starter.${s.starter}`, look)
        first ??= d
        drawnAt[look] = d.files[0]!
        pages += d.files.length
      }
      const boards = wall.boards.map((b, i) => {
        const heading = b.heading ?? W.headings[b.kind], on = first!.model.boards.some(x => x.kind === b.kind && x.heading === heading)
        const why = on ? undefined : first!.warnings.find(w => new RegExp(`\\bboard ${i + 1}\\b`).test(w)) /* 0.4.1, K1: a line names a board by its place, never its heading */ ?? (b.kind === 'cites' ? lib.boards.cites!.markLine : undefined)
        return { heading, kind: b.kind, drawn: on, ...(why ? { why } : {}) }
      })
      const account = s.starter === 'group-account' ? world.group.did : undefined
      const starter = s.starter === 'group-account' ? 'group' : s.starter
      const repo = ['project', 'group', 'library'].includes(s.starter) ? '.' : undefined
      starters.push({ starter: s.starter, name: s.name, look: wall.theme, lead: s.lead,
        command: ['portals new', s.page, `--starter ${starter}`, ...(account ? [`--account ${account}`] : []), ...(repo ? [`--repo ${repo}`] : [])].join(' '),
        build: buildLine(s.page, starter, { ...(account ? { account } : {}), ...(repo ? { repo } : {}) }).line,
        boards, drawn: drawnAt })
    }

    const json: GalleryJson = { engine: engineVersion(), engineCommit: engineCommit(), released: o.released === true, looks, assets: ASSETS_AT, families: lib.families.map(f => ({ id: f.id, name: f.name, lead: f.lead, kinds: f.kinds })), kinds, starters }
    // the gallery's own pages and gallery.json go through the one gate too, in memory, before any is written (p7D, 17 Dec
    // 2026: one gate means everything a build writes; invented content is no exception to the path)
    const own = new Map<string, Uint8Array>([['gallery.json', utf8.encode(`${JSON.stringify(json, null, 2)}\n`)], ...framePages(json).map(([file, html]) => [file, utf8.encode(html)] as [string, Uint8Array])])
    try {
      await gateSet(own, { check: (text, file) => { if (pageProblemsOf(world.names, text).length > 0) throw new Error(`gallery: ${file} would name somebody on the names list`) },
        sha256: async b => createHash('sha256').update(b).digest('hex') })
    } catch (e) { throw e instanceof GateRefusal ? new Error(e.message) : e }
    for (const [file, bytes] of own) { mkdirSync(dirname(join(out, file)), { recursive: true }); writeFileSync(join(out, file), bytes); if (file.endsWith('.html')) pages++ }
    if (existsSync(o.out)) rmdirSync(o.out)
    renameSync(out, o.out)
  } finally { world.close(); rmSync(out, { recursive: true, force: true }) }
  return { pages }
}

/** A starter's file as `portals new` writes it for the world: the group starter's account filled in as its keeper would. */
export function starterTextOf(starter: string, page: string, did: string): string {
  const account = starter === 'group-account' ? did : undefined
  const file = starterFileOf(starter === 'group-account' ? 'group' : starter, account)
  const text = fillStarter(readFileSync(join(PACKAGE, 'starters', file), 'utf8'), page, account)
  // a starter's leave_off line is filled as a group fills it, with the world's page for it (0.4.1: a page that draws groups
  // needs one to be built for the public; the starters that draw groups carry the line)
  const filled = text.replace(/^# leave_off: "https:\/\/…".*$/m, `leave_off: "${LEAVE_OFF}"`)
  return starter === 'group' ? filled.replaceAll('did:plc:yourgroupsdid', did) : filled
}

/** The gallery's own plain pages: an index by family and starter, and a page for each kind and starter that frames its
 *  drawings. No script: a look or a drawing is a link into the frame. */
function framePages(g: GalleryJson): [string, string][] {
  const page = (title: string, body: string, up = '') => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="icon" href="data:,"><title>${esc(title)}</title><style>${CSS}</style></head>\n<body><header><a href="${up}index.html">The boards library</a> · drawn by the portals engine ${esc(engineLineOf(g))}</header>\n<main>${body}</main></body></html>\n`
  const out: [string, string][] = []
  const index = [`<h1>The boards library</h1><p>Every board the portals engine ${esc(engineLineOf(g))} draws, drawn by the engine itself from an invented world: no group, person, funder or amount on these pages is real.</p>`,
    ...g.families.map(f => `<section><h2>${esc(f.name)}</h2><p>${esc(f.lead)}</p><ul>${f.kinds.map(k => { const d = g.kinds.find(x => x.kind === k)!; return `<li><a href="boards/${k}.html">${esc(d.heading)}</a> <code>${k}</code>${d.mark === 'ready' ? '' : ` <em>${d.mark === 'thin' ? 'thin' : d.drawn ? 'not built by the command yet' : 'draws nothing yet'}</em>`}</li>` }).join('')}</ul></section>`),
    `<section><h2>Starters</h2><ul>${g.starters.map(s => `<li><a href="starters/${s.starter}.html">${esc(s.name)}</a> <code>${s.starter}</code></li>`).join('')}</ul></section>`].join('\n')
  out.push(['index.html', page('The boards library', index)])
  for (const k of g.kinds) {
    const looks = k.drawn ? g.looks.map(l => `<li>${esc(l)}: ${Object.entries(k.drawn!.pages[l]!).map(([v, p]) => `<a target="drawn" href="../${p}#${k.drawn!.anchor}">${esc(v)}</a>`).join(' · ')}</li>`).join('') : ''
    const first = k.drawn ? Object.values(k.drawn.pages[g.looks[0]!]!)[0] : undefined
    out.push([`boards/${k.kind}.html`, page(`${k.heading} · the boards library`, [
      `<p class="eyebrow">${esc(g.families.find(f => f.id === k.family)!.name)}</p><h1>${esc(k.heading)} <code>${k.kind}</code></h1><p>${esc(k.lead)}</p>`,
      k.markLine ? `<p class="mark mark-${k.mark}"><strong>${k.mark === 'stub' ? 'A stub' : 'Thin'}</strong>: ${esc(k.markLine)}</p>` : '',
      k.pairedWith ? `<p>Its pair: <a href="${k.pairedWith}.html">${esc(g.kinds.find(x => x.kind === k.pairedWith)!.heading)}</a>.</p>` : '',
      `<h2>What it reads</h2><ul>${k.reads.map(r => `<li><code>${esc(r.source)}</code>: ${esc(r.says)}${r.written ? ' (words somebody wrote: built only with a names list)' : ''}</li>`).join('')}</ul>`,
      `<h2>The lines that make it</h2><pre>${esc(`boards:\n${k.lines}`)}</pre>`,
      `<h2>What it never shows</h2><ul>${k.never.map(n => `<li>${esc(n)}</li>`).join('')}</ul>`,
      k.starters.length ? `<p>In the starters: ${k.starters.map(s => `<a href="../starters/${s}.html">${esc(s)}</a>`).join(', ')}.</p>` : '<p>In no starter.</p>',
      first ? `<h2>Drawn</h2><ul class="looks">${looks}</ul><iframe name="drawn" title="${esc(k.heading)}, drawn" src="../${first}#${k.drawn!.anchor}"></iframe>` : '',
    ].join('\n'), '../')])
  }
  for (const s of g.starters) {
    out.push([`starters/${s.starter}.html`, page(`${s.name} · the boards library`, [
      `<p class="eyebrow">Starter <code>${s.starter}</code>, in ${esc(s.look)}</p><h1>${esc(s.name)}</h1><p>${esc(s.lead)}</p>`,
      `<pre>${esc(s.command)}\n${esc(s.build)}</pre>`,
      `<h2>Its boards</h2><ol>${s.boards.map(b => `<li><a href="../boards/${b.kind}.html">${esc(b.heading)}</a> <code>${b.kind}</code>${b.drawn ? '' : ` — not on the page: ${esc(b.why ?? '')}`}</li>`).join('')}</ol>`,
      `<h2>Drawn</h2><ul class="looks"><li>${g.looks.map(l => `<a target="drawn" href="../${s.drawn[l]}">${esc(l)}</a>`).join(' · ')}</li></ul><iframe name="drawn" title="${esc(s.name)}, drawn" src="../${s.drawn[s.look] ?? s.drawn[g.looks[0]!]}"></iframe>`,
    ].join('\n'), '../')])
  }
  return out
}

const CSS = 'body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#1d1d1b;background:#fbfaf7}header{padding:.6rem 1.2rem;border-bottom:1px solid #ddd;font-size:.9rem}main{max-width:62rem;margin:0 auto;padding:1rem 1.2rem 3rem}h1{font-size:1.7rem;margin:.2rem 0 .6rem}h2{font-size:1.1rem;margin-top:1.6rem}.eyebrow{margin:1rem 0 0;color:#666;font-size:.9rem}pre{background:#f0eee8;padding:.8rem;overflow:auto;font-size:.85rem}.mark{border-left:3px solid #b07a1f;padding-left:.7rem}.looks{padding-left:1.1rem}iframe{width:100%;height:44rem;border:1px solid #ccc;background:#fff}code{font-size:.85em}'
