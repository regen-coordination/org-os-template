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

/** Whether a title states an amount of money, where it can tell: no page shows one of another group's (LD-2026-054 item 7), and a title
 *  is another group's words. Some tokens are also words ("12 bread ovens") or names with a version ("Celo 2.0"), and some codes are
 *  ("TOP 10", "COP28"): those count in capitals, or after, or before a sum by its size. Not told: a sum in words ("half a million",
 *  "40 bucks"), a token that is in no list here. A title longer than any is not read, and is kept out: nobody can tell what it states. */
const LONGEST = 300
// A number that stands by itself (not ERC20's, not ERC-20's), as people write one: 12,000 · 12 000 · 2.5m · 1M+ · ~300,000 (~10%).
const MANY = '(?:[kKmMbB]|[mMbB][nN]|[mM][iI][lL]|[tT][hH][oO][uU][sS][aA][nN][dD]|[mMbB][iI][lL][lL][iI][oO][nN]|[lL][aA][kK][hH]|[cC][rR][oO][rR][eE])'
const SUM = `(?<![A-Za-z\\d]|[A-Za-z]-|\\d[.,])\\d[\\d.,\\u00a0\\u202f ]*${MANY}?\\s?\\+?\\s?(?:\\(~?\\d+\\s?%\\)\\s?)?`
/** A number large enough to be a sum where the words about it say so. */
const BIG = `~?(?:\\d{1,3}(?:[.,'’ ]\\d{3})+|\\d{5,}|\\d+(?:[.,]\\d+)?\\s?${MANY}\\b)`
const CODE = '(?:USD[CT]?|cUSD|cEUR|EUR|GBP|BRL|DAI)', OF = '(?:grant|round|pool|budget|prize|donation|bounty|loan)'
/** ISO 4217, apart from the codes above; and, apart from these, the ones that are also a word or a name people write before a number. */
const ISO = 'AED|AFN|AOA|ARS|AUD|AWG|AZN|BBD|BDT|BGN|BHD|BIF|BMD|BND|BSD|BTN|BWP|BYN|BZD|CAD|CDF|CHF|CLP|CNY|CRC|CUC|CVE|CZK|DJF|DKK|DOP|DZD|EGP|ERN|ETB|FJD|FKP|GHS|GIP|GMD|GNF|GTQ|GYD|HKD|HNL|HRK|HTG|HUF|IDR|ILS|INR|IQD|IRR|ISK|JMD|JOD|JPY|KES|KGS|KHR|KMF|KPW|KRW|KWD|KYD|KZT|LBP|LKR|LRD|LSL|LYD|MDL|MGA|MKD|MMK|MNT|MRU|MUR|MVR|MWK|MXN|MYR|MZN|NAD|NGN|NOK|NPR|NZD|OMR|PAB|PGK|PHP|PKR|PLN|PYG|QAR|RSD|RUB|RWF|SBD|SCR|SDG|SEK|SGD|SHP|SLE|SLL|SRD|SSP|STN|SVC|SYP|SZL|THB|TJS|TMT|TND|TTD|TWD|TZS|UAH|UGX|UYU|UZS|VED|VES|VND|VUV|WST|XAF|XCD|XCG|XDR|XOF|XPF|XSU|YER|ZAR|ZMW|ZWG|ZWL'
const WORDS = 'ALL|AMD|ANG|BAM|BOB|COP|CUP|GEL|LAK|MAD|MOP|NIO|PEN|RON|SAR|SOS|TOP|TRY'
const AMOUNTS = [
  // a sign of any currency, before or after ($EARTH and 2022 $REGEN are tokens' names)
  /\p{Sc}\s?\.?\d/u, new RegExp(`${SUM}\\p{Sc}(?![A-Za-z])`, 'u'), new RegExp(`\\b${CODE}\\s?\\d`, 'i'),
  new RegExp(`(?<![A-Za-z\\d$])(?:${ISO})\\s?\\d`), new RegExp(`(?<![A-Za-z\\d$])(?:${WORDS})\\s?${BIG}`), new RegExp(`${SUM}(?:${ISO}|${WORDS})\\b`),
  new RegExp(`${SUM}(?:${CODE}|c(?:REAL|KES)|(?:w|s)?x?DAI|(?:w|st|r)?ETH|CELO|BTC|GTC|USDGLO|MCO2|BCT|NCT|KLIMA|(?:[A-Z][a-z]+ |US )?dollars?|euros?|pounds?|reais|pesos|rupees|tokens?)\\b`, 'i'),
  new RegExp(`${SUM}(?:BREAD|GLO|MATIC|POL|OP|ARB)\\b`), /\b(?:thousand|million|billion)[- ]dollar/i,
  new RegExp(`${BIG}\\s?\\+?\\s?(?:\\(~?\\d+\\s?%\\)\\s?)?(?:in|of) (?:the|its|their|a|[\\w.-]+['’]s?) treasury`, 'i'), new RegExp(`\\btreasury of ${BIG}`, 'i'),
  new RegExp(`\\braise[sd]? (?:about |over |nearly |some )?${BIG}`, 'i'), new RegExp(`\\b${OF}s? of (?:about |over |nearly |some )?${BIG}`, 'i'), new RegExp(`${BIG}\\s?\\+? (?:\\w+ )?${OF}\\b`, 'i'),
]
export const statesAmount = (title: string | undefined): boolean => {
  if (title === undefined) return false
  // asked before anything is read: no pattern may cost more than a title's length allows (a full-width digit is a digit)
  if (title.length > LONGEST) return true
  const plain = title.normalize('NFKC')
  if (plain.length > 2 * LONGEST) return true
  return AMOUNTS.some(a => a.test(title) || (plain !== title && a.test(plain)))
}
