// An agent's sign-in in the installed Chrome (0.7.10): the consent page and Connected agents, at 390 and 1440, light and dark,
// for an agent whose stated name is one very long word and for one whose name is markup. The house is the local test house
// (scripts/house-agents-test.ts) on this machine, its people invented; the agent is a small server here.
//
// The walk: each page fits its width, shows the name as text and cut, and has its two answers in view of the keyboard; Yes
// and No both reach the agent, which the page's policy must let them; inside another page's frame there is nothing to
// click; the agents are listed at /connected-agents and End ends one. Shots go to app/e2e/agents/ (git-ignored).
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright-core'
import { startTestHouse } from '../../scripts/house-agents-test.ts'

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'e2e', 'agents')
rmSync(SHOTS, { recursive: true, force: true }); mkdirSync(SHOTS, { recursive: true })
const failures: string[] = []
const check = (what: string, ok: boolean, saw?: unknown) => { console.log(`${ok ? 'ok    ' : 'NOT OK'} ${what}${ok || saw === undefined ? '' : `: ${JSON.stringify(saw)}`}`); if (!ok) failures.push(what) }

const LONG = 'W'.repeat(100), MARKUP = '<img src=x onerror=alert(1)><b>Your bank</b><script>alert(2)</script>'
const got: string[] = []
const agent = createServer((q, r) => {
  got.push(q.url ?? ''); r.setHeader('content-type', 'text/html')
  const framed = new URL(q.url ?? '/', 'http://localhost').searchParams.get('frame')
  r.end(framed ? `<iframe width="800" height="700" src="${framed.replace(/&/g, '&amp;')}"></iframe>` : '<title>the agent</title><h1>The agent has its answer</h1>')
})
await new Promise<void>(ok => { agent.listen(0, '127.0.0.1', ok) })
const back = `http://localhost:${(agent.address() as AddressInfo).port}/callback`
const dir = mkdtempSync(join(tmpdir(), 'agents-walk-')), port = 21_000 + Math.floor(Math.random() * 9000)
const house = await startTestHouse({ port, dir: join(dir, 'house'), say: () => {} })
const browser = await chromium.launch({ channel: 'chrome', headless: true })

