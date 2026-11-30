// The golden paths by keyboard alone (spec §13, WCAG 2.1.1, 2.4.3), in the installed Chrome, on the seeded fixture of the
// acceptance walks (seed.mts): no mouse and no click, only keys. Each step says where focus is and what the page shows.
//
// At 1440: Home → `g n` → Enter on the seeded proposal → Tab to Approve → Enter → `g h`; ⌘K → a project → Enter → Edit
// → a field → Enter stages → `g c` → Propose → the title → ⌘↵; `g s` → `v` (Map) → Tab into the map → arrows to the Safe
// → Space (the inspector opens) → Esc (focus back on the node); ⌘K → Organization → a node → Space → "Move on the map"
// → the arrows move the node, focus on it → Esc puts it back; ⌘K → "View as Public" → Enter (the band, no write control) → Tab to Exit
// preview → Enter. At 1000: Space on a /systems row opens the inspector sheet, Esc closes it and focus is on the row
// again (E-93); the rail's overlay opened, `g n` closes it and focus is on /needs's h1 (E-94). At 1440, the network's
// portal (its model the demo's network served for /api/portal/members): Tab reaches the board's toggles (iteration 4h;
// Space presses one and lets it go), the control of the people also connected (iteration 4m; Enter opens it, Space closes it) and its plate
// (iteration 4g),
// one stop for its cards; an arrow moves to another card; Tab leaves the board for the rim radial, where Tab reaches the
// centre, then one stop for rim 1 (the bridges); → moves along it; Enter opens the node's panel with focus in it; Esc
// closes it and focus is on the node again; ↓ goes to rim 2; the centre's panel holds the people, a chip each that opens
// theirs. Last, Enter on a person's card on the board opens their panel in the radial.
//
// Usage, from packages/admin:  npm run e2e:keys
import { chromium, type Browser, type Page } from 'playwright-core'
import { startFixture } from './setup.mts'
import { GOVERNANCE, PROPOSAL_TITLE, SAFE_ID, SYSTEMS, seed, settle } from './seed.mts'
import { PINNED } from './shoot.mts'
import { PORTAL_RIM_MEMBERS } from '../../app/src/test/fixtures/house/portalRim.ts'

const fx = await startFixture({ offline: true, governance: GOVERNANCE, systems: SYSTEMS })
let browser: Browser | undefined
let steps = 0

interface Focus { tag: string; role: string; name: string; text: string; node: string; row: boolean; inDialog: string }

/** Where focus is: the element's tag, role, name (aria-label or text), its map node id, and the dialog it is in. */
const focusOf = (page: Page): Promise<Focus> => page.evaluate(() => {
  const el = (document.activeElement ?? document.body) as HTMLElement
  const dialog = el.closest('dialog')
  return {
    tag: el.tagName.toLowerCase(), role: el.getAttribute('role') ?? '', name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 120),
    text: (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 200), node: el.dataset.nodeId ?? el.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId ?? '',
    row: el.hasAttribute('data-row'), inDialog: dialog ? (dialog.getAttribute('aria-label') ?? dialog.getAttribute('aria-labelledby') ?? 'a dialog') : '',
  }
})

/** One step of the walk: what it did, then a check that throws with where focus is when it does not hold. */
async function step(page: Page, what: string, check: (f: Focus) => boolean | Promise<boolean>, timeout = 10_000) {
  steps++
  const until = Date.now() + timeout
  let f = await focusOf(page)
  while (!(await check(f))) {
    if (Date.now() > until) throw new Error(`step ${steps} (${what}): focus is on ${JSON.stringify(f)} at ${page.url()}`)
    await page.waitForTimeout(100)
    f = await focusOf(page)
  }
  console.log(`  ${steps}. ${what}`)
}

/** Presses Tab (Shift+Tab with `back`) until focus satisfies `want`, at most `max` times. */
async function tabTo(page: Page, want: (f: Focus) => boolean, what: string, max = 80, back = false) {
  for (let i = 0; i < max; i++) {
    if (want(await focusOf(page))) return
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab')
  }
  if (!want(await focusOf(page))) throw new Error(`Tab never reached ${what}; focus is on ${JSON.stringify(await focusOf(page))} at ${page.url()}`)
}

const h1 = (name: RegExp | string) => (f: Focus) => f.tag === 'h1' && (typeof name === 'string' ? f.text === name : name.test(f.text))
const keys = async (page: Page, ...ks: string[]) => { for (const k of ks) await page.keyboard.press(k) }
const path = (page: Page) => new URL(page.url()).pathname

