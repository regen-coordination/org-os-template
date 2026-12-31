/** A page with its own look, made in memory (0.5.0, `theme: own`): its front page, a page for each subject it shows and one
 *  for every item, with its own sheet and fonts, and nothing of the engine's. memory.ts hands every other page to its own
 *  steps and this one here; the files it returns go through the one gate (gate.ts) like any page's, none of them set
 *  apart as the engine's, so the page's own sheet is read there too. This module reaches nothing of Node. */
import { ARRANGEMENT_FILE, carriesArrangement, publishedArrangement } from './arrangement.ts'
import { wearDiscover } from './discover.ts'
import { PortalConfigError } from './errors.ts'
import { shownToo, type NameCheck } from './wallCore.ts'
import { OWN_TEXTS, readList } from './membrane.ts'
import type { MemoryBuild } from './memory.ts'
import type { OwnEntry } from './model.ts'
import type { OwnPart } from './ownFile.ts'
import { readOwnSheet } from './ownSheet.ts'
import { goodUrl, plainOf, blocksOf, firstOf, withDecoded, withoutSources, type Block, type Inline } from './ownText.ts'
import { drawOwn } from './page/draw.ts'
import { subjectFile, type OwnBoard, type OwnItem, type OwnOpening, type OwnSite, type OwnView } from './page/OwnPage.tsx'
import type { WallConfig } from './shape.ts'
import { statesAmount, statesAmountInText } from './shown.ts'
import { HEADERS, ROBOTS, WELL_KNOWN, WELL_KNOWN_HEADERS, wellKnownOf, writeHead } from './siteCore.ts'
import { wordsOf, type Words } from './words.ts'

const utf8 = new TextEncoder(), strict = new TextDecoder('utf-8', { fatal: true })
/** An entry's id as part of its page's address: letters, digits, hyphens and underscores, as every id a library gives is. */
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/
export const SHEET_AT = 'assets/look.css'
const n = (k: number, one: string, many = `${one}s`): string => `${k.toLocaleString('en-GB')} ${k === 1 ? one : many}`

/** The page's own files: its sheet as it is written, and its fonts with the text of each one's licence. */
function dressOf(b: Pick<MemoryBuild, 'disk' | 'repo' | 'wall'>, names: NameCheck | undefined, say: (x: string) => void): { sheet: string; files: Map<string, Uint8Array> } {
  const { wall } = b, look = wall.look!, dir = `portals/${wall.name}`
  const take = (name: string, what: string): Uint8Array => {
    const at = `${dir}/${name}`, got = b.disk && b.repo !== undefined ? b.disk.readFile(b.repo, at) : undefined
    if (got === 'outside') throw new PortalConfigError(`${at} leads out of the folder: ${what} is read from the page's own folder`)
    if (got === undefined) throw new PortalConfigError(`${at} cannot be read: ${what} is a file of the page's own folder`)
    return got
  }
  const words = (name: string, what: string): string => { const bytes = take(name, what); try { return strict.decode(bytes) } catch { throw new PortalConfigError(`${dir}/${name} is not text (UTF-8)`) } }
  const at = `${dir}/${look.sheet}`
  const { css, fonts } = readOwnSheet(words(look.sheet, 'the page\'s sheet'), { fonts: look.fonts.map(f => f.file), at, check: t => { if (names && !withDecoded(t).every(x => names(x))) throw new PortalConfigError(`${at}: the names check refused a quoted string in it`) } })
  const files = new Map<string, Uint8Array>([[SHEET_AT, utf8.encode(css)]])
  for (const f of look.fonts) {
    if (!fonts.includes(f.file)) { say(`the sheet names no ${f.file}, so it is not carried into the page`); continue }
    const bytes = take(f.file, 'a font')
    if (!(bytes[0] === 0x77 && bytes[1] === 0x4f && bytes[2] === 0x46 && bytes[3] === 0x32)) throw new PortalConfigError(`${dir}/${f.file} is not a woff2 font by its first bytes`)
    const licence = words(f.text, 'the font\'s licence')
    if (licence.trim() === '') throw new PortalConfigError(`${dir}/${f.text} is empty: a font goes out with its licence's own text`)
    files.set(`assets/${f.file}`, bytes); files.set(`assets/${f.text}`, utf8.encode(licence))
  }
  return { sheet: css, files }
}

/** Every text of an entry a page could hold, its addresses read as a reader can open them, and what stands together on a
 *  page read together: a list's lines, and a title with the text, the address and the caveat under it. */
