/** LD-2026-055 item 5: a library note's title shows on a page unless it matches a name in the people file. The only people
 *  file a build can open is its own instance's (kms.yaml `portal.people`): another group's is on that group's machine, and
 *  is that group's to apply when it publishes. Without a file that can be read no note is drawn: the build is refused. Names
 *  of one word are not looked for (they are ordinary words too), a handle is. No name and no title is repeated in an error. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PortalConfigError } from '../config.ts'
import { handlesOf, namesOf, peoplePath, readPeople } from '../people.ts'

const plain = (s: string) => ` ${s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/** Whether a note's title may be drawn, from the instance's people file. */
export function titleRule(repo: string): (title: string | undefined) => boolean {
  const none = (): never => { throw new PortalConfigError('a board that draws library notes needs the instance\'s people file (kms.yaml portal.people), and it cannot be read: no title can be checked against it') }
  let names: string[]
  try {
    const rel = peoplePath(repo)
    if (!rel || !existsSync(join(repo, rel))) return none()
    const file = readPeople(repo, rel)
    // a name in the other order is the same name
    names = [...namesOf(file).flatMap(n => [n, n.trim().split(/\s+/).reverse().join(' ')]), ...handlesOf(file)].map(plain).filter(n => n.trim() !== '')
  } catch { return none() }
  return title => title !== undefined && !names.some(n => plain(title).includes(n))
}

/** Whether a title states an amount of money. No page shows one (LD-2026-054 item 7), and a title is another group's words.
 *  Some tokens are also words ("12 bread ovens") or names with a version ("Celo 2.0"): those count in capitals, or after. */
// A number that stands by itself (not ERC20's, not ERC-20's), as people write one: 12,000 · 12 000 · 2.5m · 1M+ · ~300,000 (~10%).
const MANY = '(?:k|m|mn|bn|b|mil|thousand|million|billion|lakh|crore)'
const SUM = `(?<![A-Za-z\\d]|[A-Za-z]-|\\d[.,])\\d[\\d.,'’\\u00a0\\u202f ]*${MANY}?\\s?\\+?\\s?(?:\\(~?\\d+\\s?%\\)\\s?)?`
/** A number large enough to be a sum where the words about it say so. */
const BIG = `~?(?:\\d{1,3}(?:[.,'’ ]\\d{3})+|\\d{5,}|\\d+(?:[.,]\\d+)?\\s?${MANY}\\b)`
const CODE = '(?:USD[CT]?|cUSD|cEUR|EUR|GBP|BRL|DAI)', OF = '(?:grant|round|pool|budget|prize|donation|bounty|loan)'
const AMOUNTS = [
  /[$€£¥₿]\s?\.?\d/, new RegExp(`${SUM}[$€£¥₿](?![A-Za-z])`, 'i'), new RegExp(`\\b${CODE}\\s?\\d`, 'i'),
  new RegExp(`${SUM}(?:${CODE}|c(?:REAL|KES)|(?:w|s)?x?DAI|(?:w|st|r)?ETH|CELO|BTC|GTC|USDGLO|MCO2|BCT|NCT|KLIMA|(?:[A-Z][a-z]+ |US )?dollars?|euros?|pounds?|reais|pesos|rupees|tokens?)\\b`, 'i'),
  new RegExp(`${SUM}(?:BREAD|GLO|MATIC|POL|OP|ARB)\\b`), new RegExp(`\\b(?:thousand|million|billion)[- ]dollar`, 'i'),
  new RegExp(`${BIG}\\s?\\+?\\s?(?:\\(~?\\d+\\s?%\\)\\s?)?(?:in|of) (?:the|its|their|a|[\\w.-]+['’]s?) treasury`, 'i'), new RegExp(`\\btreasury of ${BIG}`, 'i'),
  new RegExp(`\\braise[sd]? (?:about |over |nearly |some )?${BIG}`, 'i'), new RegExp(`\\b${OF}s? of (?:about |over |nearly |some )?${BIG}`, 'i'), new RegExp(`${BIG}\\s?\\+? (?:\\w+ )?${OF}\\b`, 'i'),
]
export const statesAmount = (title: string | undefined): boolean => title !== undefined && AMOUNTS.some(a => a.test(title))
