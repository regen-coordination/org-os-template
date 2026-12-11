import type { Line } from '../../api.ts'

/** One line under a note, from that note's side: "→ cites …", "← cited by …", or "≈ both read <page> with … — a shared
 *  source, not a citation". `nameOf` names the other note ("your “…”", "Riverbend Commons’s “…”"). */
export function lineWords(line: Line, id: string, nameOf: (id: string) => string): { glyph: string; text: string; same: boolean } {
  if (line.kind === 'same-source') {
    const other = line.from === id ? line.to : line.from
    return { glyph: '≈', text: `both read ${line.source ?? 'the same page'} with ${nameOf(other)} — a shared source, not a citation`, same: true }
  }
  return line.from === id
    ? { glyph: '→', text: `cites ${nameOf(line.to)}`, same: false }
    : { glyph: '←', text: `cited by ${nameOf(line.from)}`, same: false }
}

/** The lines that touch one note, under it: a cite ruled solid, a shared source dashed. Nothing when none touch it. */
export function ShelfLines({ id, lines, nameOf }: { id: string; lines: Line[]; nameOf: (id: string) => string }) {
  const mine = lines.filter(l => l.from === id || l.to === id)
  if (mine.length === 0) return null
  return (
    <span className="shelf-lines" role="list" aria-label="Lines">
      {mine.map(l => {
        const w = lineWords(l, id, nameOf)
        return (
          <span key={`${l.kind}:${l.from}:${l.to}`} role="listitem" className={w.same ? 'shelf-line shelf-line-same' : 'shelf-line'}>
            <span className="shelf-glyph mono" aria-hidden="true">{w.glyph}</span><span>{w.text}</span>
          </span>
        )
      })}
    </span>
  )
}

/** The legend under a shelf. */
export const LINES_LEGEND = '→ cites   ← cited by   ≈ both read the same page (a shared source, never shown as a citation)'
