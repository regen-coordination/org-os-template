import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type InlineConfig, type Rollup } from 'vite'
import { describe, expect, it } from 'vitest'
import { drawn } from '@org-os/portals/installed'
import { LIBRARY_PACKAGES } from '../../lib/library-packages.mjs'
import { notInstalled } from '../../scripts/installed.mjs'
import { mkdtempSync } from './made.ts'

/** Line d, first commit: the portals engine has its own install and the Hub reaches it by name. What must hold is C1 to C8 of its
 *  brief; C1's other half is packages/portals/tests/installed.test.ts, C2's other half app/src/portal/engine.test.ts. */
const ADMIN = fileURLToPath(new URL('../../', import.meta.url)), PACKAGES = join(ADMIN, '..')
const json = (...p: string[]) => JSON.parse(readFileSync(join(PACKAGES, ...p), 'utf8'))

describe('C1: the Hub reaches the engine by its name', () => {
  it('in a test, and in a process of its own, as the Hub’s server runs', () => {
    const html = '<button type="button">Seeds: 0</button>'
    expect(drawn('title: Seeds')).toBe(html)
    const script = "import('@org-os/portals/installed').then(m => process.stdout.write(m.drawn('title: Seeds')))"
    expect(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { cwd: ADMIN, encoding: 'utf8' })).toBe(html)
  })
  it('its lock file and the Hub’s say the same of what the engine needs', () => {
    const said = json('admin', 'package-lock.json').packages['../portals'], own = json('portals', 'package.json')
    for (const k of ['dependencies', 'devDependencies', 'peerDependencies']) expect(said[k], k).toEqual(own[k])
  })
})

describe('C2: one React in the Hub’s bundle', () => {
  /** Each folder a package was bundled from. */
  const copies = async (name: string, config: InlineConfig) => {
    const out = await build({ ...config, root: join(ADMIN, 'app'), logLevel: 'silent', build: { write: false, minify: false, rollupOptions: { input: fileURLToPath(new URL('./engine.entry.ts', import.meta.url)) } } }) as Rollup.RollupOutput
    const ids = out.output.flatMap(o => (o.type === 'chunk' ? o.moduleIds : []))
    return [...new Set(ids.flatMap(id => new RegExp(`([^\\0]*)/node_modules/${name}/`).exec(id)?.[1] ?? []))].map(p => p.split('/').pop())
  }
  it('under the app’s own settings, react and react-dom come once, from the Hub; without them there would be two', async () => {
    const app = { configFile: join(ADMIN, 'app', 'vite.config.ts') }
    for (const name of ['react', 'react-dom']) expect(await copies(name, app), name).toEqual(['admin'])
    expect((await copies('react', { configFile: false })).sort()).toEqual(['admin', 'portals'])
  })
})

