/** `portal publish`: build the site, deploy it to the Pages project, check from outside that the login holds, and only
 *  then print the link. A deploy that leaves a path open is reported as failed, never as ready. No secret is ever
 *  logged: the login comes from the environment and goes only into an `Authorization` header. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Audience, PortalConfig, PublishTarget } from './config.ts'
import { readPortalConfig } from './config.ts'
import { MEMBERS_MODULE } from './middleware.ts'
import { builtSite, buildPortalSite } from './site.ts'
import { notTextLine } from '@org-os/portals/site'

export interface PublishDeps {
  deploy: (dir: string, target: PublishTarget) => Promise<{ deploymentUrl: string }>
  fetch: typeof fetch
  env: Record<string, string | undefined>
  log: (line: string) => void
}
export interface CheckResult { url: string; login: boolean; want: number[]; got: number | null; ok: boolean }

export function checkPaths(audience: Audience, assetPath: string): { path: string; want: { without: number[]; with?: number[] } }[] {
  if (audience === 'members') {
    const row = (path: string, redirect = false) => ({ path, want: { without: [401], with: [redirect ? 302 : 200] } })
    return [row('/', true), row('/portal', true), row('/portal?view=members'), row('/api/portal'), row('/api/portal/members'), row('/robots.txt'), row(assetPath)]
  }
  return [
    { path: '/', want: { without: [302] } }, { path: '/portal', want: { without: [200] } }, { path: '/api/portal', want: { without: [200] } },
    { path: '/robots.txt', want: { without: [200] } }, { path: assetPath, want: { without: [200] } }, { path: '/api/portal/members', want: { without: [404] } },
  ]
}

const MIN_PASS = 16
/** Every string of a model that says something, and is not the group's own name (its look may carry that). */
const wordsOf = (v: unknown, skip: Set<string>): string[] => (typeof v === 'string' ? (v.length > 11 && !skip.has(v) && !v.startsWith('/') && !/^\d{4}-\d{2}/.test(v) ? [v] : []) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(x => wordsOf(x, skip)) : [])
const filesIn = (dir: string, rel = ''): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => { const p = rel ? `${rel}/${e.name}` : e.name; return e.isDirectory() ? filesIn(dir, p) : [p] })
const asModule = (text: string) => `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`

/** The lock of a members' build, tried here before anything is sent: nothing private in the static folder, nothing that
 *  could stand in the Function's place, and the Function itself asked as a stranger and as a member. Throws unless all of
 *  it is as it must be. What it found is never repeated. */