const stringsOfEntry = (e: OwnEntry, i: OwnItem): string[] => {
  const last = i.body.at(-1), end = last === undefined ? undefined : 'p' in last ? plainOf(last.p) : last.ul.map(plainOf).join(' ')
  const together = [[i.title, i.text, i.site?.host, i.caveat], [i.title, i.site?.host], [end, i.caveat]].map(x => x.filter(Boolean).join(' '))
  return [e.title, e.id, ...Object.values(e.texts).flatMap(v => typeof v === 'string' ? [v] : [...v, v.join(' ')]), e.url, e.caveat, ...together].filter((x): x is string => x !== undefined).flatMap(withDecoded)
}

function itemOf(e: OwnEntry, wall: WallConfig, W: Words): OwnItem {
  const fields = OWN_TEXTS[e.type] ?? [], first = fields[0], head = first === undefined ? undefined : e.texts[first]
  const cut = typeof head === 'string' ? withoutSources(head, wall.words?.sources ?? W.own.parts.sources) : { text: head, sources: [] as Inline[][] }
  const body: Block[] = cut.text === undefined ? [] : blocksOf(cut.text), text = firstOf(body)
  const marks = e.subjects.flatMap(id => { const s = wall.subjects?.find(x => x.id === id && x.ready !== false); return s ? [{ id, label: s.label }] : [] })
  // an address no browser can follow, or that carries a password, is no link: the entry is a card, and the keeper is told
  const url = e.url !== undefined && goodUrl(e.url) ? e.url : undefined
  return {
    file: `item-${e.id}.html`, kind: url ? 'link' : 'card', title: e.title, marks,
    ...(text ? { text } : {}), ...(url ? { site: { href: url, host: new URL(url).hostname.replace(/^www\./, '') } } : {}), ...(e.caveat ? { caveat: e.caveat } : {}),
    said: e.review === 'unreviewed' ? W.unreviewed : e.review.ai ? W.own.aiReviewed(W.day(e.review.day), wall.words?.ai_reviewed) : W.own.reviewed(W.day(e.review.day), wall.words?.reviewed),
    body, parts: fields.slice(1).flatMap(f => e.texts[f] === undefined ? [] : [{ name: f, heading: wall.words?.[f as OwnPart] ?? W.own.parts[f as OwnPart], blocks: blocksOf(e.texts[f]!) }]), sources: cut.sources,
  }
}

/** The opening: the sentence of the subjects shown, or the headline where there is none. The engine puts the spaces in. */
export function openingOf(wall: WallConfig, shown: { id: string; phrase: string }[]): OwnOpening {
  const s = wall.sentence
  if (!s || shown.length === 0) return [wall.copy.headline]
  // a mark that closes what is before it stands against it; anything else, a word or a dot between, has a space before it
  const after = (w: string) => /^[,;:.!?…)\]}»”’'。、，！？：；）」』]/.test(w) ? w : ` ${w}`
  const out: OwnOpening = [`${s.lead} `]
  shown.forEach((x, i) => {
    if (i > 0) out.push(`${after(shown.length === 2 && s.pair !== undefined ? s.pair : i === shown.length - 1 ? s.last : s.between)} `)
    out.push({ id: x.id, phrase: x.phrase })
  })
  return [...out, after(s.end)]
}

const shell = (lang: string, attrs: string, version: string): string => `<!doctype html>
<html lang="${lang}" dir="ltr" data-look="own"${attrs}>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>portal</title>
    <link rel="stylesheet" href="${SHEET_AT}?v=${version}" />
    <link rel="icon" href="data:," />
  </head>
  <body>
<!--body-->
  </body>
</html>
`

/** Every link that stays on the site leads to a file this build writes, and to a place that is in it. */
export function refuseDeadLinks(files: ReadonlyMap<string, Uint8Array>, file: string): void {
  const pages = [...files].filter(([p]) => p.endsWith('.html')).map(([p, b]) => [p, strict.decode(b)] as const), text = new Map(pages)
  for (const [p, h] of pages) for (const [, ref] of h.matchAll(/<(?:a|link)\b[^>]*?\shref="([^"]*)"/g)) {
    if (/^(?:https?:|mailto:|data:,$)/.test(ref!)) continue
    const [path = '', at] = ref!.split('#') as [string, string?], to = path === '' ? p : path.replace(/\?.*$/, '')
    if (!files.has(to)) throw new Error(`${file}: a link on ${p} leads to ${to}, which this build does not write: a fault of the engine, not of the file. Nothing is written`)
    if (at !== undefined && !text.get(to)?.includes(` id="${at}"`)) throw new Error(`${file}: a link on ${p} leads to a place that is not in ${to}: a fault of the engine, not of the file. Nothing is written`)
  }
}

