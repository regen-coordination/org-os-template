/** A portal's file, written (spec 2026-11-29 §2 rule 3): what the screen holds, as the YAML the engine reads, checked by the
 *  engine's own reader before anyone sees it. Every string is quoted: two readers of YAML meet here (this engine's and
 *  kms's), and a plain date or number is not the same thing to both. A file's comments are not kept. */
import { isDeepStrictEqual } from 'node:util'
import { stringify } from 'yaml'
import { LOOK_THEMES, variantsOf } from './model.ts'
import { PortalConfigError } from './errors.ts'
import { parseWallConfig, type WallConfig } from './shape.ts'

export const FIRST = '# Everything in this file is published with the portal: write nothing here that is not public.\n'

/** The file's own words for what a portal says. A key this does not know goes into the file, where the reader refuses it. */
function docOf(c: WallConfig): Record<string, unknown> {
  const { shape, file: _file, name: _name, leaveOff, leaveOffWords, testAccounts, starter, about, theme, copy, opening, shelves, boards, publish, audience, beganFrom, ownAmounts, ...unknown } = c
  return { portal: shape, starter, about, theme, copy, opening, leave_off: leaveOff, leave_off_words: leaveOffWords, test_accounts: testAccounts, shelves, boards: boards.map(({ kind, layer, variant, heading, lead, way, page, source, today, next, ...rest }) => ({ kind, layer, variant, heading, lead, way, page, source, today, next, ...rest })), publish, audience, began_from: beganFrom, own_amounts: ownAmounts, ...unknown }
}

/** The portal as its file, or the engine's refusal of it. What is read back must be what was given: never a portal that
 *  looks written and is another. */
export function wallText(c: WallConfig): string {
  const text = FIRST + stringify(JSON.parse(JSON.stringify(docOf(c))), { defaultStringType: 'QUOTE_DOUBLE', defaultKeyType: 'PLAIN', lineWidth: 0, aliasDuplicateObjects: false })
  const back = parseWallConfig(text, c.name)
  if (!isDeepStrictEqual(JSON.parse(JSON.stringify(back)), { ...JSON.parse(JSON.stringify(c)), file: back.file })) throw new PortalConfigError(`${back.file}: it would not be read back as it was made, so it is not written`)
  return text
}

/** The same portal in another theme: a board keeps its variant where the theme has it, and opens with the theme's first where not;
 *  the half it names stays among the six themes and goes where there is none. */
export function inTheme(c: WallConfig, theme: WallConfig['theme']): WallConfig {
  const { mode, ...kept } = c
  return { ...kept, ...(mode && (LOOK_THEMES as readonly string[]).includes(theme) ? { mode } : {}), theme, boards: c.boards.map(b => { const { variant, ...rest } = b; return variant !== undefined && variantsOf(b.kind, theme).includes(variant) ? { ...rest, variant } : rest }) }
}
