import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildPortalSite } from '../../server/portal/site.ts'
import { parseWallConfig } from '@org-os/portals/shape'
import { checkDraft, openDraft } from '../../server/portal/v2/screen.ts'
import { wallText } from '@org-os/portals/write'
import { mkdtempSync } from './made.ts'

/** A public wall shown by a link before it is published (3 Dec 2026, ship-portals Q2–Q4): never indexed, one line at its foot
 *  in the file's own words saying where a group asks to be left off.
 *  Every name and address is invented. */
const URL_ = 'https://forge.example/commons/issues/new'
const WORDS = 'To be left off, or to change how your group is described: open an issue on the commons repository, or say so on the call.'
const LINK = 'open an issue on the commons repository'
const HEAD = 'portal: 2\nstarter: network\ntheme: plain\ncopy: { title: A commons, eyebrow: "A preview, not published", headline: H. }\n'
const BOARDS = 'boards:\n  - kind: cards\n    heading: Organisations\n    source: { list: [{ title: Alder Group, text: "Its own words.", href: "https://alder.example/" }] }\n'
const LEAVE = `leave_off: "${URL_}"\n`
const WORDED = `${LEAVE}leave_off_words: { text: "${WORDS}", link: "${LINK}" }\n`

const offline = (() => { throw new Error('no fetch') }) as unknown as typeof fetch
const dist = () => { const d = mkdtempSync(join(tmpdir(), 'portal-pl-d-')); writeFileSync(join(d, 'index.html'), '<!doctype html><html lang="en"><head><title>x</title><script type="module" src="/assets/i.js"></script></head><body><div id="root"></div></body></html>'); return d }
function repo(file: string) { const r = mkdtempSync(join(tmpdir(), 'portal-pl-r-')); mkdirSync(join(r, 'portals')); writeFileSync(join(r, 'portals', 'c.yaml'), file); return r }
const build = async (file: string, o: { preview?: boolean; static?: boolean; audience?: 'public' | 'members' } = {}) => {
  const out = join(mkdtempSync(join(tmpdir(), 'portal-pl-o-')), 'o')
  await buildPortalSite({ repo: repo(file), name: 'c', audience: o.audience ?? 'public', preview: o.preview ?? true, ...(o.static ? { static: true } : {}), appDist: dist(), out, fetch: offline })
  return out
}
const page = (out: string) => readFileSync(join(out, 'site', 'portal.html'), 'utf8').replace(/<!-- -->/g, '')

describe('a public wall shown by a link before it is published', () => {
  it('is never indexed: its page says so, and so do its robots file and its headers', async () => {
    const out = await build(HEAD + BOARDS)
    expect(page(out)).toContain('<meta name="robots" content="noindex, nofollow" />')
    expect(readFileSync(join(out, 'site', 'robots.txt'), 'utf8')).toBe('User-agent: *\nDisallow: /\n')
    expect(readFileSync(join(out, 'site', '_headers'), 'utf8')).toMatch(/X-Robots-Tag: noindex, nofollow/)
  })

  it('the file may say in its own words where a group asks to be left off: the link is the words it names, once', () => {
    const c = parseWallConfig(HEAD + WORDED + BOARDS, 'c')
    expect(c.leaveOffWords).toEqual({ text: WORDS, link: LINK })
    const bad = (top: string, why: string) => expect(() => parseWallConfig(HEAD + top + BOARDS, 'c'), top).toThrow(why)
    bad(`leave_off_words: { text: "${WORDS}", link: "${LINK}" }\n`, 'leave_off_words needs leave_off')
    bad(`${LEAVE}leave_off_words: { text: "${WORDS}", link: "an issue elsewhere" }\n`, 'must be words its text has, once')
    bad(`${LEAVE}leave_off_words: { text: "say so, or say so", link: "say so" }\n`, 'must be words its text has, once')
    bad(`${LEAVE}leave_off_words: { text: "${WORDS}" }\n`, 'leave_off_words.link')
    bad(`${LEAVE}leave_off_words: { text: "${WORDS}", link: "${LINK}", mail: "x" }\n`, 'leave_off_words')
  })

  it('what the file says of it is written back into the file as it was', () => {
    const c = parseWallConfig(HEAD + WORDED + BOARDS, 'c')
    expect(parseWallConfig(wallText(c), 'c')).toEqual(c)
  })

  it('the Hub\'s screen keeps them on a save, and does not change them: they are changed in the file', () => {
    const r = repo(HEAD + WORDED + BOARDS), d = openDraft(r, 'c')
    expect(parseWallConfig(checkDraft(r, 'c', d.wall).text, 'c').leaveOffWords).toEqual({ text: WORDS, link: LINK })
    const { leaveOffWords: _w, ...without } = d.wall as typeof d.wall & { leaveOffWords?: unknown }
    expect(() => checkDraft(r, 'c', without)).toThrow('changed in the file, not on this screen')
    expect(() => checkDraft(r, 'c', { ...d.wall, leaveOffWords: { text: 'Ask here.', link: 'here' } })).toThrow('changed in the file, not on this screen')
  })

  it('a page in its own words shows the line, the link on the words named, even when no group on it was read from a source', async () => {
    const html = page(await build(HEAD + WORDED + BOARDS))
    expect(html).toContain(`<p class="wall-leave">To be left off, or to change how your group is described: <a href="${URL_}">${LINK}</a>, or say so on the call.</p>`)
    expect(html).not.toContain('Ask to be left off this page.')
  })

  it('a page with no words of its own shows the engine\'s, wherever its file gives the address; with no address there is no line (0.5.0)', async () => {
    const html = page(await build(HEAD + LEAVE + BOARDS))
    expect(html).toContain('wall-leave'); expect(html).toContain(`href="${URL_}"`)
    expect(page(await build(HEAD + BOARDS))).not.toContain('wall-leave')
  })

})
