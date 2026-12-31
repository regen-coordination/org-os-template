/** A page with its own look (0.5.0, `theme: own`): the markup and hooks a sheet may rely on (the contract in the README), a
 *  page for every item, every link of the site leading to a file the build wrote, and what is held back staying back. */
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { built, FILE, id, NOTES, type Rec } from './ownLibrary.ts'
import { mkdtempSync } from './made.ts'

const main = (h: string) => /<main id="main">([\s\S]*)<\/main>/.exec(h)![1]!
const item = (n: number) => `item-${id(n)}.html`
const notes = (f: (l: [string, Rec, Rec?][]) => void) => { const l = structuredClone(NOTES); f(l); return l }

describe('the contract: the markup a sheet may rely on', () => {
  it('the front page', async () => {
    const h = (await built()).read('index.html')
    expect(h).toMatch(/<html lang="en" dir="ltr" data-look="own" data-page="front">/)
    expect(h.match(/rel="stylesheet"/g)).toHaveLength(1)
    expect(h).toMatch(/<link rel="stylesheet" href="assets\/look\.css\?v=[0-9a-f]{10}" \/>/)
    expect(h).not.toMatch(/<script|style=|<!-- -->/)
    expect(/<body>([\s\S]*)<main/.exec(h)![1]!.trim()).toBe('<a class="skip" href="#main">Skip to the page</a><header class="bar"><div class="bar-in"><a class="name" href="index.html">Tidepool</a><nav><a href="index.html#exploring">Exploring</a><a href="index.html#library">Library</a></nav></div></header>')
    expect(main(h)).toBe('<h1 class="opening">I keep notes on <a class="phrase" data-subject="funding" href="subject-funding.html">funding what we share</a> and <a class="phrase" data-subject="making" href="subject-making.html">making things</a>.</h1>'
      + '<p class="lead">One person&#x27;s library.</p>'
      + '<section class="pane" id="exploring" data-board="cards"><div class="pane-head"><h2 class="pane-title">Exploring</h2><p class="pane-lead">What I am at.</p></div><ul class="entries"><li class="entry"><h3 class="title"><a href="https://elsewhere.example/">Kiln club</a></h3><p class="text">Who fires when?</p></li><li class="entry"><h3 class="title">Seed swap</h3></li></ul></section>'
      + '<section class="pane" id="library" data-board="library"><div class="pane-head"><h2 class="pane-title">Library</h2><p class="pane-lead">All of it.</p><p class="count">3 cards and 2 links</p></div><ul class="wall">'
      + `<li class="item" data-kind="card" data-subjects="making"><ul class="marks"><li class="mark" data-subject="making">Making things</li></ul><h3 class="title"><a href="${item(2)}">Seed rooms</a></h3><p class="text">A room for seed.</p><p class="said">Reviewed 12 Dec 2026.</p></li>`
      + `<li class="item" data-kind="card" data-subjects="funding making"><ul class="marks"><li class="mark" data-subject="funding">Funding what we share</li><li class="mark" data-subject="making">Making things</li></ul><h3 class="title"><a href="${item(1)}">Shared kilns</a></h3><p class="text">A kiln that many potters pay for and none owns.</p><p class="said">Drafted with AI, reviewed by me, 10 Dec 2026.</p></li>`
      + `<li class="item" data-kind="card" data-subjects="funding"><ul class="marks"><li class="mark" data-subject="funding">Funding what we share</li></ul><h3 class="title"><a href="${item(3)}">Tool libraries lend most in spring</a></h3><p class="text">They lend most in spring.</p><p class="caveat">One town only.</p><p class="said">Reviewed 1 Dec 2026.</p></li>`
      + `<li class="item" data-kind="link" data-subjects="making" data-title="long"><ul class="marks"><li class="mark" data-subject="making">Making things</li></ul><h3 class="title"><a href="${item(4)}">How to look after an orchard that belongs to everybody in the valley</a></h3><p class="site"><a href="https://www.orchards.example/guide">orchards.example</a></p><p class="said">Reviewed 11 Dec 2026.</p></li>`
      + `<li class="item" data-kind="link" data-subjects=""><h3 class="title"><a href="${item(5)}">A list of orchards</a></h3><p class="site"><a href="https://orchards.example/list">orchards.example</a></p><p class="said">unreviewed</p></li>`
      + '</ul></section>')
    expect(/<\/main>([\s\S]*)<\/body>/.exec(h)![1]!.trim()).toBe('<footer class="foot"><p class="leave-off">Is your group here and would rather not be? <a href="https://tidepool.example/ask">Ask to be left off this page.</a></p></footer>')
  })
  it('a subject\'s page: the same wall, narrowed', async () => {
    const h = (await built()).read('subject-funding.html')
    expect(h).toMatch(/<html lang="en" dir="ltr" data-look="own" data-page="subject" data-subject="funding">/)
    expect(h).toContain('<title>Funding what we share · Tidepool</title>')
    expect(main(h)).toMatch(/^<p class="opening">I keep notes on <a class="phrase" data-subject="funding" href="subject-funding\.html" aria-current="page">funding what we share<\/a> and <a class="phrase" data-subject="making" href="subject-making\.html">/)
    expect(main(h)).toContain('<section class="pane" id="library" data-board="library"><div class="pane-head"><h1 class="pane-title">Funding what we share</h1><p class="pane-lead">Ways to pay.</p><p class="count">2 cards</p><p class="more"><a href="index.html#library">Show everything</a></p></div>')
    expect([...main(h).matchAll(/<h3 class="title"><a href="([^"]+)"/g)].map(m => m[1])).toEqual([item(1), item(3)])
    expect(main(h)).not.toContain('Exploring')
  })
  it('an item\'s page: its text whole, its parts, its sources, its state', async () => {
    const b = await built(), h = b.read(item(1))
    expect(h).toMatch(/data-look="own" data-page="item" data-kind="card" data-subjects="funding making">/)
    expect(h).toContain('<title>Shared kilns · Tidepool</title>')
    expect(main(h)).toBe('<article class="piece" data-kind="card" data-subjects="funding making"><p class="back"><a href="index.html#library">Library</a></p>'
      + '<ul class="marks"><li class="mark" data-subject="funding"><a href="subject-funding.html">Funding what we share</a></li><li class="mark" data-subject="making"><a href="subject-making.html">Making things</a></li></ul>'
      + '<h1 class="title">Shared kilns</h1><p class="kind">Card</p>'
      + '<div class="body"><p>A kiln that many potters pay for and none owns.</p><p>It works while somebody keeps the calendar:</p><ul><li>one person books</li><li>one person cleans</li></ul><p>See <a href="https://kilns.example/how-it-works">https://kilns.example/how-it-works</a> for the long story.</p></div>'
      + '<section class="part" data-part="known_tensions"><h2>What goes wrong</h2><ul><li>Whoever cleans gets tired.</li><li>The bill comes in winter.</li></ul></section>'
      + '<section class="part" data-part="sources"><h2>Sources</h2><ul><li><a class="source" href="https://kilns.example/how-it-works">kilns.example/how-it-works</a></li><li>A visit in 2025, <a class="source" href="https://visits.example/notes/">visits.example/notes</a></li></ul></section>'
      + '<p class="said">Drafted with AI, reviewed by me, 10 Dec 2026.</p></article>')
    const l = main(b.read(item(4)))
    expect(l).toContain('<p class="kind">Link</p><p class="site"><a href="https://www.orchards.example/guide">orchards.example</a></p><div class="body"><p>A guide, step by step.</p></div>')
    const c = main(b.read(item(3)))
    expect(c).toContain('<div class="body"><p>They lend most in spring.</p></div><p class="caveat">One town only.</p><section class="part" data-part="evidence"><h2>Evidence</h2><p>Counted over two years.</p></section>')
  })
  it('the first subject shown leads, where the entry\'s first is held back', async () => { expect((await built()).read(item(3))).toContain('data-subjects="funding"') })
  it('a preview says so on every page', async () => {
    const b = await built({ preview: true })
    for (const p of b.paths.filter(p => p.endsWith('.html'))) { expect(b.read(p), p).toMatch(/<\/a><p class="preview">A preview/); expect(b.read(p)).toContain('noindex') }
  })
})

describe('the words of the page', () => {
  const opening = async (n: number) => /<h1 class="opening">([\s\S]*?)<\/h1>/.exec((await built({ notes: [0, 1, 2].slice(0, n).map(i => ['encyclopedia-entry', { ...NOTES[1]![1], id: id(i + 1), domain: ['funding', 'making', 'empty'][i] }]) as [string, Rec][] })).read('index.html'))![1]!.replace(/<[^>]+>/g, '')
  it('the sentence, with one subject, two, three', async () => {
    expect(await opening(1)).toBe('I keep notes on funding what we share.')
    expect(await opening(2)).toBe('I keep notes on funding what we share and making things.')
    expect(await opening(3)).toBe('I keep notes on funding what we share, making things, and Nothing here yet.')
  })
  it('with none to show, the headline', async () => { expect((await built({ notes: [['encyclopedia-entry', { ...NOTES[1]![1], domain: 'hidden' }]] })).read('index.html')).toContain('<h1 class="opening">What the potters keep.</h1>') })
  it('the engine puts the spaces the words need, whichever way they are given', async () => {
    const said = async (sentence: object) => /<h1 class="opening">([\s\S]*?)<\/h1>/.exec((await built({ notes: [0, 1, 2].map(i => ['encyclopedia-entry', { ...NOTES[1]![1], id: id(i + 1), domain: ['funding', 'making', 'empty'][i] }]) as [string, Rec][], file: d => { Object.assign(d.sentence, sentence) } })).read('index.html'))![1]!.replace(/<[^>]+>/g, '')
    expect(await said({ last: 'and' })).toBe('I keep notes on funding what we share, making things and Nothing here yet.')
    expect(await said({ between: '、', last: '、', end: '。' })).toBe('I keep notes on funding what we share、 making things、 Nothing here yet。')
    expect(await said({ between: '·', last: '·', end: 'and more.' })).toBe('I keep notes on funding what we share · making things · Nothing here yet and more.')
  })
  it('a subject\'s page draws all of it, so what the front page stops short of is reached from there; the rest is said', async () => {
    const b = await built({ file: d => { d.boards[1].source.library.limit = 1 } })
    expect(b.read('subject-making.html').match(/<li class="item"/g)).toHaveLength(3)
    expect(b.read('subject-making.html')).toContain('<p class="count">2 cards and 1 link</p>')
    expect(b.warnings.join('\n')).toMatch(/the first 1 of 5/); expect(b.warnings.join('\n')).toMatch(/1 item .*no page links to/)
    const c = await built({ file: d => { d.boards[1].source.library.limit = 1 }, notes: notes(l => { l[1]![1].domain = 'hidden' }) })
    expect(c.read('index.html')).toContain('Seed rooms'); expect(c.warnings.join('\n')).toMatch(/1 item .*no page links to/)
    const none = await built({ file: d => { d.boards[1].source.library.limit = 1; for (const s of d.subjects) s.ready = false } })
    expect(none.warnings.join('\n')).toMatch(/4 items .*no page links to/); expect(none.warnings.join('\n')).not.toMatch(/subjects' pages/)
  })
  it('one card, one link; and over the limit how many there are', async () => {
    expect((await built({ notes: [NOTES[1]!, NOTES[3]!] })).read('index.html')).toContain('<p class="count">1 card and 1 link</p>')
    const b = await built({ file: d => { d.boards[1].source.library.limit = 2 } })
    expect(b.read('index.html')).toContain('<p class="count">The first 2 of 5</p>')
    expect(b.warnings.join('\n')).toMatch(/2 of 5/)
    expect(b.read(item(5))).toContain('A list of orchards')
  })
  it('the review line by itself: with AI, without, and in the file\'s words', async () => {
    const b = await built({ file: d => { delete d.words } })
    expect(b.read(item(1))).toContain('<p class="said">Drafted with AI. Reviewed 10 Dec 2026.</p>')
    const c = await built({ file: d => { d.words = { reviewed: 'Reviewed by me', sources: 'Fontes', known_tensions: 'O que dá errado' } }, notes: notes(l => { l[0]![1].summary = 'Um forno.\n\nFontes:\n- https://kilns.example/a' }) })
    expect(c.read(item(2))).toContain('<p class="said">Reviewed by me, 12 Dec 2026.</p>')
    expect(c.read(item(1))).toContain('<h2>O que dá errado</h2>'); expect(c.read(item(1))).toContain('data-part="sources"><h2>Fontes</h2>')
  })
  it('an entry with no text is drawn with no filler, and counted', async () => {
    const b = await built({ notes: notes(l => { delete l[1]![1].summary }) })
    expect(b.read(item(2))).not.toContain('class="body"'); expect(b.warnings.join('\n')).toMatch(/1 card has no text/)
  })
})

describe('what is held back stays back', () => {
  it('a subject not ready, and one the file does not list, are nowhere in the build; the keeper is told how many', async () => {
    const b = await built()
    expect(b.all()).not.toMatch(/hidden|Held back for now|unlisted|Nothing here yet/i)
    expect(b.paths.filter(p => p.startsWith('subject-'))).toEqual(['subject-funding.html', 'subject-making.html'])
    expect(b.warnings.join('\n')).toMatch(/2 items/); expect(b.warnings.join('\n')).not.toMatch(/hidden|unlisted/)
  })
  it('a sheet that names one is published as written, so the build says how many it names, and never which', async () => {
    const said = async (sheet: string) => (await built({ sheet })).warnings.filter(w => /sheet names \d/.test(w)).join()
    expect(await said('[data-subject="hidden"] { gap: 1px } .item[data-subjects~=empty] { gap: 1px }')).toMatch(/names 2 subjects/)
    expect(await said(':root { --hidden: red }')).toMatch(/names 1 subject /); expect(await said(':root { --hidden: red }')).not.toMatch(/hidden/)
    for (const s of ['.item[data-subjects$=" hidden"] { gap: 1px }', '[data-subjects="making hidden"] { gap: 1px }', ':root { --hidden-ink: red }', 'a[href="subject-hidden.html"] { gap: 1px }', '.subject-hidden { gap: 1px }']) expect(await said(s), s).toMatch(/names 1 subject /)
    for (const s of ['[data-subject="funding"] { --unhidden: red }', '.nav--hidden { overflow: hidden }']) expect(await said(s), s).toBe('')
  })
  it('where the file lists subjects and no entry carries one, the build says so', async () => {
    const b = await built({ notes: notes(l => { for (const x of l) delete x[1].domain }) })
    expect(b.warnings.join('\n')).toMatch(/no entry .* carries a subject/); expect((await built()).warnings.join('\n')).not.toMatch(/no entry/)
    // where the library has them and the published copy does not, the build says that and only that
    const kept = await built({ notes: notes(l => { for (const x of l) { x[2] = { ...x[1], ...x[2] }; delete x[1].domain } }) })
    expect(kept.warnings.join('\n')).toMatch(/published copy does not carry/); expect(kept.warnings.join('\n')).not.toMatch(/no entry/)
    // nor is it said where the one entry with a subject was left out by the names check
    const out = await built({ names: () => (t?: string) => !/Shared kilns/.test(t ?? ''), notes: notes(l => { for (const x of l.slice(1)) delete x[1].domain }) })
    expect(out.warnings.join('\n')).toMatch(/1 of its 5 items is not drawn/); expect(out.warnings.join('\n')).not.toMatch(/no entry/)
  })
  it('nor is anything of an entry a page never draws', async () => { expect((await built()).all()).not.toMatch(/Somebody Private|private\.md|reviewed_by|source_lineage/) })
  it('an entry with a listed name is left out whole, wherever the name stands, and counted', async () => {
    const no = () => (t?: string) => !/marisol[^a-z]*quintero/i.test(t ?? '')
    for (const f of [r => { r.title = 'Marisol Quintero' }, r => { r.summary = 'A room.\n\nBy Marisol Quintero.' }, r => { r.known_tensions = ['Marisol Quintero left.'] }, r => { r.summary = 'See https://a.example/marisol-quintero' }, r => { r.summary = 'See https://a.example/marisol%20quintero' }, r => { r.summary = 'See https://a.example/marisol%2520quintero' }] as ((r: Rec) => void)[]) {
      const b = await built({ names: no, notes: notes(l => f(l[1]![1])) })
      expect(b.paths).not.toContain(item(2)); expect(b.all()).not.toMatch(/quintero/i)
      expect(b.warnings.join('\n')).toMatch(/1 of its 5 items is not drawn/); expect(b.warnings.join('\n')).not.toMatch(/quintero/i)
    }
  })
  it('the page check reads every page, the file\'s own words too', async () => {
    const seen: string[] = []; await built({ check: (_h, f) => { seen.push(f!) } })
    expect(seen).toEqual(expect.arrayContaining(['index.html', 'subject-funding.html', item(1), item(5)]))
    await expect(built({ check: h => { if (h.includes('reviewed by me')) throw new Error('held') } })).rejects.toThrow('held')
  })
  it('with own_amounts: preview an amount in the words leaves the entry out of a public page', async () => {
    const o = { file: (d: Record<string, any>) => { d.own_amounts = 'preview' }, notes: notes(l => { l[1]![1].summary = 'It cost €5,000 to build.' }) }
    const b = await built(o); expect(b.paths).not.toContain(item(2)); expect(b.warnings.join('\n')).toMatch(/1 (note|item)/)
    expect((await built({ ...o, preview: true })).paths).toContain(item(2))
    expect((await built({ notes: o.notes })).paths).toContain(item(2))
  })
  it('an amount in an address, or parted between a title and a text or two lines of a list, is one too', async () => {
    const file = (d: Record<string, any>) => { d.own_amounts = 'preview' }
    for (const f of [r => { r.summary = 'See https://a.example/we-got-%E2%82%AC5,000-here' }, r => { r.title = 'We raised €'; r.summary = '5,000 in spring.' }, r => { r.known_tensions = ['It cost €', '5,000 a year'] }] as ((r: Rec) => void)[])
      expect((await built({ file, notes: notes(l => f(l[1]![1])) })).paths).not.toContain(item(2))
    expect((await built({ file, notes: notes(l => { l[3]![1].url = 'https://a.example/€5,000' }) })).paths).not.toContain(item(4))
  })
  it('a name parted between a title and what stands under it leaves the entry out, and the page is built', async () => {
    const holds = (t?: string) => /marisol[^a-z]*quintero/i.test((t ?? '').replace(/<[^>]*>/g, ' ')), names = () => (t?: string) => !holds(t), check = (h: string) => { if (holds(h)) throw new Error('held') }
    for (const f of [r => { r.title = 'A talk by Marisol'; r.summary = 'Quintero made pots.' }, r => { r.public_use = 'ok-with-caveat'; r.summary = 'Told by Marisol'; r.caveat = 'Quintero, one town only.' }, r => { r.public_use = 'ok-with-caveat'; r.summary = 'A room.\n\nTold by Marisol'; r.caveat = 'Quintero, one town only.' }] as ((r: Rec) => void)[]) {
      const b = await built({ names, check, notes: notes(l => f(l[1]![1])) })
      expect(b.paths).not.toContain(item(2)); expect(b.warnings.join('\n')).toMatch(/1 of its 5 items is not drawn/)
    }
  })
  it('nor does a title with the name of the site under it', async () => {
    const holds = (t?: string) => /marisol[^a-z]*quintero/i.test((t ?? '').replace(/<[^>]*>/g, ' '))
    const b = await built({ names: () => (t?: string) => !holds(t), check: h => { if (holds(h)) throw new Error('held') }, notes: notes(l => { Object.assign(l[3]![1], { title: 'Songs by Marisol', url: 'https://www.quintero.example/' }) }) })
    expect(b.paths).not.toContain(item(4))
  })
  it('an address no browser could follow, or with a password in it, is no link and stops nothing; the keeper is told', async () => {
    for (const url of ['https://a:99999/', 'https://%zz.example/', 'https://<b>.example/', 'https://user:pw@elsewhere.example/']) {
      const b = await built({ notes: notes(l => { l[3]![1].url = url }) })
      expect(b.read(item(4))).toContain('data-kind="card"'); expect(b.all()).not.toContain(url)
      expect(b.warnings.join('\n')).toMatch(/1 item has an address that cannot be a link/)
    }
  })
  it('it needs a names list, as every page of words people wrote does', async () => { await expect(built({ names: undefined as never, check: undefined as never })).rejects.toThrow(/name/) })
})

describe('no markup from an entry reaches a page', () => {
  it('a tag is text, and only an https address is a link', async () => {
    const b = await built({ notes: notes(l => { Object.assign(l[1]![1], { title: '<b>Seed</b> rooms', summary: '<script>alert(1)</script> [x](javascript:alert(1)) javascript:alert(1) data:text/html,x http://plain.example/ <img src=x onerror=alert(1)> https://ok.example/"onmouseover="x' }) }) })
    const h = (b.read(item(2)) + b.read('index.html')).replaceAll('<link rel="icon" href="data:," />', '')
    expect(h).not.toMatch(/<script|<img|<b>|href="(javascript|data|http:)/i)
    expect(h.replace(/"[^"]*"/g, '""')).not.toMatch(/<[^>]*\son[a-z]+=/i)
    expect(h).toContain('&lt;script&gt;'); expect(h).toContain('href="https://ok.example/"')
  })
})

describe('the addresses of a page', () => {
  it('an item keeps its address when its text changes', async () => {
    const b = await built({ notes: notes(l => { Object.assign(l[0]![1], { title: 'Another title', summary: 'Other words.', last_reviewed: '2026-12-20' }) }) })
    expect(b.read(item(1))).toContain('Another title')
  })
  it('every link that stays on the site names a file the build wrote, and a place in it', async () => {
    const b = await built(), pages = b.paths.filter(p => p.endsWith('.html'))
    expect(pages).toHaveLength(2 + 2 + 5)
    for (const p of pages) for (const [, h] of b.read(p).matchAll(/href="([^"]*)"/g)) {
      if (/^(https:|data:,$)/.test(h!)) continue
      const [path, at] = h!.split('#') as [string, string?], to = path === '' ? p : path.replace(/\?.*/, '')
      expect(b.paths, `${p}: ${h}`).toContain(to); if (at) expect(b.read(to), `${p}: ${h}`).toContain(`id="${at}"`)
    }
  })
  it('an entry whose id cannot be a page\'s address stops the build, and says no word of it', async () => {
    for (const bad of ['../x', 'a b', 'a/b']) await expect(built({ notes: notes(l => { l[1]![1].id = bad }) })).rejects.toThrow(/id/)
    await expect(built({ notes: notes(l => { l[1]![1].id = id(1) }) })).rejects.toThrow(/twice|same id/)
  })
})

describe('the sheet, the fonts and what else is written', () => {
  it('the sheet without its comments, the font and its licence; and no engine sheet', async () => {
    const b = await built()
    expect(b.paths.filter(p => p.startsWith('assets/'))).toEqual(['assets/OFL-Serif.txt', 'assets/look.css', 'assets/serif.woff2'])
    expect(b.read('assets/look.css')).not.toContain('mine')
    expect(b.shipped.size).toBe(0) // none of it is the engine's: the gate reads all of it
    expect(b.paths).toEqual(expect.arrayContaining(['_headers', 'robots.txt', 'portal.html', 'portal-arrangement.yaml']))
    expect(b.read('portal.html')).toBe(b.read('index.html'))
  })
  it('a font the sheet does not name is not carried', async () => {
    const b = await built({ sheet: '.item { gap: 1px }' })
    expect(b.paths.filter(p => p.startsWith('assets/'))).toEqual(['assets/look.css']); expect(b.warnings.join('\n')).toMatch(/serif\.woff2/)
  })
  it('refused: no sheet, a font that is none, no licence, a sheet that is not text, a file reached by a link', async () => {
    await expect(built({ font: null })).rejects.toThrow(/portals\/home\/serif\.woff2/)
    await expect(built({ font: new TextEncoder().encode('OTTO not a woff2') })).rejects.toThrow(/woff2/)
    await expect(built({ licence: null })).rejects.toThrow(/OFL-Serif\.txt/)
    await expect(built({ licence: '   ' })).rejects.toThrow(/OFL-Serif\.txt/)
    await expect(built({ sheet: '.a::before { content: "words" }' })).rejects.toThrow(/portals\/home\/look\.css: line 1/)
    await expect(built({ file: d => { d.look.sheet = 'other.css' } })).rejects.toThrow(/portals\/home\/other\.css/)
    const away = mkdtempSync(join(tmpdir(), 'portals-away-')), repo = mkdtempSync(join(tmpdir(), 'portals-own-look-'))
    writeFileSync(join(away, 'far.css'), '.a { gap: 1px }'); mkdirSync(join(repo, 'portals/home'), { recursive: true }); symlinkSync(join(away, 'far.css'), join(repo, 'portals/home/far.css'))
    await expect(built({ repo, file: d => { d.look.sheet = 'far.css' } })).rejects.toThrow(/far\.css/)
  })
  it('a listed name in the sheet stops the build', async () => { await expect(built({ sheet: '[data-x="Marisol Quintero"] { gap: 1px }', names: () => t => !/Marisol Quintero/.test(t ?? '') })).rejects.toThrow(/look\.css/) })
  it('under a path there is no portal.html, and links lead to index.html', async () => { const b = await built({ underPath: true }); expect(b.paths).not.toContain('portal.html'); expect(b.read(item(1))).toContain('href="index.html#library"') })
  it('the fixture says what the contract says', () => { expect(FILE).toContain('theme: own') })
})
