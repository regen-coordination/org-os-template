// Axe (L4-R3; WCAG 2.2 AA, spec §13), in the installed Chrome, on the seeded fixture of the acceptance walks (seed.mts):
// every route of §14.1 and every drawn /parts group, at 1440 and 390, light and dark. axe-core is injected from
// node_modules (no network) and run with the tags wcag2a, wcag2aa, wcag21a, wcag21aa and wcag22aa; any violation fails,
// naming its rule, the route, the width, the theme and each target.
//
// Then the live region with a modal open (E-92): `showModal()` makes everything outside the dialog inert, so a sentence
// said through the page's one polite region must still reach the accessibility tree. With each modal open — the
// inspector sheet at 1000, the Changes tray's panel, a confirm dialog, the palette — a sentence is said, and Chrome's
// own accessibility tree (CDP Accessibility.getFullAXTree) must hold it in a live region that is not ignored. The
// wizard's own status line (WizardFrame, role=status) is read the same way. Whether a screen reader speaks it is the
// operator's check (VoiceOver/NVDA, §8 of the execution brief).
//
// Then the network's portal (iteration 4c, the rim radial): /portal with the demo's network as its model (the rim
// fixture, served for /api/portal and /api/portal/members), the members' preview and the public view, at rest and with
// the centre's, a person's, joint fundraising's and a network's panel open (a row of it opened), at each width and theme.
// The board's plate above the radial (iteration 4g) is in every run, drawn (its toggles off, its homes open, iteration 4m;
// the people also connected in their one card); once more with every toggle on (iteration 4h) and once more with the
// people also connected opened from their card (iteration 4j); and once more with a person's card on it pointed at, its
// links shown.
//
// Usage, from packages/admin:  npm run e2e:a11y           (every route and group)
//                              npm run e2e:a11y -- --only /systems,/parts/rows
import { chromium, type Browser, type Page } from 'playwright-core'
import { createRequire } from 'node:module'
import { GROUPS } from '../../app/src/parts/groups/list.ts'
import { startFixture } from './setup.mts'
import { acceptanceRoutes, GOVERNANCE, SYSTEMS, seed, settle, viewAsPublic, type AcceptanceRoute } from './seed.mts'
import { PINNED, THEMES, WIDTHS } from './shoot.mts'
import { PORTAL_RIM_MEMBERS, PORTAL_RIM_PUBLIC } from '../../app/src/test/fixtures/house/portalRim.ts'

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const args = process.argv.slice(2)
const at = args.indexOf('--only')
const only = at >= 0 ? new Set((args[at + 1] ?? '').split(',').filter(Boolean)) : null

interface Violation { id: string; impact: string | null; help: string; nodes: { target: string[] }[] }

const fx = await startFixture({ offline: true, governance: GOVERNANCE, systems: SYSTEMS })
const problems: string[] = []
let browser: Browser | undefined
let runs = 0

async function axe(page: Page): Promise<Violation[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE })
  return page.evaluate(async tags => {
    const r = await (window as unknown as { axe: { run(c: unknown, o: unknown): Promise<{ violations: Violation[] }> } }).axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] })
    return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map(n => ({ target: n.target })) }))
  }, TAGS)
}

/** The texts Chrome's accessibility tree holds in live regions that are not ignored (inert content is ignored). */
async function liveTexts(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page)
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree') as { nodes: { nodeId: string; ignored: boolean; parentId?: string; name?: { value?: string }; properties?: { name: string; value: { value?: unknown } }[]; childIds?: string[]; role?: { value?: string } }[] }
    const byId = new Map(nodes.map(n => [n.nodeId, n]))
    const live = (n: typeof nodes[number]) => n.properties?.some(p => p.name === 'live' && p.value.value !== 'off')
    const out: string[] = []
    for (const n of nodes) {
      if (n.ignored || !(n.role?.value === 'StaticText' || n.role?.value === 'text')) continue
      // a text counts when an ancestor that is not ignored is a live region
      for (let p = n.parentId ? byId.get(n.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) {
        if (p.ignored) break
        if (live(p)) { out.push(String(n.name?.value ?? '')); break }
      }
    }
    return out
  } finally { await cdp.detach() }
}

/** Says `text` through the page's one live region, as `announce()` does, and finds it in the accessibility tree. */
async function heard(page: Page, text: string): Promise<boolean> {
  await page.evaluate(t => window.dispatchEvent(new CustomEvent('org-os-announce', { detail: t })), text)
  await page.waitForTimeout(200)
  return (await liveTexts(page)).some(t => t.includes(text))
}

