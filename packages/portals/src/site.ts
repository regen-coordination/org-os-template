/** The engine's own site (P2 and P1, portals 0.1.0): the page's frame, its head, its stylesheets and the files beside it,
 *  written with nothing of the Hub's app. A wall in one of the six looks is built so by the Hub and by the portals command
 *  alike, which is why the two write the same files. The Hub's own skins (house, bare, rc, plain, instance) stay with the
 *  Hub's app, and the command refuses them. */
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PageHead, SiteWriter } from './build.ts'

const ASSETS = fileURLToPath(new URL('../assets/', import.meta.url))

/** What a server is asked to say of a build's files: never cached nor indexed for members and previews. */
export const HEADERS = {
  members: '/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n',
  public: '/*\n  Referrer-Policy: no-referrer\n',
}
export const ROBOTS = { members: 'User-agent: *\nDisallow: /\n', public: 'User-agent: *\nAllow: /\n' }

/** A page's head as a builder writes it. `mark` and `ogImage` are files copied to `assets/mark.svg` and
 *  `assets/og.<ext>`; `noindex`: a preview's `<meta name="robots" content="noindex, nofollow">`, for a static server that
 *  ignores `_headers`. */
export interface SiteHead { /** The page's language, where its file names one: the html element's lang. */ lang?: string; skin?: string; title?: string; description?: string; mark?: string; ogImage?: string; noindex?: boolean }

const esc = (v: string): string => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escText = (v: string): string => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A page's html with its head written: string replacement, values escaped. */
export function writeHead(html: string, head: SiteHead, ogName?: string): string {
  let out = html
  if (head.lang) out = out.replace(/<html\b([^>]*)>/, (_m, attrs: string) => `<html${attrs.replace(/\slang="[^"]*"/g, '')} lang="${esc(head.lang!)}">`)
  if (head.skin) out = out.replace(/<html\b([^>]*)>/, (_m, attrs: string) => `<html${attrs.replace(/\sdata-skin(-lock)?="[^"]*"/g, '')} data-skin="${esc(head.skin!)}" data-skin-lock="">`)
  const tags: string[] = []
  if (head.noindex) tags.push('<meta name="robots" content="noindex, nofollow" />')
  if (head.description) tags.push(`<meta name="description" content="${esc(head.description)}" />`)
  if (head.title) tags.push(`<meta property="og:title" content="${esc(head.title)}" />`)
  if (head.description) tags.push(`<meta property="og:description" content="${esc(head.description)}" />`)
  if (head.title || head.description) tags.push('<meta property="og:type" content="website" />')
  if (ogName) tags.push(`<meta property="og:image" content="/assets/${esc(ogName)}" />`)
  if (head.mark) tags.push('<link rel="icon" type="image/svg+xml" href="/assets/mark.svg" />')
  if (head.title) out = /<title>[\s\S]*?<\/title>/.test(out) ? out.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escText(head.title!)}</title>`) : out.replace('</head>', () => `<title>${escText(head.title!)}</title></head>`)
  if (tags.length > 0) out = out.replace('</head>', () => `${tags.join('\n    ')}\n  </head>`)
  return out
}

/** The page's two sheets, in this order: the page's own (fonts, tokens, reset), then the portal's. */
export const SHEETS = ['page.css', 'portal.css'] as const
const sheet = (name: string): string => readFileSync(join(ASSETS, name), 'utf8')
const version = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 10)
/** The font files the page's own sheet names, served beside it under /assets/. */
export const pageFontNames = (): string[] => [...sheet('page.css').matchAll(/url\("\/assets\/([^"]+)"\)/g)].map(m => m[1]!)

/** The frame every page of a wall in a look is drawn into: the head the Hub's app gave it, without the app. */
export function pageShell(): string {
  const links = SHEETS.map(n => `<link rel="stylesheet" href="/assets/${n}?v=${version(sheet(n))}" />`).join('\n    ')
  return `<!doctype html>
