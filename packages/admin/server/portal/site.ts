/** `portal build`: the portal as a static site a Pages project serves. The model is built for one audience, cleaned and
 *  checked (`sanitise`), and only then is anything written: a refused model leaves no files. The site is `out/site/`
 *  (every static file) with `out/functions/` beside it, because `wrangler pages deploy site` compiles Functions from
 *  `./functions` in its working directory, not from inside the directory it uploads. */
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { buildPortalModel } from './build.ts'
import type { Audience, PortalConfig } from './config.ts'
import { middlewareSource } from './middleware.ts'
import { peoplePath, readPeople } from './people.ts'
import { sanitise, type CleanStats } from './sanitise.ts'

const HEADERS = {
  members: '/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n',
  public: '/*\n  Referrer-Policy: no-referrer\n',
}
const ROBOTS = { members: 'User-agent: *\nDisallow: /\n', public: 'User-agent: *\nAllow: /\n' }

function listFiles(dir: string, rel = ''): string[] {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => {
    const next = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() ? listFiles(dir, next) : [next]
  })
}

export function assembleSite(opts: { json: string; audience: Audience; appDist: string; out: string; realm: string }): string[] {
  const { json, audience, appDist, out, realm } = opts
  if (!existsSync(join(appDist, 'index.html'))) throw new Error('the app is not built: run `npm run build` in packages/admin')
  if (existsSync(out) && readdirSync(out).length > 0) throw new Error(`the out dir is not empty: ${out}`)
  const put = (rel: string, text: string) => { mkdirSync(dirname(join(out, rel)), { recursive: true }); writeFileSync(join(out, rel), text) }
  mkdirSync(out, { recursive: true })
  mkdirSync(join(out, 'site'), { recursive: true })
  cpSync(join(appDist, 'index.html'), join(out, 'site', 'portal.html'))
  if (existsSync(join(appDist, 'assets'))) cpSync(join(appDist, 'assets'), join(out, 'site', 'assets'), { recursive: true })
  put('site/api/portal.json', json)
  put('site/_headers', HEADERS[audience])
  put('site/robots.txt', ROBOTS[audience])
  put('functions/_middleware.js', middlewareSource({ audience, realm }))
  return listFiles(out).sort()
}

export async function buildPortalSite(opts: { repo: string; name?: string; config?: PortalConfig; audience: Audience; appDist: string; out: string; now?: string }): Promise<{ out: string; files: string[]; stats: CleanStats; config: PortalConfig | null }> {
  const { repo, audience } = opts
  const portal = opts.config ?? opts.name
  const model = await buildPortalModel(repo, { view: audience, ...(opts.now ? { now: opts.now } : {}), ...(portal !== undefined ? { portal } : {}) })
  if (!model) throw new Error('this instance has no portal to build (no kms canon with the network-map pack)')
  // the handle check reads the file the builder read; one kms.yaml names but that is not there is no check at all
  const people = peoplePath(repo)
  if (people !== undefined && !existsSync(join(repo, people))) {
    throw new Error('the people file named in kms.yaml (portal.people) is missing: the handle check cannot run')
  }
  const { json, stats } = sanitise(model, readPeople(repo, people))
  const realm = `${model.org.name} portal${audience === 'members' ? ' (members preview)' : ''}`
  const files = assembleSite({ json, audience, appDist: opts.appDist, out: opts.out, realm })
  return { out: opts.out, files, stats, config: typeof portal === 'object' ? portal : null }
}
