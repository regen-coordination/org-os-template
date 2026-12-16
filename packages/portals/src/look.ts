/** The form of a wall and its six themes (LD-2026-054; slice L): one sheet and its fonts, which only a portal whose file names
 *  one of them carries. The Hub does not load it. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isLook } from './model.ts'
import { fontsNamedIn, lookFontsIn, sheetAsWritten, wearLookOn } from './siteCore.ts'

export { isLook }

const dir = fileURLToPath(new URL('../assets/', import.meta.url))
export const lookCss = (): string => readFileSync(join(dir, 'wall.css'), 'utf8')

/** The font files one theme draws with: those of the families its block names. */
export const lookFonts = (theme: string, css = lookCss()): string[] => lookFontsIn(theme, css)
export const lookFontNames = (): string[] => fontsNamedIn(lookCss())
export const fontFile = (name: string): Buffer => readFileSync(join(dir, 'fonts', name))

/** Put the sheet and the theme's fonts into a built site, and name both in its page, with the half the file names. */
export function wearLook(out: string, theme: string, mode?: 'light' | 'dark'): void {
  const put = (rel: string, body: string | Buffer) => { const f = join(out, 'site', rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body) }
  // the page names the sheet by its own hash, so a browser that read an earlier sheet reads the new one (10 Dec 2026)
  const ships = new Set(lookFonts(theme)), css = sheetAsWritten(lookCss(), f => ships.has(f)), v = createHash('sha256').update(css).digest('hex').slice(0, 10)
  put('assets/wall.css', css)
  for (const f of lookFonts(theme, css)) put(`assets/${f}`, fontFile(f))
  const page = join(out, 'site', 'portal.html')
  put('portal.html', wearLookOn(readFileSync(page, 'utf8'), theme, mode, v))
}
