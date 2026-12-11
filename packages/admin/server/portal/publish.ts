/** `portal publish`: build the site, deploy it to the Pages project, check from outside that the login holds, and only
 *  then print the link. A deploy that leaves a path open is reported as failed, never as ready. No secret is ever
 *  logged: the login comes from the environment and goes only into an `Authorization` header. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Audience, PortalConfig, PublishTarget } from './config.ts'
import { readPortalConfig } from './config.ts'
import { buildPortalSite } from './site.ts'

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

  const built = await buildPortalSite({ repo: opts.repo, config, audience, appDist: opts.appDist, out, ...(opts.now ? { now: opts.now } : {}) })
  assertNotPreview(built)
  assertNotPreview(JSON.parse(readFileSync(join(out, 'site', 'api', 'portal.json'), 'utf8')) as { preview?: boolean }) // the built model itself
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

  const user = deps.env.PORTAL_SHARE_USER
  const pass = deps.env.PORTAL_SHARE_PASS
  const withLogin = audience === 'members' && !!user && !!pass
  if (audience === 'members' && !withLogin) deps.log('login check left to you: set PORTAL_SHARE_USER and PORTAL_SHARE_PASS to run it')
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
    for (const host of open) deps.log(`the members' data may be open at ${host} right now: take this deployment down in the Cloudflare Pages dashboard (Deployments → … → Delete) or roll back to the last good one`)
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