const label = (r: AcceptanceRoute | string) => typeof r === 'string' ? r : `${r.path}${r.preview ? ` (as ${r.preview})` : ''}`

try {
  const seeded = await seed(fx)
  const all: (AcceptanceRoute | string)[] = [...await acceptanceRoutes(fx.base, seeded), '/parts', ...GROUPS.filter(g => g.drawn).map(g => `/parts/${g.id}`)]
  const visits = all.filter(r => !only || only.has(typeof r === 'string' ? r : r.path) || (typeof r !== 'string' && only.has(r.slug)))
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  for (const width of WIDTHS) {
    for (const theme of THEMES) {
      const ctx = await browser.newContext({ viewport: { width, height: width >= 1200 ? 900 : 844 }, colorScheme: theme, reducedMotion: 'reduce', ...PINNED })
      await ctx.addInitScript('globalThis.__name = (f) => f') // tsx wraps named functions in __name(); the page has none
      const page = await ctx.newPage()
      for (const r of visits) {
        const path = typeof r === 'string' ? r : r.path
        try {
          await page.goto(`${fx.base}${path}`)
          await settle(page)
          if (typeof r !== 'string' && r.preview === 'public') await viewAsPublic(page)
          await page.waitForTimeout(150)
        } catch (err) { problems.push(`${label(r)} ${width} ${theme}: did not draw: ${(err as Error).message.split('\n')[0]}`); continue }
        runs++
        for (const v of await axe(page)) problems.push(`${v.id} (${v.impact}) on ${label(r)} at ${width} ${theme}: ${v.help} — ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
      }
      await ctx.close()
    }
  }

  // the network's portal, the rim radial with its panels
  if (!only || only.has('/portal')) {
    // the panels opened in turn (iteration 4k): the centre, a person (a chip of the centre's panel), the bridges, a network
    // it reaches; a project the fundraising is with (members only: in public nobody confirmed brings it)
    const PANELS = ['Reeds Hearthold Commons', 'Nia', 'People of the RHC', 'Joint fundraising', 'Reeds Cooperations', 'Reach Guild', 'Willow']
    for (const width of WIDTHS) {
      for (const theme of THEMES) {
        const ctx = await browser.newContext({ viewport: { width, height: width >= 1200 ? 900 : 844 }, colorScheme: theme, reducedMotion: 'reduce', ...PINNED })
        await ctx.addInitScript('globalThis.__name = (f) => f')
        await ctx.route('**/api/portal/members', r => r.fulfill({ json: PORTAL_RIM_MEMBERS }))
        await ctx.route('**/api/portal', r => r.fulfill({ json: PORTAL_RIM_PUBLIC }))
        const page = await ctx.newPage()
        for (const [view, path] of [['members', '/portal?view=members'], ['public', '/portal']] as const) {
          const where = `the network's portal (${view})`
          try {
            await page.goto(`${fx.base}${path}`)
            await page.locator('#network button.rim-node').first().waitFor()
            // the board's plate, drawn (not its still lists)
            await page.locator('.portal-plate .react-flow__node').first().waitFor()
            await page.waitForTimeout(200)
          } catch (err) { problems.push(`${where} ${width} ${theme}: did not draw: ${(err as Error).message.split('\n')[0]}`); continue }
          // a person's card on the board pointed at: their links drawn and labelled
          const lu = page.locator('.portal-plate .react-flow__node[data-id="person-1"]')
          if (!(await lu.count())) problems.push(`${where} ${width} ${theme}: no person card on the board`)
          else {
            await lu.scrollIntoViewIfNeeded()
            await lu.hover()
            await page.waitForTimeout(100)
            runs++
            for (const v of await axe(page)) problems.push(`${v.id} (${v.impact}) on ${where} with a person's card pointed at on the board at ${width} ${theme}: ${v.help} — ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
            await page.mouse.move(0, 0)
          }
          // every toggle of the board on (iteration 4h): its secondary groups drawn; then off again for the panels
          const toggles = page.locator('.portal-plate .portal-plate-show button[aria-pressed]')
          const n = await toggles.count()
          if (n !== 3) problems.push(`${where} ${width} ${theme}: ${n} toggles on the board, not 3`)
          // the board at rest (iteration 4m): every home open, no control on it; the people also connected one card (members),
          // a button on it with aria-expanded
          const closed = page.locator('.portal-plate .hnode-fold[aria-expanded="false"]')
          if (view === 'members' && (await closed.count()) !== 1) problems.push(`${where} ${width} ${theme}: ${await closed.count()} closed cards on the board at rest, not 1 ("Also connected")`)
          runs++
          for (const v of await axe(page)) problems.push(`${v.id} (${v.impact}) on ${where} with the board at rest at ${width} ${theme}: ${v.help} — ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
          for (let i = 0; i < n; i++) await toggles.nth(i).click()
          await page.locator('.portal-plate [data-node-id^="docs/"]').first().waitFor().catch(() => problems.push(`${where} ${width} ${theme}: toggles on, no document card`))
          await page.waitForTimeout(150)
          runs++
          for (const v of await axe(page)) problems.push(`${v.id} (${v.impact}) on ${where} with every board toggle on at ${width} ${theme}: ${v.help} — ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
          // the people also connected opened, then closed again
          for (let left = await closed.count(); left > 0; left = await closed.count()) {
            await closed.first().click()
            await page.waitForFunction(k => document.querySelectorAll('.portal-plate .hnode-fold[aria-expanded="false"]').length === k - 1, left, { timeout: 5000 }).catch(() => problems.push(`${where} ${width} ${theme}: a fold did not open`))
            if (problems.length > 200) break
          }
          await page.waitForTimeout(150)
          runs++
          for (const v of await axe(page)) problems.push(`${v.id} (${v.impact}) on ${where} with the people also connected open and every board toggle on at ${width} ${theme}: ${v.help} — ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
          const opened = page.locator('.portal-plate .hnode-fold[aria-expanded="true"]')
          for (let left = await opened.count(); left > 0; left = await opened.count()) {
            await opened.first().click()
            await page.waitForFunction(k => document.querySelectorAll('.portal-plate .hnode-fold[aria-expanded="true"]').length === k - 1, left, { timeout: 5000 }).catch(() => problems.push(`${where} ${width} ${theme}: a fold did not close`))
            if (problems.length > 200) break
          }
          for (let i = 0; i < n; i++) await toggles.nth(i).click()
          await page.waitForTimeout(100)
          // a node of the radial pointed at (iteration 4k): its ties and what they reach lit, the quiet line drawn
          const reach = page.locator('#network button.rim-node', { has: page.locator('.hnode-n', { hasText: /^Reach Guild$/ }) })
          if (!(await reach.count())) problems.push(`${where} ${width} ${theme}: no Reach Guild on the radial`)
          else {
            await reach.scrollIntoViewIfNeeded()
            await reach.hover()
            await page.waitForTimeout(100)
            runs++
            for (const v of await axe(page)) problems.push(`${v.id} (${v.impact}) on ${where} with Reach Guild pointed at on the radial at ${width} ${theme}: ${v.help} — ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
            await page.mouse.move(0, 0)
          }
          for (const open of ['', ...PANELS]) {
            if (open) {
              // a person's panel opens from the centre's: its chip
              const person = open === 'Nia'
              if (person) {
                await page.locator('#network button.rim-centre').click()
                await page.locator('.rim-panel:not([hidden])').waitFor()
              }
              const button = person
                ? page.locator('.rim-panel:not([hidden]) .rim-group[aria-label="People"] button.portal-pill', { hasText: /^Nia/ })
                : page.locator('#network button.rim-node', { has: page.locator('.hnode-n', { hasText: new RegExp(`^${open}$`) }) })
              // a panel the run names must be there to open: a renamed fixture fails here, not silently (Willow is not in public)
              if (!(await button.count())) { if (!(open === 'Willow' && view === 'public')) problems.push(`${where} ${width} ${theme}: no node "${open}" to open`); continue }
              await button.click()
              // the people's pill on the arc opens in place (4o), a pill per person inside; on a narrow stage, its panel
              const inPlace = open === 'People of the RHC' && (await page.locator('#network .rim-pill-open').count()) > 0
              await page.locator(inPlace ? '#network .rim-pill-open:not([hidden])' : '.rim-panel:not([hidden])').waitFor()
              const row = page.locator('.rim-panel:not([hidden]) details.portal-prow:not([open]) > summary').first()
              if (await row.count()) await row.click()
              // the pointer off the rows it landed on (a hovered row is mid-fade for the length of the transition)
              await page.mouse.move(0, 0)
              await page.waitForTimeout(300)
              // the people's pill opened (4o; on a narrow stage its panel, 4n): a person's pill focused, only their lines lit,
              // their name on them
              if (open === 'People of the RHC') {
                await page.locator(inPlace ? '#network .rim-pill-open button.portal-pill' : '.rim-panel:not([hidden]) .rim-group[aria-label="People"] button.portal-pill').first().focus()
                await page.waitForTimeout(100)
              }
            }
            runs++
            for (const v of await axe(page)) problems.push(`${v.id} (${v.impact}) on ${where}${open ? ` with ${open} open` : ''} at ${width} ${theme}: ${v.help} — ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
            if (open) { await page.keyboard.press('Escape'); await page.waitForTimeout(50) }
          }
        }
        await ctx.close()
      }
    }
  }

  if (!only) {
    // the live region with each modal open (E-92)
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, colorScheme: 'light', reducedMotion: 'reduce', ...PINNED })
    const page = await ctx.newPage()
    const modal = async (what: string, open: () => Promise<void>) => {
      await open()
      const n = await page.evaluate(() => [...document.querySelectorAll('dialog')].filter(d => d.matches(':modal')).length)
      if (n === 0) { problems.push(`live region: ${what} did not open as a modal dialog`); return }
      runs++
      if (!(await heard(page, `Said while ${what} is open.`))) problems.push(`live region: with ${what} open, a sentence said through the live region is not in the accessibility tree (the page outside the dialog is inert)`)
      await page.keyboard.press('Escape')
    }
    await page.goto(`${fx.base}/systems`); await settle(page)
    if (!(await heard(page, 'Said with no dialog open.'))) problems.push('live region: with no dialog open, a sentence said is not in the accessibility tree')
    await modal('the inspector sheet', async () => {
      await page.locator('[data-row]').first().focus()
      await page.keyboard.press('Space')
      await page.getByRole('dialog').first().waitFor()
    })
    await modal('the palette', async () => {
      await page.keyboard.press('ControlOrMeta+k')
      await page.getByRole('dialog', { name: 'Command palette' }).waitFor()
    })
    // axe with ⌘K open (walk 2026-11-04, L4c-fix 6: its scrolling list was not a focusable region)
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByRole('dialog', { name: 'Command palette' }).waitFor()
    runs++
    for (const v of await axe(page)) problems.push(`${v.id} (${v.impact}) with the palette open: ${v.help} — ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`)
    await page.keyboard.press('Escape')
    await modal('the key map', async () => {
      await page.keyboard.press('?')
      await page.getByRole('dialog', { name: 'Keys' }).waitFor()
    })
    await page.goto(`${fx.base}/r/project/${encodeURIComponent(seeded.project)}`); await settle(page)
    await modal("the Changes tray's panel", async () => {
      await page.getByRole('region', { name: 'Changes' }).getByRole('button', { name: 'Review' }).click()
      await page.getByRole('group', { name: 'Your change' }).waitFor()
    })
    await page.goto(`${fx.base}/governance/proposals`); await settle(page)
    // The Sync button is disabled by design here (the fixture has no remote: syncShare says so), so the step opens
    // the confirm this page does offer — the tray's Discard all — waiting for it to be enabled, not assuming it is.
    await modal('a confirm dialog (Discard all)', async () => {
      await page.getByRole('region', { name: 'Changes' }).getByRole('button', { name: 'Review' }).click()
      await page.getByRole('dialog', { name: 'Your change' }).waitFor()
      const discard = page.getByRole('button', { name: 'Discard all' })
      await discard.waitFor()
      await page.waitForFunction(() => [...document.querySelectorAll('button')]
        .some(b => b.textContent?.trim() === 'Discard all' && !(b as HTMLButtonElement).disabled))
      await discard.click()
      await page.getByRole('dialog', { name: /^Discard \d+ staged op/ }).waitFor()
    })
    // the wizard's own status line (WizardFrame) is in the tree beside the page's one region
    await page.goto(`${fx.base}/wizards/open-instance`); await settle(page)
    const status = await page.locator('.wiz-body [role="status"]').textContent()
    runs++
    if (!status) problems.push('live region: the wizard\'s status line is empty')
    else if (!(await liveTexts(page)).some(t => t.includes(status))) problems.push(`live region: the wizard's status line "${status}" is not in the accessibility tree`)
    await ctx.close()
  }
} finally {
  await browser?.close()
  await fx.stop()
}
if (problems.length) {
  console.error(`a11y: ${problems.length} problem(s) in ${runs} runs\n${problems.map(p => `  - ${p}`).join('\n')}`)
  process.exit(1)
}
console.log(`a11y: 0 violations in ${runs} runs (axe ${TAGS.join(' ')}; the live region with each modal open)`)
