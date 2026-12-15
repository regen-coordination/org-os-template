/** Build, on the Hub's screen (spec 2026-11-29 §5): the public page of a portal as it is saved, in a folder of the Hub's state and
 *  one zip of it. Both hold exactly the files a host serves, with addresses that work from any folder of any site. Nothing is sent
 *  anywhere, and nothing is written in the repository. */
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'
import { join } from 'node:path'
import { HttpError } from '../../errors.ts'
import { peoplePath } from '../people.ts'
import { listFile, type ListPlace } from './leaveOffList.ts'
import { dryRunWall } from './publishWall.ts'
import { drawsReadGroups, type WallConfig } from '@org-os/portals/shape'
import type { IndexReader } from '@org-os/portals/sources/index'
import type { FundingReader } from '@org-os/portals/sources/funding'

const STAMP = /^\d{8}T\d{6}Z(-\d+)?$/, MARK = '.made-by-the-hub', KEEP = 3
export const NO_PARTS = 'This Hub was started without its built parts, and a page is made from them. It is not yours to fix: whoever starts the Hub starts a built one.'
const walk = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => { const p = rel ? `${rel}/${e.name}` : e.name; return e.isDirectory() ? walk(dir, p) : [p] })
const home = (state: string, name: string) => join(state, 'portals', name)
/** A folder of a build this made: its name is a time and it has the mark. Any other is somebody's, and is left. */
const made = (state: string, name: string): string[] => (existsSync(home(state, name)) ? readdirSync(home(state, name)) : []).filter(d => STAMP.test(d) && lstatSync(join(home(state, name), d)).isDirectory() && existsSync(join(home(state, name), d, MARK))).sort((a, b) => (order(a) < order(b) ? -1 : 1))
const order = (d: string) => { const [at, n = '1'] = d.split('-') as [string, string?]; return `${at} ${n.padStart(6, '0')}` }

/** A file's addresses as they work from any folder: an html page is at the root of it, a stylesheet under assets/. */
function relative(rel: string, text: string, there: (rel: string) => boolean): string {
  // a page opened from a folder is refused what it asks for across origins, its own sheet among it
  if (rel.endsWith('.html')) return text.replace(/(\s(?:href|src)=")\/(?!\/)/g, '$1').replace(/<(?:link|script)\b[^>]*>/g, t => t.replace(/\scrossorigin(?:="[^"]*")?/i, ''))
  const up = '../'.repeat(rel.split('/').length - 1)
  // a stylesheet names every theme's fonts, and a page carries its own theme's: the rules of the others lead nowhere, and go
  return text.replace(/@font-face\s*\{[^}]*\}/g, rule => ([...rule.matchAll(/url\((['"]?)\/([^)'"?#]+)/g)].some(m => !there(m[2]!)) ? '' : rule)).replace(/url\((['"]?)\/(?!\/)/g, `url($1${up}`)
}

/** A zip of a folder's files, in order, with no time of its own: the same folder gives the same bytes. */
export function zipOf(dir: string, files: string[]): Buffer {
  const parts: Buffer[] = [], central: Buffer[] = []; let at = 0
  for (const rel of files) {
    const body = readFileSync(join(dir, rel)), name = Buffer.from(rel, 'utf8'), z = deflateRawSync(body, { level: 9 }), crc = crc32(body) >>> 0
    const common = Buffer.alloc(26); common.writeUInt16LE(20, 0); common.writeUInt16LE(0x0800, 2); common.writeUInt16LE(8, 4); common.writeUInt16LE(0, 6); common.writeUInt16LE(0x21, 8); common.writeUInt32LE(crc, 10); common.writeUInt32LE(z.length, 14); common.writeUInt32LE(body.length, 18); common.writeUInt16LE(name.length, 22); common.writeUInt16LE(0, 24)
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, z])
    const tail = Buffer.alloc(14); tail.writeUInt32LE(0o100644 * 0x10000, 6); tail.writeUInt32LE(at, 10)
    central.push(Buffer.concat([Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, 3]), common, tail, name]))
    parts.push(local); at += local.length
  }
  const dirBytes = Buffer.concat(central), end = Buffer.alloc(22); end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dirBytes.length, 12); end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, dirBytes, end])
}

