/** What the package ships, by hash (0.4.0, condition A): the gate does not read a file byte-equal to one of these. A
 *  builder that is not the engine's own (the Hub's) hands it to the gate; the engine's in-memory build marks its own as it
 *  writes them. This module reaches nothing of Node and nothing that draws. */
import { LOOK_THEMES } from './model.ts'
import { fontsNamedIn, LICENCE_OF, lookFontsIn, SHEETS, sheetAsWritten } from './siteCore.ts'

const utf8 = new TextEncoder(), text = new TextDecoder()
const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
const sha256 = async (bytes: Uint8Array): Promise<string> => hex(await globalThis.crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))

/** The sha256 of every file the package ships, in each form a build writes it: its sheets as written, the look's sheet for
 *  each of the six looks, the fonts, their licences, the globe. */
export async function shippedOf(asset: (path: string) => Promise<Uint8Array>): Promise<Set<string>> {
  const out = new Set<string>(), add = async (b: Uint8Array) => { out.add(await sha256(b)) }
  const sheets = await Promise.all(SHEETS.map(async n => sheetAsWritten(text.decode(await asset(n)))))
  for (const t of sheets) await add(utf8.encode(t))
  const raw = text.decode(await asset('wall.css'))
  const fonts = new Set(fontsNamedIn(sheets[0]!))
  for (const theme of LOOK_THEMES) {
    const ships = new Set(lookFontsIn(theme, raw)), css = sheetAsWritten(raw, f => ships.has(f))
    await add(utf8.encode(css))
    for (const f of lookFontsIn(theme, css)) fonts.add(f)
  }
  for (const f of fonts) { await add(await asset(`fonts/${f}`)); await add(await asset(`fonts/${LICENCE_OF(f)}`)) }
  await add(await asset('wall-globe.js'))
  return out
}