try {
  const seeded = await seed(fx)
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const open = async (width: number) => {
    const ctx = await browser!.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...PINNED })
    await ctx.addInitScript('globalThis.__name = (f) => f') // tsx wraps named functions in __name(); the page has none
    const page = await ctx.newPage()
    page.on('dialog', d => void d.accept())
    return page
  }

  console.log('at 1440:')
  const page = await open(1440)
  await page.goto(`${fx.base}/`)
  await settle(page)

  // Home → g n → Enter on the seeded proposal → Tab to Approve → Enter → g h
  await keys(page, 'g', 'n')
  await step(page, '`g n` goes to Needs you, focus on its h1', f => path(page) === '/needs' && h1('Needs you')(f))
  await tabTo(page, f => f.text.includes(PROPOSAL_TITLE), 'the seeded proposal on Needs you')
  await page.keyboard.press('Enter')
  await step(page, 'Enter opens the proposal, focus on its h1', f => path(page) === `/governance/proposals/${seeded.proposal}` && h1(PROPOSAL_TITLE)(f))
  await tabTo(page, f => f.tag === 'button' && f.name === 'Approve', 'Approve')
  await page.keyboard.press('Enter')
  await step(page, 'Tab to Approve, Enter: approved, and the rule is met', async () =>
    (await page.getByRole('region', { name: 'Actions' }).getByText('Approved.', { exact: true }).count()) > 0, 15_000)
  await keys(page, 'g', 'h')
  await step(page, '`g h` goes Home (its board), focus on its h1', f => ['/', '/b/home'].includes(path(page)) && f.tag === 'h1')

  // ⌘K → a project → Enter → Edit → a field → Enter stages → g c → Propose → the title → ⌘↵
  await page.keyboard.press('ControlOrMeta+k')
  await step(page, '⌘K opens the palette, focus in its search', f => f.role === 'combobox')
  await page.keyboard.type('Node Onboarding')
  await page.getByRole('option', { name: /Node Onboarding Program/ }).first().waitFor()
  await page.keyboard.press('Enter')
  await step(page, 'Enter opens the project, focus on its h1', f => path(page) === '/r/project/proj-001' && h1('Node Onboarding Program')(f))
  await tabTo(page, f => f.tag === 'button' && f.name === 'Edit', 'Edit')
  await page.keyboard.press('Enter')
  // the form opens in place: focus stays where Edit was, on its Save to changes
  await step(page, 'Enter on Edit opens the form, focus on Save to changes', f => f.tag === 'button' && f.name === 'Save to changes')
  const status = page.getByLabel('Status', { exact: true })
  const onStatus = () => status.evaluate(el => el === document.activeElement)
  for (let i = 0; i < 40 && !(await onStatus()); i++) await page.keyboard.press('Tab')
  for (let i = 0; i < 80 && !(await onStatus()); i++) await page.keyboard.press('Shift+Tab')
  await step(page, 'Tab to the status field', async () => status.evaluate(el => el === document.activeElement))
  await keys(page, 'ControlOrMeta+a')
  await page.keyboard.type('archive')
  // the record page's fields are no form that Enter submits: Enter on its Save to changes stages
  await tabTo(page, f => f.tag === 'button' && f.name === 'Save to changes', 'Save to changes', 80, true)
  await page.keyboard.press('Enter')
  const tray = page.getByRole('region', { name: 'Changes' })
  await step(page, 'Enter on Save to changes stages the edit, and focus is on Edit again', async f =>
    f.tag === 'button' && f.name === 'Edit' && (await page.getByRole('group', { name: 'Fields' }).getByText('archive', { exact: true }).count()) > 0
      && (await tray.getByText(/^\d+ staged ops?$/).count()) > 0)
  await keys(page, 'g', 'c')
  await step(page, '`g c` opens the change, focus inside it', f => f.inDialog !== '')
  await tabTo(page, f => f.tag === 'button' && f.name === 'Propose', 'Propose')
  await page.keyboard.press('Enter')
  const panel = page.getByRole('complementary', { name: 'Propose' })
  await panel.waitFor()
  const title = panel.getByLabel('Title')
  for (let i = 0; i < 20 && !(await title.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press('Tab')
  await step(page, 'Propose opens its panel; Tab to the title', async () => title.evaluate(el => el === document.activeElement))
  await page.keyboard.type('Archive the onboarding program')
  await page.keyboard.press('ControlOrMeta+Enter')
  await step(page, '⌘↵ proposes: "Opened p-…"', async () => (await panel.getByRole('status').filter({ hasText: /^Opened / }).count()) > 0, 15_000)

  // g s → v (Map) → Tab into the map → arrows to the Safe → Space → Esc; Move on the map
  await keys(page, 'g', 's') // from the panel's news, where focus is
  await step(page, '`g s` is Systems, focus on its h1', f => path(page) === '/systems' && f.tag === 'h1')
  await tabTo(page, f => f.row, 'a Systems row')
  await page.keyboard.press('v')
  await step(page, '`v` turns the list to its map', async () => (await page.locator('.react-flow__node').count()) > 0)
  await tabTo(page, f => f.node !== '', 'a node of the map')
  for (let i = 0; i < 12 && (await focusOf(page)).node !== `system:${SAFE_ID}`; i++) {
    const at = (await focusOf(page)).node
    for (const k of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
      await page.keyboard.press(k)
      if ((await focusOf(page)).node !== at) break
    }
  }
  await step(page, 'the arrows walk the map to the Safe', f => f.node === `system:${SAFE_ID}`)
  await page.keyboard.press('Space')
  const inspector = page.getByRole('complementary', { name: /inspector$/ })
  await step(page, 'Space opens the inspector', async () => (await inspector.count()) > 0)
  await page.keyboard.press('Escape')
  await step(page, 'Esc closes it, focus back on the node', async f => f.node === `system:${SAFE_ID}` && (await inspector.count()) === 0)
  // the Organization map keeps its own layout, so a node there can be moved: Space → "Move on the map" → the arrows
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('Organization')
  await page.getByRole('option', { name: /^Organization/ }).first().waitFor()
  await page.keyboard.press('Enter')
  await step(page, '⌘K → Organization opens its map, focus on its h1', f => path(page) === '/b/organization' && f.tag === 'h1')
  await page.locator('.react-flow__node').first().waitFor()
  await tabTo(page, f => f.node !== '', 'a node of the Organization map')
  const moved = (await focusOf(page)).node
  await page.keyboard.press('Space')
  await inspector.waitFor()
  await tabTo(page, f => f.tag === 'button' && f.name === 'Move on the map', 'Move on the map')
  await page.keyboard.press('Enter')
  await step(page, '"Move on the map" puts focus on the node, in move mode', f => f.node === moved)
  const box = async () => page.locator(`.react-flow__node[data-id="${moved}"]`).evaluate(el => (el as HTMLElement).style.transform)
  const before = await box()
  await page.keyboard.press('ArrowRight')
  await step(page, 'an arrow moves the node one step, focus stays on it', async f => f.node === moved && (await box()) !== before)
  await page.keyboard.press('Escape')
  await step(page, 'Esc puts it back', async f => f.node === moved && (await box()) === before)

  // ⌘K → View as Public → Enter → the band, no write control → Tab to Exit preview → Enter
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type('View as Public')
  await page.getByRole('option', { name: /View as Public/ }).first().waitFor()
  await page.keyboard.press('Enter')
  await step(page, '"View as Public": the band says so', async () => (await page.locator('.band').count()) > 0)
  const writes = await page.getByRole('button', { name: /^(Edit|Apply|Propose|Save to changes|Auto-layout|Reset layout)$/ }).count()
  if (writes > 0) throw new Error(`previewing as Public, ${writes} write control(s) are drawn`)
  await tabTo(page, f => f.tag === 'button' && f.name === 'Exit preview', 'Exit preview')
  await page.keyboard.press('Enter')
  await step(page, 'Exit preview ends it, and focus is on the View as control', async f => (await page.locator('.band').count()) === 0 && /View as/.test(f.name + f.text))
  await page.context().close()

  console.log('at 1000:')
  const narrow = await open(1000)
  await narrow.goto(`${fx.base}/systems`)
  await settle(narrow)
  await tabTo(narrow, f => f.row, 'a Systems row')
  const row = (await focusOf(narrow)).text
  await narrow.keyboard.press('Space')
  const sheet = narrow.locator('dialog.insp-sheet')
  await step(narrow, 'Space on a row opens the inspector as a sheet (E-93)', async () => (await sheet.evaluate(d => (d as HTMLDialogElement).open).catch(() => false)) === true)
  await narrow.keyboard.press('Escape')
  await step(narrow, 'Esc closes the sheet first, and focus is on the row again', async f => f.row && f.text === row && (await narrow.locator('dialog.insp-sheet[open]').count()) === 0)
  await tabTo(narrow, f => f.tag === 'button' && /^Expand sidebar$/.test(f.name), 'Expand sidebar', 80, true)
  await narrow.keyboard.press('Enter')
  await step(narrow, 'the rail opens its overlay', async () => (await narrow.locator('[data-overlay]').count()) > 0)
  await keys(narrow, 'g', 'n')
  await step(narrow, '`g n` closes the overlay and focus is on /needs\'s h1 (E-94)', async f => path(narrow) === '/needs' && h1('Needs you')(f) && (await narrow.locator('[data-overlay]').count()) === 0)
  // the network's portal: one tab stop per rim, arrows along it, Enter into a panel, Esc back to the node
  const net = await open(1440)
  await net.route('**/api/portal/members', r => r.fulfill({ json: PORTAL_RIM_MEMBERS }))
  await net.goto(`${fx.base}/portal?view=members`)
  await net.locator('#network button.rim-node').first().waitFor()
  await net.locator('.portal-plate .react-flow__node').first().waitFor()
  const onBoard = () => net.evaluate(() => document.activeElement?.closest('.portal-plate') !== null && document.activeElement?.hasAttribute('data-node-id') === true)
  const boardCard = () => net.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.nodeId ?? '')
  // the board's toggles (iteration 4h): Tab reaches the first, off; Space presses it, and its cards join the board
  const pressed = () => net.evaluate(() => document.activeElement?.getAttribute('aria-pressed') ?? '')
  await tabTo(net, f => f.tag === 'button' && f.text === 'Docs & artifacts', 'the board\'s first toggle')
  await step(net, 'Tab reaches the board\'s first toggle, "Docs & artifacts", not pressed', async () => (await pressed()) === 'false')
  await net.keyboard.press('Space')
  await step(net, 'Space presses it: aria-pressed, and the documents\' cards are on the board', async () => (await pressed()) === 'true'
    && (await net.locator('.portal-plate [data-node-id^="docs/"]').count()) > 0)
  await net.keyboard.press('Space')
  await step(net, 'Space again lets it go: the documents\' cards leave the board', async () => (await pressed()) === 'false'
    && (await net.locator('.portal-plate [data-node-id^="docs/"]').count()) === 0)
  // the people also connected (iteration 4m: every home is open; only their card closes): its control is a button of its
  // own, Enter opens it into their frame, Space closes it
  await tabTo(net, f => f.tag === 'button' && /^The people also connected/.test(f.name), 'the control of the "Also connected" card')
  const expanded = () => net.evaluate(() => document.activeElement?.getAttribute('aria-expanded') ?? '')
  await step(net, 'Tab reaches the control of the "Also connected" card: aria-expanded false, their cards not on the board', async () => (await expanded()) === 'false'
    && (await net.locator('.portal-plate [data-node-id="person-8"]').count()) === 0)
  await net.keyboard.press('Enter')
  await step(net, 'Enter opens it: aria-expanded true, their cards are on the board, and focus stays on the control', async () => (await expanded()) === 'true'
    && (await net.locator('.portal-plate [data-node-id="person-8"]').count()) === 1)
  await net.keyboard.press('Space')
  await step(net, 'Space closes it again: their cards leave the board', async () => (await expanded()) === 'false'
    && (await net.locator('.portal-plate [data-node-id="person-8"]').count()) === 0)
  await tabTo(net, f => f.tag === 'a' && f.node !== '', 'a card on the board')
  await step(net, 'Tab reaches the board\'s plate, on one of its cards (a link)', onBoard)
  const first = await boardCard()
  const stops = await net.evaluate(() => [...document.querySelectorAll('.portal-plate [data-node-id]')].filter(el => (el as HTMLElement).tabIndex === 0).length)
  if (stops !== 1) throw new Error(`the board has ${stops} tab stops among its cards, not one`)
  await net.keyboard.press('ArrowDown')
  await step(net, 'an arrow moves to another card on the board', async () => (await onBoard()) && (await boardCard()) !== first)
  const rimNode = (f: Focus) => f.tag === 'button' && f.text.length > 0
  await tabTo(net, f => rimNode(f) && /The centre/.test(f.text), 'the rim radial\'s centre')
  await step(net, 'Tab reaches the centre of the network', f => /Reeds Hearthold Commons/.test(f.text))
  await net.keyboard.press('Tab')
  await step(net, 'the next Tab is rim 1\'s one stop: Reeds Cooperations', f => /^Reeds Cooperations/.test(f.text))
  await net.keyboard.press('ArrowRight')
  // the next bridge along the rim (iteration 4n: rim 1 is the part_of parent, its people, the joint fundraising and the
  // container proposed for it)
  await step(net, '→ moves along rim 1 to the next bridge: People of the RHC', f => /^People of the RHC/.test(f.text))
  const bridge = await net.evaluate(() => (document.activeElement as HTMLElement).dataset.rimNode!)
  await net.keyboard.press('Enter')
  // the people's pill opens in place (4o): a pill per person inside it, focus on the first; no panel under the stage
  await step(net, 'Enter opens the people\'s pill in place, and focus is on its first person', async () => net.evaluate(() =>
    document.activeElement?.closest('.rim-pill-open') !== null && document.activeElement?.classList.contains('portal-pill') === true
    && document.querySelectorAll('.rim-panel:not([hidden])').length === 0))
  await step(net, 'a person\'s pill, focused, lights only their lines', async () => net.evaluate(() => {
    const on = [...document.querySelectorAll('#network path.hedge.is-person.is-on')].length
    const dim = [...document.querySelectorAll('#network path.hedge.is-person.is-dim')].length
    return on > 0 && dim > 0
  }))
  const firstPerson = await net.evaluate(() => (document.activeElement as HTMLElement).dataset.person!)
  await net.keyboard.press('ArrowRight')
  await step(net, '→ moves to the next person\'s pill', async () => net.evaluate(p => (document.activeElement as HTMLElement | null)?.dataset.person !== p
    && document.activeElement?.closest('.rim-pill-open') !== null, firstPerson))
  await net.keyboard.press('Escape')
  await step(net, 'Esc closes it and focus is on the bridge again', async () => (await net.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.rimNode ?? '')) === bridge
    && (await net.locator('#network .rim-pill-open:not([hidden])').count()) === 0)
  await net.keyboard.press('ArrowDown')
  await step(net, '↓ goes to rim 2', async () => net.evaluate(() => document.activeElement?.closest('[role="group"]')?.getAttribute('aria-label') === 'Rim 2, it reaches'))
  // the centre's panel holds the people: a chip each, Enter opens their panel, Esc gives focus back to the centre
  await net.locator('#network button.rim-centre').focus()
  await net.keyboard.press('Enter')
  await step(net, 'Enter on the centre opens its panel, and focus is in it', async () => net.evaluate(() => document.activeElement?.classList.contains('rim-panel') === true && !(document.activeElement as HTMLElement).hidden))
  await net.locator('.rim-panel:not([hidden]) .rim-group[aria-label="People"] button.portal-pill').first().focus()
  await step(net, 'a chip of the centre\'s people takes focus', async () => net.evaluate(() => document.activeElement?.classList.contains('portal-pill') === true))
  await net.keyboard.press('Enter')
  await step(net, 'Enter opens their panel, and focus is in it', async () => net.evaluate(() => document.activeElement?.id === 'rim-panel-person-1'))
  await net.keyboard.press('Escape')
  await step(net, 'Esc closes it and focus is on the centre again', async () => (await net.evaluate(() => document.activeElement?.classList.contains('rim-centre') === true))
    && (await net.locator('.rim-panel:not([hidden])').count()) === 0)
  // back on the board: Enter on a person's card follows it to their panel in the radial, opened
  await net.locator('.portal-plate [data-node-id="people/also"]').locator('xpath=..').locator('.hnode-fold').click()
  await net.locator('.portal-plate a[data-node-id="person-8"]').waitFor()
  await net.locator('.portal-plate a[data-node-id="person-8"]').focus()
  await step(net, 'a person\'s card on the board takes focus', async () => (await boardCard()) === 'person-8')
  await net.keyboard.press('Enter')
  await step(net, 'Enter on it opens their panel in the radial', async () => net.evaluate(() => location.hash === '#rim-panel-person-8' && (document.getElementById('rim-panel-person-8') as HTMLElement | null)?.hidden === false))
  console.log(`keyboard walk: ok, ${steps} steps`)
} finally {
  await browser?.close()
  await fx.stop()
}
