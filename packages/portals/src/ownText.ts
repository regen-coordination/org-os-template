/** An entry's own words, as a page with its own look draws them (0.5.0): paragraphs, lists and plain https links, and
 *  nothing else. Whatever markup an entry holds is its text: this makes the only elements there are. Its rules are the
 *  library tool's own (kms render-entry.mjs): blank lines part paragraphs, lines that start with a dash are a list. */
export type Inline = string | { href: string }
export type Block = { p: Inline[] } | { ul: Inline[][] }

const URL_IN = /https:\/\/[^\s<>"]*[^\s<>".,;:!?)\]'”’]/g, BULLET = /^[-*•]\s+/
export const goodUrl = (s: string): boolean => { try { const u = new URL(s); return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password } catch { return false } }

export function inlineOf(text: string): Inline[] {
  const out: Inline[] = []
  let last = 0
  for (const m of text.matchAll(URL_IN)) {
    if (!goodUrl(m[0])) continue
    if (m.index > last) out.push(text.slice(last, m.index))
    out.push({ href: m[0] }); last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}
const linesOf = (t: string): string[] => t.split('\n').map(l => l.trim()).filter(Boolean)

/** A field as blocks. A list in the record is a list on the page; of one, it is a paragraph. */
export function blocksOf(v: string | readonly string[]): Block[] {
  if (typeof v !== 'string') return v.length === 1 ? blocksOf(v[0]!) : [{ ul: v.map(x => inlineOf(linesOf(x).join(' '))) }]
  return v.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/).flatMap(b => {
    const out: Block[] = []
    let said: string[] = [], list: Inline[][] = []
    const close = () => { if (said.length) out.push({ p: inlineOf(said.join(' ')) }); if (list.length) out.push({ ul: list }); said = []; list = [] }
    for (const l of linesOf(b)) {
      if (BULLET.test(l)) { if (said.length) close(); list.push(inlineOf(l.replace(BULLET, ''))) }
      else { if (list.length) close(); said.push(l) }
    }
    close()
    return out
  })
}
/** The closing part of a summary, under a line that is the word and a colon: its sources, one a line. */
export function withoutSources(text: string, word: string): { text: string; sources: Inline[][] } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n'), head = `${word}:`.toLowerCase(), at = lines.map(l => l.trim().toLowerCase()).lastIndexOf(head)
  if (at < 0) return { text, sources: [] }
  return { text: lines.slice(0, at).join('\n'), sources: lines.slice(at + 1).map(l => l.trim().replace(BULLET, '')).filter(Boolean).map(inlineOf) }
}
export const plainOf = (i: Inline[]): string => i.map(x => typeof x === 'string' ? x : x.href).join('')
/** The first paragraph, as text: what the wall says of a card. */
export const firstOf = (b: Block[]): string | undefined => { const p = b.find((x): x is { p: Inline[] } => 'p' in x); return p ? plainOf(p.p) : undefined }
/** An address as a reader says it. */
export const saidAddress = (href: string): string => href.replace(/^https:\/\//, '').replace(/\/$/, '')

/** A text and what its addresses say once their escapes are read, which a page never draws and a reader can still open. */
export function withDecoded(t: string): string[] {
  const out = [t]
  for (let i = 0; i < 4; i++) {
    const d = out.at(-1)!.replace(/(?:%[0-9A-Fa-f]{2})+/g, x => { try { return decodeURIComponent(x) } catch { return x } })
    if (d === out.at(-1)) break
    out.push(d)
  }
  return out
}