const register = async (name: string) => (await (await fetch(`${house.issuer}/agents/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: name, redirect_uris: ['http://localhost/callback'] }) })).json() as { client_id: string }).client_id
const ask = (client: string) => { const v = randomBytes(32).toString('base64url'); return { v, url: `${house.issuer}/agents/authorize?${new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: back, resource: house.resources[0]!.address, scope: 'read', state: 's', code_challenge: createHash('sha256').update(v).digest('base64url'), code_challenge_method: 'S256' })}` } }
const fits = (page: Page) => page.evaluate(() => {
  const wide = [...document.querySelectorAll('main *, .account-links *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.tagName)
  return { ok: document.documentElement.scrollWidth <= innerWidth && wide.length === 0, scroll: document.documentElement.scrollWidth, wide }
})

try {
  const agents = { long: await register(LONG), markup: await register(MARKUP) }
  for (const width of [390, 1440]) for (const scheme of ['light', 'dark'] as const) {
    const at = `${width} ${scheme}`, ctx = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme, reducedMotion: scheme === 'dark' ? 'reduce' : 'no-preference' }), page = await ctx.newPage()
    const dialogs: string[] = [], said: string[] = []; page.on('dialog', d => { dialogs.push(d.message()); void d.dismiss() }); page.on('console', m => { if (m.type() === 'error') said.push(m.text()) })
    await page.goto(`${house.people}/as/steward`)
    for (const [kind, client] of Object.entries(agents)) {
      const a = ask(client); await page.goto(`${a.url}#:~:text=Let%20it%20read`, { waitUntil: 'commit' }); const drawn = Date.now()
      const form = () => page.locator('form').evaluate(f => getComputedStyle(f).visibility), first = await form(), late = Date.now() - drawn > 700
      check(`${at}, ${kind}: the form comes a second late${scheme === 'dark' ? ', with less movement asked for too' : ''}`, first === 'hidden' || late, first)
      await page.waitForTimeout(1200); check(`${at}, ${kind}: and it comes; the page is at its top`, await form() === 'visible' && await page.evaluate(() => scrollY) === 0)
      check(`${at}, ${kind}: the consent page`, await page.locator('h1').innerText() === 'Let an AI agent read as you?')
      const shown = await page.locator('dd').first().innerText(), stated = /“(.*)”/s.exec(shown)?.[1] ?? ''
      check(`${at}, ${kind}: the name is text, cut to 40 letters`, [...stated].length === 41 && (kind === 'long' ? /^W+…$/ : /^<img src=x onerror=alert/).test(stated), shown)
      check(`${at}, ${kind}: nothing of it became part of the page`, await page.locator('main img, main script, main dd b').count() === 0 && dialogs.length === 0)
      const f = await fits(page); check(`${at}, ${kind}: it fits`, f.ok, f)
      const sizes = await page.locator('button').evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height } })); check(`${at}, ${kind}: two answers, large enough to press`, sizes.length === 2 && sizes.every(s => s.h >= 40 && s.w >= 44), sizes)
      await page.screenshot({ path: join(SHOTS, `consent-${kind}-${width}-${scheme}.png`), fullPage: true })
      if (scheme === 'dark') { got.length = 0; await page.getByRole('button', { name: 'No' }).click(); await page.waitForURL(u => u.pathname === '/callback'); check(`${at}, ${kind}: No reaches the agent`, got.some(u => u.includes('error=access_denied'))); continue }
      // By the keyboard alone, and what a screen reader is told of each stop.
      const cdp = await ctx.newCDPSession(page), { nodes } = await cdp.send('Accessibility.getFullAXTree'), told = nodes.filter(n => ['checkbox', 'button'].includes(String(n.role?.value))).map(n => `${String(n.role!.value)}: ${String(n.name?.value).trim()}`)
      check(`${at}, ${kind}: a screen reader is told of the box, in its words, and of two answers`, JSON.stringify(told) === JSON.stringify(['checkbox: I started this myself, just now.', 'button: Let it read', 'button: No']), told)
      const stop = async () => { await page.keyboard.press('Tab'); return page.evaluate(() => { const e = document.activeElement as HTMLElement; return `${(e.closest('label') ?? e).textContent?.trim()}|${getComputedStyle(e).outlineStyle}` }) }, stops = [await stop(), await stop(), await stop()]
      check(`${at}, ${kind}: the keyboard comes to the box, then to the answers, and shows where it is`, JSON.stringify(stops) === JSON.stringify(['I started this myself, just now.|solid', 'Let it read|solid', 'No|solid']), stops)
      got.length = 0; await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); check(`${at}, ${kind}: Yes without the box sends nothing`, got.length === 0 && page.url().includes('/agents/consent/'))
      await page.keyboard.press('Shift+Tab'); if (!await page.locator('input[type=checkbox]').evaluate(e => e === document.activeElement)) await page.locator('input[type=checkbox]').focus()
      await page.keyboard.press('Space'); await page.waitForTimeout(900); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.waitForURL(u => u.pathname === '/callback')
      const code = new URL(page.url()).searchParams.get('code'); check(`${at}, ${kind}: Yes reaches the agent`, code !== null && got.some(u => u.startsWith('/callback?')))
      const t = await (await fetch(`${house.issuer}/agents/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: code!, code_verifier: a.v, client_id: client, redirect_uri: back }) })).json() as { access_token?: string }
      check(`${at}, ${kind}: and it signs in`, typeof t.access_token === 'string', t)
    }
    check(`${at}: the browser found nothing to complain of`, said.filter(l => !/favicon/.test(l)).length === 0, said)

    await page.goto(`${house.issuer}/connected-agents`); const rows = page.locator('.agents-list li'); await rows.first().waitFor()
    const n = await rows.count(), f = await fits(page); check(`${at}: Connected agents fits`, f.ok, f)
    check(`${at}: it lists them in the consent page's words, with no id`, n >= 2 && (await rows.first().innerText()).includes('It says it is “') && !(await page.content()).includes('conn_') && await page.locator('.agents-list img, .agents-list b').count() === 0)
    check(`${at}: its header names it as the menu does`, (await page.locator('nav.crumbs [aria-current="page"], header').first().innerText()).includes('Connected agents'))
    check(`${at}: it says what End does not stop`, (await page.locator('.account-links').innerText()).includes('up to 15 minutes'))
    await page.screenshot({ path: join(SHOTS, `connected-agents-${width}-${scheme}.png`), fullPage: true })
    if (scheme === 'dark') { await rows.first().getByRole('button').click(); await page.waitForFunction(k => document.querySelectorAll('.agents-list li').length === k, n - 1); check(`${at}: End ends one`, true) }
    await ctx.close()
  }

  const ctx = await browser.newContext(), page = await ctx.newPage(), said: string[] = []; page.on('console', m => said.push(m.text()))
  await page.goto(`${house.people}/as/steward`); const asked = ask(agents.long); await page.goto(asked.url); await page.waitForTimeout(1200); check('by itself the page opens', await page.getByRole('button', { name: 'Let it read' }).count() === 1)
  await page.goto(`http://localhost:${new URL(back).port}/?frame=${encodeURIComponent(asked.url)}`); await page.waitForTimeout(800)
  let buttons = 0; for (const f of page.frames()) buttons += await f.locator('button').count().catch(() => 0)
  check('in another page\'s frame there is nothing to press', buttons === 0 && said.some(l => /frame/i.test(l)), said)
  await ctx.close()

  // In a small window, with an address whose ending names the yes: at the top all the same.
  { const c = await browser.newContext({ viewport: { width: 400, height: 300 } }), p = await c.newPage(); await p.goto(`${house.people}/as/steward`)
    for (const end of ['#:~:text=Let%20it%20read', '#:~:text=Say%20yes%20only', '#yes']) { await p.goto('about:blank'); await p.goto(ask(agents.long).url + end); await p.waitForTimeout(1300); const y = await p.evaluate(() => scrollY); check(`small window, ${end}: the page opens at its top`, y === 0, y) }
    await c.close() }

  // Another site opens the consent page in a second window, to bring it forward later: it keeps no hold of that window.
  for (const signed of [true, false]) {
    const c = await browser.newContext(), p = await c.newPage(), at = signed ? 'signed in' : 'signed out'; if (signed) await p.goto(`${house.people}/as/steward`)
    await p.goto(`http://127.0.0.1:${new URL(back).port}/`)
    const open = async (url: string) => { const [w] = await Promise.all([c.waitForEvent('page'), p.evaluate(u => { (globalThis as unknown as { w: Window | null }).w = window.open(u, '_blank', 'width=500,height=600') }, url)]); await w!.waitForLoadState(); await w!.waitForTimeout(1300); return w! }
    const held = () => p.evaluate(() => { const { w } = globalThis as unknown as { w: Window }; let focus = 'let'; try { w.focus() } catch { focus = 'refused' } return { closed: w.closed, focus } })
    const other = await open(`${house.people}/`); check(`${at}: of an ordinary page the site that opened it keeps hold (so this test can tell)`, !(await held()).closed && await other.evaluate(() => window.opener !== null)); await other.close()
    const w = await open(ask(agents.long).url), h = await held(); check(`${at}: of ours it does not: for it the window is closed, and ours knows no opener`, h.closed && await w.evaluate(() => window.opener === null) && !w.isClosed(), { h, url: w.url().slice(0, 60) })
    if (signed) check('and the page itself is there', await w.getByRole('button', { name: 'Let it read' }).count() === 1); await c.close()
  }

  // A page elsewhere that has the person click fast, its own button where ours will be, and sends the window here meanwhile.
  for (const where of ['button[value=yes]', 'input[type=checkbox]']) {
    const c = await browser.newContext(), p = await c.newPage(); await p.goto(`${house.people}/as/steward`); const a = ask(agents.long)
    await p.goto(a.url); await p.waitForTimeout(1100); const box = (await p.locator(where).boundingBox())!; got.length = 0
    await p.goto(`http://localhost:${new URL(back).port}/`); await p.evaluate(url => { let n = 0; document.addEventListener('click', () => { if (++n === 3) location.href = url }) }, ask(agents.long).url)
    for (let i = 0; i < 40; i++) { await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2).catch(() => {}); await p.waitForTimeout(100) }
    check(`40 fast clicks where the ${where.startsWith('b') ? 'yes' : 'box'} comes: no yes`, !got.some(u => u.includes('code=')), got); await c.close()
  }
} finally { await browser.close(); await house.close(); agent.close(); rmSync(dir, { recursive: true, force: true }) }
console.log(failures.length === 0 ? '\nEvery check holds.' : `\n${failures.length} did not hold.`)
process.exit(failures.length === 0 ? 0 : 1)