<html lang="en" dir="ltr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>portal</title>
    ${links}
  <link rel="icon" href="data:," />
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`
}

/** Every file under a folder, as paths from it. */
export function listFiles(dir: string, rel = ''): string[] {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => {
    const next = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() ? listFiles(dir, next) : [next]
  })
}

/** The licence each font the engine ships is under, by the font's file: every one is OFL, and its text goes beside it. */
export const LICENCE_OF = (font: string): string =>
  font.startsWith('fraunces-') ? 'OFL-Fraunces.txt' : font.startsWith('geist-mono-') ? 'OFL-Geist.txt' : font.startsWith('wall-allo') ? 'OFL-Allo.txt' : font.startsWith('wall-plex-') ? 'OFL-PlexMono.txt' : `no licence is known for ${font}`

/** What a page uses under assets/: its stylesheets, what they and the page name (fonts, images) and its script,
 *  followed until nothing new is found. */
export function usedBy(site: string): Set<string> {
  const used = new Set<string>()
  const todo = [readFileSync(join(site, 'portal.html'), 'utf8')]
  const asset = (ref: string) => { const m = /^\/?(assets\/[^?#"')\s]+)/.exec(ref.trim()); return m ? m[1]! : null }
  while (todo.length) {
    const text = todo.pop()!
    const refs = [...text.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g), ...text.matchAll(/<link\b[^>]*href="([^"]+)"[^>]*rel="stylesheet"/g), ...text.matchAll(/<img\b[^>]*src="([^"]+)"/g), ...text.matchAll(/<script\b[^>]*src="([^"]+)"/g), ...text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map(m => m[1]!)
    for (const ref of refs) {
      const rel = asset(ref)
      if (!rel || used.has(rel) || !existsSync(join(site, rel))) continue
      used.add(rel)
      if (rel.endsWith('.css')) todo.push(readFileSync(join(site, rel), 'utf8'))
    }
  }
  return used
}

/** The engine's writer of a wall's site: the page in its frame, the model beside it, the server's headers and robots, the
 *  sheets and their fonts. `check` reads the finished page before anything is written, and throws to refuse it. With
 *  `static` the page is also the site's index, only what it uses stays under assets/, and the model is not left beside it.
 *  `more` lets a builder add what is its own (the Hub's Function, its members' seal) before the static trim. */
export function engineWriter(o: { out: string; audience: 'public' | 'members'; preview: boolean; static?: boolean; check: (html: string) => void; more?: { page?: (realm: string) => void; finish?: () => void } }): SiteWriter {
  const site = join(o.out, 'site')
  const kept = o.preview ? 'members' : o.audience
  return {
    page: ({ json, head, body, realm }) => {
      if (existsSync(o.out) && readdirSync(o.out).length > 0) throw new Error(`the out dir is not empty: ${o.out}`)
      const h: SiteHead = { ...pageHead(head), ...(o.preview ? { noindex: true } : {}) }
      const html = writeHead(pageShell(), h).replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
      o.check(html)
      const put = (rel: string, data: string | Buffer) => { mkdirSync(dirname(join(site, rel)), { recursive: true }); writeFileSync(join(site, rel), data) }
      for (const n of SHEETS) put(`assets/${n}`, sheet(n))
      for (const f of pageFontNames()) put(`assets/${f}`, readFileSync(join(ASSETS, 'fonts', f)))
      put('portal.html', html)
      put('api/portal.json', json)
      put('_headers', HEADERS[kept])
      put('robots.txt', ROBOTS[kept])
      o.more?.page?.(realm)
    },
    check: o.check,
    finish: () => {
      o.more?.finish?.()
      if (!o.static) return
      // with no Function to send / to the page, the page is the site's index too
      cpSync(join(site, 'portal.html'), join(site, 'index.html'))
      // a link shows the page: only what it uses leaves with it, and not its model
      const used = usedBy(site)
      for (const rel of listFiles(site)) if (rel.startsWith('assets/') && !used.has(rel)) unlinkSync(join(site, rel))
      // each font kept leaves with its licence's text beside it (0.2.0, item 10): an OFL font is shipped with its licence
      const kept = listFiles(site).filter(rel => rel.startsWith('assets/') && rel.endsWith('.woff2'))
      for (const l of new Set(kept.map(rel => LICENCE_OF(rel.slice('assets/'.length))))) cpSync(join(ASSETS, 'fonts', l), join(site, 'assets', l))
      unlinkSync(join(site, 'api', 'portal.json')); rmdirSync(join(site, 'api'))
    },
  }
}

const pageHead = (h: PageHead): SiteHead => ({ ...(h.lang !== undefined ? { lang: h.lang } : {}), ...(h.skin !== undefined ? { skin: h.skin } : {}), ...(h.title !== undefined ? { title: h.title } : {}), ...(h.description !== undefined ? { description: h.description } : {}) })