describe('C3: what a library vendors is as it was', () => {
  // Another package's name, not its own: a package naming itself resolves through its own package.json "exports" (node's
  // self-reference), which a copied folder carries; the show rule's export test does so by design.
  // A part of its own it does not export is flagged too, against its own exports (it would fail where it is used).
  const namedOther = (text: string, own: string | null, ownParts?: string[]) => [...text.matchAll(/(?:from|import|require)\s*\(?\s*['"](@(?:org-os|regen-commons)\/[^'"]+)['"]/g)].some(m => {
    const [scope, name, ...rest] = m[1]!.split('/'); const part = ['.', ...rest].join('/')
    return `${scope}/${name}` !== own || (ownParts !== undefined && !ownParts.includes(part))
  })
  it('none of its packages imports another by name: a copied folder has no install to find it in', () => {
    expect(namedOther("import x from '@org-os/show-rule'", '@org-os/show-rule')).toBe(false)
    expect(namedOther("import x from '@org-os/show-rule/leave-off'", '@org-os/show-rule')).toBe(false)
    expect(namedOther("import x from '@org-os/atproto-core'", '@org-os/show-rule')).toBe(true)
    // A self-reference to a part the package does not export fails where it is used (ERR_PACKAGE_PATH_NOT_EXPORTED); flagged
    // here first, against the package's own exports.
    expect(namedOther("import x from '@org-os/show-rule/no-such-part'", '@org-os/show-rule', ['.', './leave-off'])).toBe(true)
    const named: string[] = []
    const manifestOf = (p: string): { name?: string, exports?: unknown } => { try { return JSON.parse(readFileSync(join(PACKAGES, p, 'package.json'), 'utf8')) } catch { return {} } }
    const partsOf = (exp: unknown): string[] => (exp && typeof exp === 'object' && !Array.isArray(exp) ? Object.keys(exp) : ['.'])
    const walk = (dir: string, own: string | null, parts: string[]) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (f === 'node_modules') continue; if (statSync(p).isDirectory()) walk(p, own, parts); else if (/\.(m?[jt]sx?|cjs)$/.test(f) && namedOther(readFileSync(p, 'utf8'), own, parts)) named.push(p) } }
    for (const p of LIBRARY_PACKAGES) { const m = manifestOf(p); walk(join(PACKAGES, p), m.name ?? null, partsOf(m.exports)) }
    expect(LIBRARY_PACKAGES.length).toBeGreaterThan(3); expect(named).toEqual([])
  })
})

describe('C6: a checkout installed by half is told what is missing', () => {
  const checkout = (...have: string[]) => { const dir = mkdtempSync(join(tmpdir(), 'portal-in-')); for (const p of have) { mkdirSync(join(dir, p), { recursive: true }); writeFileSync(join(dir, p, 'package.json'), '{}') } return dir }
  const HUB = 'admin/node_modules/@org-os/portals', ENGINE = ['react', 'react-dom', 'yaml'].map(n => `portals/node_modules/${n}`)
  it('the engine’s, the Hub’s, or both, each with its command; nothing when both are there', () => {
    expect(notInstalled(checkout(HUB, ...ENGINE))).toBeNull()
    expect(notInstalled(checkout(HUB))).toBe("The portals engine's packages are not installed. From the top folder, run: npm ci --prefix packages/portals")
    expect(notInstalled(checkout(HUB, ENGINE[0]!))).toMatch(/^The portals engine's packages are not installed/)
    expect(notInstalled(checkout(...ENGINE))).toBe("The Hub's packages are not installed. From the top folder, run: npm ci --prefix packages/admin")
    expect(notInstalled(checkout())).toBe("The Hub's packages and the portals engine's packages are not installed. From the top folder, run: npm ci --prefix packages/admin && npm ci --prefix packages/portals")
    expect(notInstalled(PACKAGES)).toBeNull()
  })
  it('it is asked before the Hub is built, worked on or asked for a portal, and starting or opening one builds it', () => {
    const { scripts } = json('admin', 'package.json')
    for (const k of ['prebuild', 'predev', 'preportal']) expect(scripts[k], k).toBe('node scripts/installed.mjs')
    for (const k of ['start', 'open']) expect(scripts[k], k).toMatch(/^npm run build && /)
  })
})

describe('C5: the check on GitHub', () => {
  it('installs the engine with npm ci and runs its tests', () => {
    const flow = readFileSync(join(PACKAGES, '..', '.github', 'workflows', 'validate.yml'), 'utf8')
    expect(flow).toContain('- name: Install portals dependencies\n        working-directory: packages/portals\n        run: npm ci\n')
    expect(flow).toContain('- name: Portals tests\n        working-directory: packages/portals\n        run: npm test\n')
    expect(flow).not.toMatch(/run: npm install/)
  })
})

describe('Line d, step 1: every part of the engine is reached by its name', () => {
  /** Each import, re-export and dynamic import in the Hub's own files, with the file it is written in. */
  const specifiers = () => {
    const found: { file: string, spec: string }[] = []
    const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (f === 'node_modules' || f === 'dist') continue; if (statSync(p).isDirectory()) walk(p); else if (/\.(m?[jt]sx?|mts|cjs)$/.test(f)) for (const m of readFileSync(p, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g)) found.push({ file: p, spec: m[1]! }) } }
    walk(ADMIN)
    return found
  }
  const ENGINE = join(PACKAGES, 'portals') + sep
  it('no file of the Hub reaches into the engine’s folder by a path', () => {
    const byPath = specifiers().filter(({ file, spec }) => spec.startsWith('.') && join(dirname(file), spec).startsWith(ENGINE)).map(({ file, spec }) => `${relative(ADMIN, file)}: ${spec}`)
    expect(byPath).toEqual([])
  })
  it('the six files that only passed the engine on are gone', () => {
    const left = ['app/src/portal/wall/ties.ts', 'app/src/portal/wall/land.ts', 'server/portal/v2/place.ts', 'server/portal/v2/membrane.ts', 'server/portal/v2/look.ts', 'server/portal/v2/globe.ts'].filter(f => { try { return statSync(join(ADMIN, f)).isFile() } catch { return false } })
    expect(left).toEqual([])
  })
  it('each part the Hub asks for by name is one the engine offers', () => {
    const offered = Object.keys(json('portals', 'package.json').exports)
    const asked = [...new Set(specifiers().filter(({ spec }) => spec.startsWith('@org-os/portals')).map(({ spec }) => '.' + spec.slice('@org-os/portals'.length)))]
    expect(asked.filter(a => !offered.includes(a))).toEqual([])
    expect(asked.length).toBeGreaterThan(6)
  })
})