export async function tryLock(out: string, appDist?: string): Promise<void> {
  const no = (why: string): never => { throw new Error(`the lock of this members' build does not hold (${why}): nothing was sent`) }
  const site = join(out, 'site'), fn = join(out, 'functions', '_middleware.js'), module = join(out, MEMBERS_MODULE)
  if (!existsSync(fn) || !existsSync(module)) no('there is none')
  if (readdirSync(join(out, 'functions')).some(f => f !== '_middleware.js')) no('another Function is beside it')
  for (const f of ['portal.html', 'api', '_routes.json', '_worker.js', '_redirects']) if (existsSync(join(site, f))) no(`${f} is in the static folder`)
  const { page, model } = builtSite(out), parsed = JSON.parse(model) as { org?: { name?: string }; copy?: { title?: string } }
  const words = [...new Set(wordsOf(parsed, new Set([parsed.org?.name, parsed.copy?.title].filter((x): x is string => !!x))))], files = filesIn(site)
  const escaped = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')
  for (const f of files) {
    // the app's own files are the same for everyone: what is byte for byte one of them is nobody's
    const bytes = readFileSync(join(site, f)), own = appDist === undefined ? undefined : join(appDist, f)
    if (own !== undefined && existsSync(own) && bytes.equals(readFileSync(own))) continue
    const text = bytes.toString('utf8')
    if (text.includes(page) || words.some(w => [w, JSON.stringify(w).slice(1, -1), escaped(w)].some(s => text.includes(s)))) no('a static file holds what only members may read')
  }
  let onRequest: (c: object) => Promise<Response>
  try {
    const src = readFileSync(fn, 'utf8').replace(`'../${MEMBERS_MODULE}'`, `'${asModule(readFileSync(module, 'utf8'))}'`)
    onRequest = ((await import(/* @vite-ignore */ asModule(src))) as { onRequest: typeof onRequest }).onRequest
    if (typeof onRequest !== 'function') no('it does not run')
  } catch { return no('it does not run') }
  const USER = 'lock-user', PASS = 'lock-pass-'.padEnd(MIN_PASS + 8, 'x'), basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`
  const ask = async (path: string, auth: string | undefined, env: object, method = 'GET') => {
    const statics = async () => new Response('a static file')
    const r = await onRequest({ request: new Request(`https://lock.invalid${path}`, { method, headers: auth ? { authorization: auth } : {} }), env: { ...env, ASSETS: { fetch: statics } }, next: statics })
    return { status: r.status, text: method === 'HEAD' ? '' : await r.text() }
  }
  const secrets = { SHARE_USER: USER, SHARE_PASS: PASS }, paths = ['/', '/portal', '/portal/', '/portal?view=members', '/portal.html', '/api/portal', '/api/portal/', '/api/portal.json', '/api/portal/members', `/${MEMBERS_MODULE}`, '/functions/_middleware.js', '/robots.txt', '/nothing', ...files.map(f => `/${f}`)]
  const strangers: [string | undefined, object][] = [[undefined, secrets], [basic(USER, 'x'.repeat(MIN_PASS + 4)), secrets], [basic('other', PASS), secrets], [basic(USER, ''), secrets], ['Basic !!!', secrets], [basic(USER, PASS), {}], [basic(USER, PASS), { SHARE_USER: USER }], [basic('', ''), { SHARE_USER: '', SHARE_PASS: '' }], [basic(USER, 'x'.repeat(MIN_PASS - 1)), { SHARE_USER: USER, SHARE_PASS: 'x'.repeat(MIN_PASS - 1) }]]
  try {
    for (const path of paths) for (const [auth, env] of strangers) for (const method of ['GET', 'HEAD', 'POST']) { const r = await ask(path, auth, env, method); if (r.status !== 401 || r.text.includes('a static file') || words.some(w => r.text.includes(w))) no('a stranger is let in') }
    const asMember = async (path: string) => ask(path, basic(USER, PASS), secrets)
    const [p, m, a] = [await asMember('/portal?view=members'), await asMember('/api/portal/members'), await asMember('/api/portal')]
    if (p.status !== 200 || p.text !== page || [m, a].some(x => x.status !== 200 || x.text !== model)) no('a member is not let in')
  } catch (e) { if (e instanceof Error && e.message.startsWith('the lock')) throw e; no('it does not run') }
}

/** A preview is never published: refuses a model, a site or options that say `preview: true`. */
export function assertNotPreview(what: { preview?: boolean }): void {
  if (what.preview === true) throw new Error('a preview is never published: it is the public shape with unconfirmed entries, for looking at only')
}

