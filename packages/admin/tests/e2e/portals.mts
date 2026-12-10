// The screen for making a portal, clicked through in the installed Chrome on a throwaway instance (spec 2026-11-29 §7, P3): at 1280 and
// 390, and once by keyboard alone. Nothing is fetched from anywhere else, nothing leaves, and the repository is as it was at the end
// but for what the tray was given. Usage, from packages/admin, the app built:  npx tsx tests/e2e/portals.mts <pictures dir>
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { startFixture } from './setup.mts'

const dir = resolve(process.argv[2] ?? '.'); mkdirSync(dir, { recursive: true })
const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const index = mkdtempSync(join(tmpdir(), 'portals-e2e-ix-')), rec = JSON.stringify({ collection: 'xyz.example.kb.resource', records: ['How seeds are kept', 'What a seed bank is'].map((title, i) => ({ uri: `at://${A}/n/${i}`, did: A, value: { title, domain: 'seeds', public_use: 'ok-with-caveat', createdAt: '2026-11-20T00:00:00Z' } })) })
mkdirSync(join(index, 'records')); writeFileSync(join(index, 'records', 'n.json'), rec); writeFileSync(join(index, 'snapshot.json'), JSON.stringify({ readAt: new Date().toISOString(), accounts: [{ name: 'Alder', did: A }], files: { 'records/n.json': createHash('sha256').update(rec).digest('hex') } }))
process.env.ORG_OS_NETWORK_INDEX = index; delete process.env.ORG_OS_NETWORK_LEAVE_OFF
const fx = await startFixture({ offline: true }), repo = fx.repo
mkdirSync(join(repo, 'portals'), { recursive: true }); mkdirSync(join(repo, 'private'), { recursive: true })
writeFileSync(join(repo, 'portals', 'seeds.yaml'), '# ours\nportal: 2\nstarter: library\ntheme: linen\ncopy: { title: Seed Library, headline: "What we know of seeds." }\nboards:\n  - { kind: runs, heading: What it runs on, source: { list: [{ title: org-os, text: "Our files." }] } }\n  - { kind: joining, source: { list: [{ title: "Write to us", href: "https://seed.example/write" }] } }\n')
writeFileSync(join(repo, 'portals', 'net.yaml'), 'portal: 2\nstarter: network\ntheme: atlas\ncopy: { title: A network, headline: "What groups know." }\nleave_off: "https://seed.example/leave"\nboards:\n  - { kind: collections, way: Read the collections, source: { index: { subjects: 3, limit: 4 } } }\n  - { kind: joining, source: { list: [{ title: One }] } }\n')
writeFileSync(join(repo, 'kms.yaml'), 'portal: { people: private/people.yaml }\n'); writeFileSync(join(repo, 'private', 'people.yaml'), 'people:\n  - { handle: zed-h, title: Zed Quillon, full_name: Zed Quillon, consent_status: unasked, roles: [] }\n')
// a group's portal files are committed, as any governed file is: the tray answers a file git does not hold as ungoverned
execFileSync('git', ['add', 'portals'], { cwd: repo }); execFileSync('git', ['commit', '-qm', 'fixture: two portals'], { cwd: repo })
const tree = () => { const out: string[] = []; const walk = (d: string) => { for (const f of readdirSync(d).sort()) { if (f === '.git') continue; const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else out.push(`${p} ${createHash('sha256').update(readFileSync(p)).digest('hex')}`) } }; walk(repo); return out.join('\n') }
const before = tree(); let n = 0; const errors: string[] = [], away: string[] = []
const ok = (what: string, yes: unknown) => { n++; if (!yes) throw new Error(`step ${n}: ${what}`); console.log(`  ${n}. ${what}`) }
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const open = async (w: number) => { const p = await browser.newPage({ viewport: { width: w, height: 900 }, acceptDownloads: true }); p.on('console', m => { if (m.type() === 'error' && !/\b4\d\d\b/.test(m.text())) errors.push(m.text().slice(0, 200)) }); p.on('pageerror', e => errors.push(String(e).slice(0, 200))); p.on('request', q => { if (!q.url().startsWith(fx.base) && !/^(data|blob|about):/.test(q.url())) away.push(q.url()) }); return p }
const shot = (p: Page, name: string) => p.screenshot({ path: join(dir, `${name}.png`), fullPage: true })
const sideways = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
try {
  for (const w of [1280, 390]) {
    const p = await open(w), say = (s: string) => `${w}: ${s}`
    await p.goto(`${fx.base}/portals`); await p.getByRole('link', { name: 'Change seeds' }).click(); await p.getByRole('region', { name: 'Look' }).waitFor()
    ok(say('opened from the list'), p.url().endsWith('/portals/seeds'))
    const frame = p.frameLocator('iframe.ps-frame'); await frame.getByRole('heading', { level: 1 }).waitFor(); ok(say('the page as it would be is drawn beside, in its own theme'), (await frame.locator('html').getAttribute('data-wall')) === 'linen')
    ok(say('a file’s comments are said to be lost before the first save'), await p.getByText('The comments in the file are not kept').first().isVisible())
    await shot(p, `${w}-1-opened`); ok(say('nothing scrolls sideways'), (await sideways(p)) <= 0); const dot = (await p.getByRole('radio', { name: 'Linen' }).boundingBox())!; ok(say('a choice of theme is drawn as a choice'), dot.width <= 28 && dot.height <= 28)
    await p.getByLabel('Headline', { exact: true }).fill('A shelf of seeds.'); await p.getByRole('radio', { name: 'Meadow' }).check(); await p.getByRole('button', { name: 'Move Joining up' }).click()
    ok(say('the board moved, and focus went with it'), (await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'Move Joining down')
    ok(say('a change not drawn yet is said'), await p.getByText('Something changed since this was drawn.').first().isVisible())
    await p.getByRole('button', { name: 'See it again' }).click(); await frame.getByText('A shelf of seeds.').waitFor(); ok(say('drawn again, from what is typed'), (await frame.locator('html').getAttribute('data-wall')) === 'meadow')
    ok(say('its boards in the new order'), (await frame.locator('h2').allTextContents()).filter(t => /Joining|runs on/.test(t)).join('|').startsWith('Joining')); await shot(p, `${w}-2-changed`)
    await p.getByLabel('Headline', { exact: true }).fill('A talk with Zed Quillon'); await p.getByRole('button', { name: 'See it again' }).click(); await p.getByText('take the name out').first().waitFor()
    ok(say('a name of the people file stops it, and the page before is not shown'), (await p.locator('iframe.ps-frame').count()) === 0); ok(say('the name is not said back'), !(await p.getByText('take the name out').first().textContent())!.includes('Quillon'))
    await p.getByLabel('Headline', { exact: true }).fill('A shelf of seeds.'); await p.getByLabel('Words set apart').fill('not there'); await p.getByRole('button', { name: 'Save' }).click(); await p.getByText('must be words the headline has').first().waitFor()
    ok(say('a refusal is beside the field it is about'), await p.locator('dd', { has: p.getByLabel('Words set apart') }).getByText('must be words').isVisible()); await shot(p, `${w}-3-refused`)
    await p.getByLabel('Words set apart').fill('of seeds.'); ok(say('what will change is listed'), /headline/i.test((await p.getByRole('list', { name: 'What will change' }).textContent()) ?? ''))
    await p.getByRole('button', { name: 'Save' }).click(); const answer = p.getByText(/is staged in your change|is not a governed file/).first(); await answer.waitFor(); const said = (await answer.textContent())!
    console.log(`     the tray: ${said.slice(0, 110)}`); ok(say('Save stages the file in the tray: a portal\'s file is a governed one (a publication)'), /is staged in your change/.test(said) && !/is not a governed file/.test(said)); await shot(p, `${w}-4-saved`)
    await p.getByRole('button', { name: 'Build' }).waitFor(); const dl = p.waitForEvent('download'); await p.getByRole('button', { name: 'Build' }).click(); await p.getByRole('link', { name: 'Download the zip' }).click(); const z = await (await dl).path()
    const out = mkdtempSync(join(tmpdir(), 'portals-e2e-')); execFileSync('unzip', ['-q', z, '-d', out]); ok(say('built, and the zip holds the page as it is saved'), readFileSync(join(out, 'index.html'), 'utf8').includes('What we know of seeds.')); ok(say('and what a host needs'), readdirSync(out).includes('.nojekyll')); await shot(p, `${w}-5-built`)
    const q = await browser.newPage({ viewport: { width: w, height: 900 } }); await q.goto(`file://${join(out, 'index.html')}`); ok(say('the folder opens as it is, by a double press, with all its style'), await q.evaluate(() => [...document.querySelectorAll('link[rel=stylesheet]')].every(l => (l as HTMLLinkElement).sheet !== null) && [...document.querySelectorAll('svg')].every(s => s.getBoundingClientRect().width < 200))); ok(say('no line of it lies on another'), await q.evaluate(() => [...document.querySelectorAll('.wall-board')].every(b => { const f = b.querySelector('.wall-from')?.getBoundingClientRect(), h = b.querySelector('.wall-board-h')!.getBoundingClientRect(); return !f || f.top >= h.bottom || f.bottom <= h.bottom - 1 }))); await q.screenshot({ path: join(dir, `${w}-6-from-the-zip.png`), fullPage: true }); await q.close()
    await p.goto(`${fx.base}/portals/net`); await p.getByRole('region', { name: 'Being left off' }).waitFor(); const there = p.getByRole('button', { name: 'Start the list' })
    if (w === 1280) { ok(say('a page that reads groups can’t be built without the list'), await p.getByRole('button', { name: 'Build' }).isDisabled()); await shot(p, `${w}-7-no-list`); await there.click(); await p.getByText('0 on the list').first().waitFor(); ok(say('the list is started by an act'), true)
      const f2 = p.frameLocator('iframe.ps-frame'); await f2.getByText('How seeds are kept').first().waitFor(); ok(say('the collections have their notes'), true); await shot(p, `${w}-8-network`)
      await p.getByLabel('Account or address').fill(A); await p.getByRole('button', { name: 'Leave it off' }).click(); await p.getByText('1 on the list').first().waitFor(); ok(say('one is left off, and is said nowhere'), !(await p.content()).includes(A)); await p.getByRole('button', { name: 'See it again' }).click(); await p.waitForFunction(() => !(document.querySelector('iframe') as HTMLIFrameElement | null)?.srcdoc.includes('How seeds are kept')); ok(say('and is off the page at once'), true)
      await p.getByLabel('Account or address').fill(A); await p.getByRole('button', { name: 'Take it off the list' }).click(); await p.getByText('0 on the list').first().waitFor(); ok(say('and back'), true) }
    await p.goto(`${fx.base}/api/walls/net/preview`); const about = (await p.getByRole('button', { name: /^About this note: How seeds are kept/ }).first().boundingBox())!; ok(say('what opens a note’s card is the size of its words'), about.width < 140); await p.getByRole('button', { name: /^About this note: How seeds are kept/ }).first().click(); const card = p.locator('.wall-card:popover-open'); await card.waitFor(); ok(say('a note’s card opens, with no script'), (await card.textContent())!.includes('read from the network index')); await p.screenshot({ path: join(dir, `${w}-9-card.png`) })
    const box = (await card.boundingBox())!; ok(say('it is whole on the screen'), box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= 900); await p.keyboard.press('Escape'); ok(say('Esc closes it'), (await p.locator('.wall-card:popover-open').count()) === 0); ok(say('and focus is back on what opened it'), /^About this note/.test((await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))) ?? '')); ok(say('the wall does not scroll sideways'), (await sideways(p)) <= 0)
    await p.close()
  }
  // New portal, from the list (draft 008: it was refused while portals/ was no governed file)
  { const p = await open(1280); await p.goto(`${fx.base}/portals`); const sec = p.getByRole('region', { name: 'New portal' }); await sec.waitFor()
    await sec.getByLabel('Name', { exact: true }).fill('garden'); await p.getByRole('button', { name: 'Stage the new portal' }).click()
    const answer = p.getByText(/is staged in your change|is not a governed file|already there/).first(); await answer.waitFor(); const said = (await answer.textContent())!
    console.log(`     new portal: ${said.slice(0, 110)}`); ok('New portal stages portals/garden.yaml in the tray', /portals\/garden\.yaml is staged in your change/.test(said)); await shot(p, 'new-portal'); await p.close() }
  // by keyboard alone
  const p = await open(1280), focus = () => p.evaluate(() => { const e = document.activeElement as HTMLElement | null; return `${e?.getAttribute('aria-label') ?? (e as HTMLInputElement)?.labels?.[0]?.textContent ?? ''} ${e?.textContent ?? ''}`.trim() })
  const tab = async (want: RegExp, max = 220) => { for (let i = 0; i < max; i++) { if (want.test(await focus())) return; await p.keyboard.press('Tab') } throw new Error(`keyboard: never reached ${want}; on "${await focus()}"`) }
  await p.goto(`${fx.base}/portals/seeds`); await p.getByRole('region', { name: 'Look' }).waitFor(); await tab(/^Headline/); await p.keyboard.press('ControlOrMeta+A'); await p.keyboard.type('By keyboard.'); ok('keyboard: the headline', (await p.getByLabel('Headline', { exact: true }).inputValue()) === 'By keyboard.')
  await tab(/^Move Joining up/); await p.keyboard.press('Enter'); ok('keyboard: a board moved, focus kept', /^Move Joining/.test(await focus())); await tab(/^Take out What it runs on/); await p.keyboard.press('Enter'); ok('keyboard: one taken out', await p.getByText('is taken out').first().isVisible()); await tab(/^See it again/); await p.keyboard.press('Enter'); await p.frameLocator('iframe.ps-frame').getByText('By keyboard.').waitFor(); ok('keyboard: seen', true)
  await tab(/^Save/); await p.keyboard.press('Enter'); const kb = p.getByText(/is staged in your change|is not a governed file/).first(); await kb.waitFor(); ok('keyboard: saved, staged in the tray', /is staged in your change/.test((await kb.textContent()) ?? '')); await tab(/^Build/); await p.keyboard.press('Enter'); await p.getByText('Download the zip').first().waitFor(); ok('keyboard: built', true); await shot(p, 'keyboard')
  ok('no error on any page', errors.length === 0 || (console.log(errors.join('\n')), false)); ok('nothing was asked of any other place', away.length === 0 || (console.log(away.join('\n')), false)); ok('the repository is as it was', tree() === before)
  console.log(`${n} steps ok`)
} finally { await browser.close(); await fx.stop() }