export interface Built { folder: string; zip: string; files: { path: string; bytes: number }[]; leftOut: { path: string; why: string }[]; said: string[] }
export async function buildHere(o: { repo: string; state: string; name: string; appDist: string; fetch: typeof fetch; index?: IndexReader; funding?: FundingReader }): Promise<Built> {
  if (!existsSync(join(o.appDist, 'index.html'))) throw new HttpError(409, NO_PARTS)
  const said: string[] = [], work = mkdtempSync(join((mkdirSync(o.state, { recursive: true }), o.state), 'portal-build-'))
  try {
    const m = await dryRunWall({ repo: o.repo, name: o.name, appDist: o.appDist, out: work, fetch: o.fetch, ...(o.index ? { index: o.index } : {}), ...(o.funding ? { funding: o.funding } : {}), warnings: w => said.push(...w) })
    const pages = join(work, 'dry', 'pages'), files = walk(pages).sort()
    for (const rel of files) if (/\.(html|css)$/.test(rel)) writeFileSync(join(pages, rel), relative(rel, readFileSync(join(pages, rel), 'utf8'), f => files.includes(f)))
    const now = new Date().toISOString().replace(/[-:]|\.\d+/g, ''), at = home(o.state, o.name)
    mkdirSync(at, { recursive: true, mode: 0o700 })
    // a name is never given twice, not even one that was taken away in the same second: their order is the order they were made in
    const last = readdirSync(at).filter(d => d === now || d.startsWith(`${now}-`)).reduce((n, d) => Math.max(n, Number(d.split('-')[1] ?? 1)), 0), stamp = last === 0 ? now : `${now}-${last + 1}`
    mkdirSync(join(at, stamp)); writeFileSync(join(at, stamp, MARK), ''); writeFileSync(join(at, stamp, 'page.zip'), zipOf(pages, files)); renameSync(pages, join(at, stamp, 'page'))
    for (const old of made(o.state, o.name).slice(0, -KEEP)) rmSync(join(at, old), { recursive: true })
    return { folder: join(at, stamp, 'page'), zip: `/api/walls/${o.name}/builds/${stamp}/zip`, files: files.map(path => ({ path, bytes: lstatSync(join(at, stamp, 'page', path)).size })), leftOut: m.leftOut, said: said.map(s => s.replace(/^[^:]*: "([^"]*)" had nothing to show, and is left out of the page$/, '“$1” had nothing to show, and is left out of the page.')) }
  } finally { rmSync(work, { recursive: true, force: true }) }
}
export function zipAt(state: string, name: string, stamp: string): Buffer | null {
  return made(state, name).includes(stamp) ? readFileSync(join(home(state, name), stamp, 'page.zip')) : null
}

export interface Need { what: 'parts' | 'people' | 'library' | 'leave-off-page' | 'reading' | 'leave-off-list'; words: string; href?: string }
/** What a build of this portal needs and does not have, each with its reason. It asks for nobody. */
export function needsOf(o: { repo: string; wall: WallConfig; appDist: string; place: ListPlace; index: boolean }): Need[] {
  const out: Need[] = [], people = peoplePath(o.repo), boards = o.wall.boards.filter(b => b.layer === undefined)
  if (!existsSync(join(o.appDist, 'index.html'))) out.push({ what: 'parts', words: NO_PARTS })
  if (!people || !existsSync(join(o.repo, people))) out.push({ what: 'people', words: 'No title can be checked against people who are not listed. The list is a file of your own (kms.yaml portal.people); an empty one is a list, and it asks for nobody.' })
  if (boards.some(b => 'library' in b.source && 'own' in b.source.library) && !existsSync(join(o.repo, 'public', 'api'))) out.push({ what: 'library', words: 'The library has no public files yet: close it first, and this page reads what it publishes.', href: '/knowledge' })
  if (drawsReadGroups(o.wall)) {
    if (!o.wall.leaveOff) out.push({ what: 'leave-off-page', words: 'This page draws groups that did not ask to be on it: it needs a page where a group can ask not to be shown. Without one it can be looked at, and not built.' })
    if (!o.index) out.push({ what: 'reading', words: 'This page reads the network, and this Hub has no reading of it.' })
    if (listFile(o.place) === undefined) out.push({ what: 'leave-off-list', words: 'There is no list of who asked to be left off. Start the list: an empty one is a list, and without one nothing is built.' })
  }
  return out
}