export async function publishPortal(
  opts: { repo: string; name?: string; config?: PortalConfig; audience: Audience; preview?: boolean; dryRun: boolean; appDist: string; out: string; now?: string },
  deps: PublishDeps,
): Promise<{ ok: boolean; link: string; checks: CheckResult[] }> {
  assertNotPreview(opts)
  const { audience, out } = opts
  if (!opts.config && !opts.name) throw new Error('publish needs a portal: its name (portals/<name>.yaml) or a config file (--config <file>)')
  const config = opts.config ?? readPortalConfig(opts.repo, opts.name!)
  if (!config.audiences[audience].publish) throw new Error(`the ${config.name} portal does not publish its ${audience} view (set audiences.${audience}.publish)`)
  const target = config.publish
  if (!target) throw new Error(`the ${config.name} portal has no publish: block (host, project, branch, url)`)

  // a members' view is never sent without the login that checks it: the result would say ok of a lock nobody tried
  const user = deps.env.PORTAL_SHARE_USER ?? '', pass = deps.env.PORTAL_SHARE_PASS ?? ''
  if (audience === 'members' && !opts.dryRun && (user === '' || pass.length < MIN_PASS)) throw new Error(`a members' view is sent only with the login that checks it: set PORTAL_SHARE_USER and PORTAL_SHARE_PASS (the secrets of the project, at least ${MIN_PASS} characters). Nothing was sent`)

  const built = await buildPortalSite({ repo: opts.repo, config, audience, appDist: opts.appDist, out, ...(opts.now ? { now: opts.now } : {}) })
  assertNotPreview(built)
  // what the names check did not read, not being text, is said on this path too (0.4.1, item 4)
  const unread = notTextLine(built.notText)
  if (unread) deps.log(unread)
  // a picture the group keeps that the cleaner cannot take apart is not carried: said by its file name (0.4.8)
  for (const line of built.warnings) if (/ is not carried: /.test(line)) deps.log(line)
  assertNotPreview(JSON.parse(builtSite(out).model) as { preview?: boolean }) // the built model itself
  if (audience === 'members') await tryLock(out, opts.appDist)
  const assetFile = readdirSync(join(out, 'site', 'assets')).sort()[0]
  const assetPath = `/assets/${assetFile}`
  const paths = checkPaths(audience, assetPath)
  const link = `${target.url.replace(/\/$/, '')}${audience === 'members' ? '/portal?view=members' : '/portal'}`
  // the out dir holds the cleaned model (for the members, every entry): it stays on disk until the operator deletes it
  const builtAt = `the built site is at ${out} (delete it when done)`

  if (opts.dryRun) {
    deps.log(`dry run: would deploy ${out} to Cloudflare Pages project ${target.project} (branch ${target.branch})`)
    for (const c of paths) deps.log(`dry run: would check ${c.path}: ${c.want.without.join(', ')} without login${c.want.with ? `, ${c.want.with.join(', ')} with login` : ''}`)
    deps.log(`dry run: the link would be ${link}`)
    deps.log(builtAt)
    return { ok: true, link, checks: [] }
  }

  const { deploymentUrl } = await deps.deploy(out, target)
  deps.log(`deployed: ${deploymentUrl}`)

  const withLogin = audience === 'members'
  const authorization = withLogin ? `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}` : ''

  const checks: CheckResult[] = []
  const hosts = [...new Set([deploymentUrl, target.url].map(u => u.replace(/\/$/, '')))]
  for (const host of hosts) {
    for (const c of paths) {
      for (const login of [false, true]) {
        const want = login ? c.want.with : c.want.without
        if (!want || (login && !withLogin)) continue
        const url = `${host}${c.path}`
        let got: number | null = null
        try { got = (await deps.fetch(url, { redirect: 'manual', ...(login ? { headers: { Authorization: authorization } } : {}) })).status } catch { got = null }
        checks.push({ url, login, want, got, ok: got !== null && want.includes(got) })
      }
    }
  }

  const failed = checks.filter(c => !c.ok)
  deps.log(builtAt)
  if (failed.length === 0) {
    deps.log(`published: ${link}`)
    return { ok: true, link, checks }
  }
  deps.log('deployed, but these checks failed:')
  for (const c of failed) deps.log(`${c.url} (${c.login ? 'login' : 'no login'}): got ${c.got ?? 'no answer'}, want ${c.want.join(', ')}`)
  // a members' path that does not refuse a stranger may be serving every entry to anyone, now: say what to do at once
  if (audience === 'members') {
    const open = hosts.filter(h => failed.some(c => !c.login && c.url.startsWith(`${h}/`)))
    for (const host of open) deps.log(`the members' data may be open at ${host} right now: roll back to the last good deployment in the Cloudflare Pages dashboard, or delete the project (the latest deployment of a branch cannot be deleted alone); look at the secrets of the project (SHARE_USER, SHARE_PASS) and set Settings → Runtime → Fail closed before sending it again`)
  }
  deps.log('ok: false')
  return { ok: false, link, checks }
}

/** Runs `npx wrangler pages deploy site` with the out dir as its working directory (Functions are compiled from
 *  `./functions` there). No credential is passed: wrangler uses its own login or `CLOUDFLARE_API_TOKEN`. */
export function wranglerDeploy(run: (cmd: string, args: string[], opts: { cwd: string }) => Promise<{ stdout: string }>): PublishDeps['deploy'] {
  return async (dir, target) => {
    const { stdout } = await run('npx', ['wrangler', 'pages', 'deploy', 'site', '--project-name', target.project, '--branch', target.branch, '--commit-dirty=true'], { cwd: dir })
    // only a pages.dev host: the login check sends the Basic header to this address
    const m = /https:\/\/[A-Za-z0-9.-]+\.pages\.dev(?![A-Za-z0-9-]|\.[A-Za-z0-9])/.exec(stdout)
    if (!m) throw new Error('wrangler finished but printed no deployment URL')
    return { deploymentUrl: m[0] }
  }
}