describe('Line d, step 3: the engine reaches nothing of the Hub’s when it runs', () => {
  it('an import of admin’s from the engine names a type only, and the account source is handed its reader', () => {
    const SRC = join(PACKAGES, 'portals', 'src'), ran: string[] = []
    const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) for (const m of readFileSync(p, 'utf8').matchAll(/(\bimport\s+(type\s+)?[^'"]*?from\s*|\bimport\s*\(\s*|\bexport\s+[^'"]*?from\s*)['"]([^'"]+)['"]/g)) if (!m[2] && m[3]!.startsWith('.') && join(dirname(p), m[3]!).startsWith(ADMIN)) ran.push(`${relative(SRC, p)}: ${m[3]}`) } }
    walk(SRC)
    expect(ran).toEqual([])
    // its comments say what the Hub's reader does; the code is what must not reach it
    const account = readFileSync(join(SRC, 'sources', 'account.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(account).toContain('reader.resolveDid(')
    expect(account).not.toMatch(/federation\/|guardedJson|from 'node:(https?|net|dns)'/)
  })
})

describe('Line d, step 4: the page is drawn by the engine’s own React', () => {
  it('admin’s server files import no page component of the engine, only its two draw functions', async () => {
    const asked: string[] = []
    const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.[mc]?[jt]sx?$/.test(f)) for (const m of readFileSync(p, 'utf8').matchAll(/['"]@org-os\/portals\/page\/([^'"]+)['"]/g)) asked.push(`${relative(ADMIN, p)}: ${m[1]}`) } }
    walk(join(ADMIN, 'server')); walk(join(ADMIN, 'scripts'))
    expect(asked.filter(a => !a.endsWith(': draw'))).toEqual([])
    // the Hub's routes and screen draw here; a built site's page is drawn inside the engine's own build since step 5
    expect(asked.length).toBeGreaterThanOrEqual(2)
    expect(readFileSync(join(PACKAGES, 'portals', 'src', 'build.ts'), 'utf8')).toContain("from './page/draw.ts'")
  })
  it('the engine’s top and heading draw the HTML admin’s two draw, until the older portal and its two go', async () => {
    const { createElement } = await import('react'), { renderToString } = await import('react-dom/server')
    const ours = { top: (await import('../../app/src/portal/PortalTop.tsx')).PortalTop, heading: (await import('../../app/src/design/PageHeading.tsx')).PageHeading }
    const engine = { top: (await import('@org-os/portals/page/PortalTop')).PortalTop, heading: (await import('@org-os/portals/page/PageHeading')).PageHeading }
    const tops = [
      { org: { name: 'Riverbend', mark: null }, nav: [{ id: 'board-1', name: 'The record' }, { id: 'board-2', name: 'Collections' }], members: null },
      { org: { name: 'Riverbend', mark: '/mark.png' }, nav: [], members: 'https://hub.example.org/sign-in', links: [{ name: 'Forum', href: 'https://example.org/forum' }] },
      { org: { name: 'Riverbend', mark: null }, nav: [], members: null },
    ]
    const drawn = tops.map(props => renderToString(createElement(engine.top, props)))
    tops.forEach((props, i) => expect(drawn[i]).toBe(renderToString(createElement(ours.top, props))))
    // the three classes the engine's top writes by hand (legacy.test.ts's hooks) are among what is compared
    expect(drawn.join('')).toContain('class="lucide lucide-menu i i-md"')
    expect(drawn.join('')).toContain('class="btn secondary portal-members"')
    const h = { className: 'portal-h1', id: 'top', children: 'What groups know' }
    expect(renderToString(createElement(engine.heading, h))).toBe(renderToString(createElement(ours.heading, h)))
  })
})

describe('Line d, step 4’s cure: the engine’s pages carry their own JSX', () => {
  it('every .tsx of the engine says, at its top, that its JSX is React’s, whatever settings compile it', () => {
    const SRC = join(PACKAGES, 'portals', 'src'), tsx: string[] = []
    const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.tsx')) tsx.push(p) } }
    walk(SRC)
    expect(tsx.length).toBeGreaterThanOrEqual(3)
    for (const p of tsx) expect(readFileSync(p, 'utf8').startsWith('/** @jsxRuntime automatic */\n/** @jsxImportSource react */\n'), relative(SRC, p)).toBe(true)
  })
  it('a page is built through tsx from the Hub’s folder, as the portal command and the Hub’s server run, and draws its top', () => {
    const repo = mkdtempSync(join(tmpdir(), 'portal-tsx-r-')), dist = mkdtempSync(join(tmpdir(), 'portal-tsx-d-')), out = join(mkdtempSync(join(tmpdir(), 'portal-tsx-o-')), 'o')
    mkdirSync(join(repo, 'portals'))
    writeFileSync(join(repo, 'portals', 'c.yaml'), 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: An invented commons, headline: Nothing here exists. }\nboards:\n  - kind: cards\n    heading: Organisations\n    source: { list: [{ title: Alder Group, text: "Its own words.", href: "https://alder.example/" }] }\n')
    writeFileSync(join(dist, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title><script type="module" src="/assets/i.js"></script></head><body><div id="root"></div></body></html>')
    const script = "const { buildPortalSite } = await import('./server/portal/site.ts'); const fetch = () => { throw new Error('no fetch') }; await buildPortalSite({ repo: process.env.R, name: 'c', audience: 'public', preview: true, static: true, appDist: process.env.D, out: process.env.O, fetch })"
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { cwd: ADMIN, encoding: 'utf8', env: { ...process.env, R: repo, D: dist, O: out } })
    const page = readFileSync(join(out, 'site', 'portal.html'), 'utf8')
    expect(page).toContain('<header class="portal-top">')
    expect(page).toContain('An invented commons')
    expect(page).toContain('lucide lucide-menu')
  })
  it('the invented page the Hub’s image draws in its build is one the engine draws', async () => {
    const { drawWall } = await import('@org-os/portals/page/draw')
    const page = drawWall({ name: 'invented', theme: 'plain', copy: { title: 'An invented page', headline: 'Nothing here exists.' }, boards: [] })
    expect(page).toContain('<header class="portal-top">'); expect(page).toContain('An invented page')
    expect(readFileSync(join(PACKAGES, '..', 'deploy', 'hub', 'Dockerfile'), 'utf8')).toContain("drawWall({ name: 'invented', theme: 'plain', copy: { title: 'An invented page', headline: 'Nothing here exists.' }, boards: [] })")
  })
})