export async function buildOwn(b: MemoryBuild, versionOf: (t: string) => Promise<string>): Promise<{ files: Map<string, Uint8Array>; warnings: string[]; shipped: Set<string>; apart: number }> {
  const { wall } = b, W = wordsOf(wall.lang), check = b.check ?? (() => {}), warnings: string[] = [], say = (x: string) => { warnings.push(`${wall.file}: ${x}`) }
  const drawsLibrary = wall.boards.some(x => x.kind === 'collections' && (b.preview || x.preview !== true))
  if (drawsLibrary && !b.names) throw new PortalConfigError(`${wall.file}: a board here draws notes people wrote (library), and this build was given no names list to check them against: give one (--names <file>), a preview too`)
  const names = b.names ? shownToo(b.names)() : undefined
  const dress = dressOf(b, names, say)

  let items: OwnItem[] = []
  if (drawsLibrary) {
    if (!b.disk?.readOwnEntries || b.repo === undefined) throw new PortalConfigError(`${wall.file}: a board here draws the library's own notes, which are read from its folder, and this build was given none`)
    const read = b.disk.readOwnEntries(b.repo, W, { preview: b.preview }), ids = new Set<string>()
    for (const e of read.entries) {
      if (!ID.test(e.id)) throw new PortalConfigError(`${wall.file}: an entry of the library has an id that cannot be part of its page's address (letters, digits, hyphens and underscores)`)
      if (ids.has(e.id.toLowerCase())) throw new PortalConfigError(`${wall.file}: two entries of the library have the same id, so they would have one page`)
      ids.add(e.id.toLowerCase())
    }
    const all = read.entries.map(e => { const i = itemOf(e, wall, W); return { e, i, texts: stringsOfEntry(e, i) } }), named = all.filter(x => x.texts.every(t => names!(t)))
    if (named.length < read.entries.length) { const out = read.entries.length - named.length; say(`${out.toLocaleString('en-GB')} of its ${n(read.entries.length, 'item')} ${out === 1 ? 'is' : 'are'} not drawn: the name check refused a title, a text, or an address`) }
    const cut = wall.ownAmounts === 'preview' && !b.preview, kept = named.filter(x => !cut || !(statesAmount(x.e.title) || x.texts.some(t => statesAmountInText(t))))
    if (kept.length < named.length) say(`${n(named.length - kept.length, 'item')} whose title, text or address states an amount of money ${named.length - kept.length === 1 ? 'is' : 'are'} not drawn`)
    items = kept.map(x => x.i)
    const lost = kept.filter(x => x.e.url !== undefined && !x.i.site).length
    if (lost > 0) say(`${n(lost, 'item')} ${lost === 1 ? 'has' : 'have'} an address that cannot be a link: drawn as ${lost === 1 ? 'a card' : 'cards'}, without it`)
    items = [...items.filter(i => i.kind === 'card'), ...items.filter(i => i.kind === 'link')]
    // what the keeper should know, by count: a subject's own word may hold what the names check looks for
    const unmarked = kept.filter(({ e }) => e.subjects.some(id => !wall.subjects?.some(s => s.id === id && s.ready !== false))).length
    if (unmarked > 0) say(`${n(unmarked, 'item')} ${unmarked === 1 ? 'has' : 'have'} a subject the page does not show (the file does not list it, or says ready: false): drawn without its mark`)
    if (read.bare > 0) say(`${n(read.bare, 'item')} ${read.bare === 1 ? 'has' : 'have'} a subject in the library that the published copy does not carry, so the page cannot show it: publish the field (publish.public_fields, in the kms.yaml of the library's public side)`)
    if (wall.subjects && kept.length > 0 && read.entries.every(e => e.subjects.length === 0) && read.bare === 0) say('no entry of the library carries a subject, so the page shows none of those the file lists: where the library is exported to a public side, that side\'s kms.yaml publishes domain (publish.public_fields)')
    const quiet = items.filter(i => i.kind === 'card' && i.body.length === 0).length
    if (quiet > 0) say(`${n(quiet, 'card')} ${quiet === 1 ? 'has' : 'have'} no text to show: drawn with ${quiet === 1 ? 'its title' : 'their titles'} alone`)
  }

  const boards: OwnBoard[] = []
  let limit = 50
  wall.boards.forEach((x, i) => {
    if (x.preview === true && !b.preview) return
    const head = { id: x.id ?? `board-${i + 1}`, heading: x.heading ?? (x.kind === 'collections' ? W.own.library : W.headings[x.kind]), ...(x.lead ? { lead: x.lead } : {}) }
    if (x.kind === 'collections') {
      if ('library' in x.source) limit = x.source.library.limit
      if (items.length > 0) boards.push({ ...head, kind: 'library', items, total: items.length })
      if (items.length > limit) {
        const past = items.slice(limit), alone = past.filter(i => i.marks.length === 0).length
        say(`${head.heading} draws the first ${limit} of ${items.length}${alone < past.length ? `: ${alone > 0 ? n(past.length - alone, 'item') : 'the rest'} ${alone > 0 && past.length - alone === 1 ? 'is' : 'are'} on the subjects' pages` : ''}`)
        if (alone > 0) say(`${n(alone, 'item')} past the limit ${alone === 1 ? 'is' : 'are'} in no subject shown: ${alone === 1 ? 'it has a page' : 'they have pages'} that no page links to`)
      }
    } else if ('list' in x.source) {
      const lines = readList(x.source, W).map(l => ({ title: l.title!, ...(l.text ? { text: l.text } : {}), ...(l.href ? { href: l.href } : {}) }))
      if (lines.length > 0) boards.push({ ...head, kind: x.kind as 'cards' | 'links' | 'list', lines })
    }
    if (boards.at(-1)?.id !== head.id) say(`${head.heading} had nothing to show, and is left out of the page`)
  })
  const subjects = (wall.subjects ?? []).filter(s => s.ready !== false && items.some(i => i.marks.some(m => m.id === s.id)))
  // the sheet goes out as it is written: a subject held back can be named in it, and is then in the build (said by count)
  const said = [...dress.sheet.matchAll(/\[[^\]]*\]|(?<![\w-])--[\w-]+|\bsubject-[\w-]+/g)].map(m => m[0].toLowerCase())
  const inSheet = (id: string) => said.some(x => new RegExp(`(?<![a-z0-9])${id}(?![a-z0-9])`).test(x))
  const told = (wall.subjects ?? []).filter(s => !subjects.includes(s) && inSheet(s.id)).length
  if (told > 0) say(`the sheet names ${n(told, 'subject')} the page does not show, and is published as written: take ${told === 1 ? 'its line' : 'their lines'} out of the sheet to keep ${told === 1 ? 'it' : 'them'} back`)
  const words = wall.leaveOffWords ?? W.leaveOff
  const site: OwnSite = {
    title: wall.copy.title, ...(wall.copy.description ? { description: wall.copy.description } : {}), preview: b.preview, opening: openingOf(wall, subjects), boards,
    ...(wall.leaveOff ? { leaveOff: { href: wall.leaveOff, ...words } } : {}), sourcesHeading: wall.words?.sources ?? W.own.parts.sources,
  }

  const files = new Map<string, Uint8Array>(), put = (path: string, data: string) => { files.set(path, utf8.encode(data)) }
  const version = await versionOf(dress.sheet)
  const page = (path: string, view: OwnView, title: string, description: string | undefined, attrs: string) => {
    const html = writeHead(shell(W.lang, ` data-page="${view.page}"${attrs}`, version), { title, ...(description ? { description } : {}), ...(b.preview ? { noindex: true } : {}) }).replace('<!--body-->', () => drawOwn({ site, view, W, libraryLimit: limit }))
    const out = b.preview ? html : wearDiscover(html, wall)
    check(out, path); put(path, out)
  }
  page('index.html', { page: 'front' }, wall.copy.title, wall.copy.headline, '')
  if (!b.underPath) files.set('portal.html', files.get('index.html')!)
  for (const s of subjects) page(subjectFile(s.id), { page: 'subject', subject: s, items: items.filter(i => i.marks.some(m => m.id === s.id)) }, `${s.label} · ${wall.copy.title}`, s.lead, ` data-subject="${s.id}"`)
  for (const i of items) page(i.file, { page: 'item', item: i }, `${i.title} · ${wall.copy.title}`, i.text, ` data-kind="${i.kind}" data-subjects="${i.marks.map(m => m.id).join(' ')}"`)
  for (const [path, bytes] of dress.files) files.set(path, bytes)

  const kept = b.preview ? 'members' : 'public', wellKnown = wellKnownOf(wall, b.preview)
  if (!b.underPath) {
    put('_headers', wellKnown !== undefined ? `${HEADERS[kept]}${WELL_KNOWN_HEADERS}` : HEADERS[kept]); put('robots.txt', ROBOTS[kept])
    if (wellKnown !== undefined) put(WELL_KNOWN, wellKnown)
  } else if (wellKnown !== undefined) throw new Error(`${wall.file}: its publication's file is kept at a domain's root, which a build for a path under a host does not write`)
  if (!b.preview && carriesArrangement(wall)) put(ARRANGEMENT_FILE, publishedArrangement(wall))
  refuseDeadLinks(files, wall.file)
  return { files, warnings, shipped: new Set(), apart: 0 }
}
