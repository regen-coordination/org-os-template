import { describe, expect, it } from 'vitest'
import { statesAmount } from '../../server/portal/v2/titles.ts'

// Ways a title states a sum that the first rule let through (found on 30 Nov 2026 by reading 1,507 real titles), and what is none.
const SUMS = [
  '865,000+ DAI raised', '1M+ USD in a year', '5k+ dollars', '865,000 + DAI', '~300,000 MCO2 in a treasury', 'Over 3 million tokens issued', '~300,000 (~10%) in a treasury', '500 xDAI', '20 wxDAI a month', '100 €', '100€ each', '80 £', '2.5m $', '12 000 euros', '12’000 dollars', '10–20 ETH', '10-20 ETH', '2,5 mil reais', '1.2mn USD', '3bn dollars',
  '5 USDT', '300 cREAL', '300 cKES', 'US$ 40', 'US$40', 'USD5000', 'EUR5', '1,000 KLIMA', '40 BCT', '40 NCT', '7 stETH', '9 rETH', 'R$1.200', '5 Euro', '5 EUROS', '40 USD-worth', '15 USD.', '(15 DAI)', '1.5 million USD', '1,5 million euros', '25K USDC', '$.50', '$ 12', '≈ 40 dollars', '40 US dollars', '40 Canadian dollars', '300 pesos', '40 million pesos', '2 lakh rupees',
  '18 CELO', '3 BTC', '5 GTC', '40 USDGLO', '80 pounds', 'raised ~40,000', 'a treasury of ~400,000', 'a grant of ~20,000', '300,000 in KlimaDAO’s treasury', '300,000 of Moss’ treasury', "672k in Moss' treasury",
  '300,000 in the treasury', '672k of its treasury', 'a treasury of 400,000', 'raised 40,000', 'a 50,000 grant', 'a grant of 20,000', 'Raises 1.2M', 'a 250k seed round', '1 million dollar market', 'multi-billion-dollar flows',
]
// a sign of any currency, before or after; a code of any, in capitals, before or after
const SIGNS = ['₹', '₽', '₩', '₪', '₫', '₦', '₱', '₴', '₸', '₺', '₡', '₲', '฿', '៛', '৳', '﷼', '￥', '＄', '￡', '₠', '¢', '¤', '₿', '€', '£', '$', '¥']
const CODES = ['CHF', 'CAD', 'AUD', 'JPY', 'CNY', 'INR', 'MXN', 'ARS', 'COP', 'CLP', 'PEN', 'KES', 'NGN', 'ZAR', 'GHS', 'UGX', 'TZS', 'XOF', 'XAF', 'SEK', 'NOK', 'DKK', 'PLN', 'TRY', 'AED', 'SGD', 'HKD', 'NZD', 'THB', 'IDR', 'PHP', 'VND', 'EGP', 'MAD', 'UAH', 'GTQ', 'CRC', 'UYU', 'BOB', 'PYG', 'DOP', 'ALL', 'TOP']
/** Codes that are also a word or a name people write before a number: there they are told only before a sum that is one by its size. */
const WORDS = ['COP', 'TRY', 'ALL', 'TOP', 'PEN', 'MAD', 'BOB']
const NONE = [
  '2022 $REGEN', 'in 2023 $EARTH', '4 $REGEN nodes', '15 op', '12 bread', '3 arb', 'MYCAD 300', 'theCAD 300', '$CAD 300',
  'What COP28 left', 'post-COP28', 'COP27 and COP 29', 'The road to COP30', 'TOP 10 of 2023', 'ALL 24 initiatives', 'TRY 3 ways', 'A PEN 2 write with', 'XOF', 'CAD files', 'Made with 3D CAD', 'PHP 8 and web3'.replace('PHP 8', 'PHP'), '2 chf', 'cad 4 of it'.replace('cad', 'Cad'), 'ERC20 tokens and ERC-721 tokens', 'ERC-20 token', 'an ERC1155 token', 'COVID-19 euros'.replace(' euros', ''), 'web3 tokens', 'Layer-2 tokens',
  '$ReFi token announced', '$EARTH Coin', 'ECORISE DAO ($ECO / $RISE)', 'GG21 (August 2024)', 'Grants Round 15 (Sept 2022)', 'Optimism Retro Funding Round 4 (On-chain Builders, May 2024)', 'A grant wave of 14 recipients, Feb 2023', 'First grant wave (14 recipients), as of Feb 2023', 'VM0044', 'ERC721A', 'The first 90 days', '24 initiatives', '25M of ~1B credits', '4M+ Amazon credits', '672k HFC-23 credits from the BCT pool', '2,500+ Lex Icons', '15 million hectares', '250k tonnes of carbon', '100M hectares restored', '40+ participants, 1000 trees', 'a 2023 bar', '5.8M supporters', 'an 80/20 revenue split', '~2% of philanthropic funding', '90% of gross transaction value', '150+ countries, 100+ venture-funded projects', 'ReFi Podcast S2E18', 'Celo 2.0', '15 op-eds', '12 bread ovens', 'Web3 in 2030', 'A treasury in 3 steps', 'The grant of 2022', 'raised beds in 2021', 'a pool of 12 nodes', 'Funding winter, Q4 2022', '9 stewards across three funding categories', 'a token for 2 forests', 'Token launch 2024', 'GG18, Optimism, 15–29 August 2023', 'Arbitrum 2023', 'Live since 2026-06-16', '20 ways to fund', '18–24-month runway',
]
describe('what states a sum', () => {
  it.each(SUMS.map(t => [t]))('%s', t => { expect(statesAmount(t)).toBe(true) })
  it.each(SUMS.map(t => [t]))('in a sentence: %s', t => { expect(statesAmount(`A claim, that ${t}, as they say (2023)`)).toBe(true) })
})
describe('what states a sum, however it is spelled', () => {
  it.each(SUMS.map(t => [t]))('in capitals and in small letters: %s', t => { expect([statesAmount(t.toUpperCase()), statesAmount(t.toLowerCase())]).toEqual([true, true]) })
  it.each(SIGNS.map(x => [x]))('the sign %s, before and after, near and apart', x => { expect([`${x}300`, `${x} 300`, `300${x}`, `300 ${x}`, `some ${x}2.5m of it`, `some 2.5m ${x} of it`, `${x}.50`].map(statesAmount)).toEqual(Array(7).fill(true)) })
  it.each(CODES.map(x => [x]))('the code %s, after', x => { expect([`300 ${x}`, `300${x}`, `2.5m ${x}`, `1,000+ ${x} a year`, `12 ${x}.`].map(statesAmount)).toEqual(Array(5).fill(true)) })
  it.each(CODES.filter(x => !WORDS.includes(x)).map(x => [x]))('the code %s, before', x => { expect([`${x} 300`, `${x}300`, `${x} 2.5m`, `for ${x} 12 each`].map(statesAmount)).toEqual(Array(4).fill(true)) })
  it.each(WORDS.map(x => [x]))('the code %s, before a sum', x => { expect([`${x} 300,000`, `${x} 2.5m`, `${x} 40 million`, `${x} 50000`].map(statesAmount)).toEqual(Array(4).fill(true)) })
})
it('what is written only in capitals is told in them, with any word for many', () => { expect(['300 BREAD', '2.5M GLO', '7 MATIC', '9 POL', '5 OP', '40 ARB', '2.5 MILLION CHF', '3 THOUSAND CAD', '1.2 MN CHF', '2 MIL PEN', '2 LAKH INR', '2 CRORE INR', '40K BREAD', '3 Million CHF', '4 Thousand ARB'].filter(t => !statesAmount(t))).toEqual([]) })
it('full-width digits, signs and letters are read as what they are', () => { expect(['５００ USD', '＄５００', '５００ ＤＡＩ', 'raised ４０，０００', '５００ ＣＨＦ'].filter(t => !statesAmount(t))).toEqual([]) })
it('a short title that grows past reading when it is read is kept out too', () => { expect([statesAmount('\ufdfa'.repeat(300)), statesAmount('\ufdfa'.repeat(10))]).toEqual([true, false]) })
it('every code of money the runtime knows is told, after a number and, unless it is a word too, before one', () => { const all = Intl.supportedValuesOf('currency'); expect(all.length).toBeGreaterThan(140); expect(all.filter(c => !statesAmount(`300 ${c}`))).toEqual([]); expect(all.filter(c => !statesAmount(`${c} 300`))).toEqual(all.filter(c => ['ALL', 'AMD', 'ANG', 'BAM', 'BOB', 'COP', 'CUP', 'GEL', 'LAK', 'MAD', 'MOP', 'NIO', 'PEN', 'RON', 'SAR', 'SOS', 'TOP', 'TRY'].includes(c))); expect(all.filter(c => !statesAmount(`${c} 300,000`))).toEqual([]) })
describe('how long a title may be', () => {
  it('300 characters are read; one more is not, and is kept out as a sum is: nobody can tell what it states', () => { expect([statesAmount('a'.repeat(300)), statesAmount('a'.repeat(301)), statesAmount(`${'a'.repeat(295)} $5 `), statesAmount('é'.repeat(300))]).toEqual([false, true, true, false]) })
  it.each([['digits', '9'.repeat(100_000)], ['digits apart', '1 '.repeat(50_000)], ['digits and dots', '1.'.repeat(50_000)], ['plus signs', '1+'.repeat(50_000)], ['brackets', '1 (~1'.repeat(16_000)], ['quotes', "1'".repeat(50_000)], ['a million', 'million '.repeat(12_500)], ['letters', 'a'.repeat(100_000)], ['what grows when it is read', '\ufdfa'.repeat(100_000)]])('100,000 characters of %s are answered at once', (_n, t) => { const at = performance.now(); expect(statesAmount(t)).toBe(true); expect(performance.now() - at).toBeLessThan(1000) })
  it.each([['digits', '9'.repeat(300)], ['digits apart', '1 '.repeat(150)], ['digits and dots', '1.'.repeat(150)], ['plus signs', '1+'.repeat(150)], ['brackets', '1 (~1'.repeat(50)], ['what grows when it is read', '\ufdfa'.repeat(300)], ['raised', 'raised about '.repeat(23)], ['a grant of', 'grant of '.repeat(33)]])('the longest there is, of %s, is answered at once too', (_n, t) => { const at = performance.now(); statesAmount(t); expect(performance.now() - at).toBeLessThan(1000) })
})
describe('what states none', () => {
  it.each(NONE.map(t => [t]))('%s', t => { expect(statesAmount(t)).toBe(false) })
  it('nothing, or an empty title', () => { expect([undefined, '', ' '].map(statesAmount)).toEqual([false, false, false]) })
})

// The network's own (org-os-network, test/portal/sums.test.mjs): what breaking the rule into 420 pieces showed to be held by no case above.
const ALSO_SUMS = [
  '2.5k CHF', '2b CHF', '2B CHF', '2 mil CHF', '2 lakh CHF', '2 crore CHF', '2mn CHF', '2bn CHF', '2 billion CHF', 'cUSD 5', 'cEUR 5', 'DAI 5', '40 VED', '2.5m  CHF', '2.5m (10%) CHF', '300 (~10%) CHF', '300 (10 %) CHF',
  'a pool of 20,000', 'a budget of 20,000', 'a prize of 20,000', 'a donation of 20,000', 'a bounty of 20,000', 'a loan of 20,000', 'grants of 20,000', 'a grant of about 20,000', 'a grant of over 20,000', 'a grant of nearly 20,000', 'a grant of some 20,000',
  'raised 2,5 million', 'raised 1.000', "raised 1'000", 'raised 1’000', 'raised 1 000', 'raise 40,000', 'raised about 40,000', 'raised over 40,000', 'raised nearly 40,000', 'raised some 40,000', '5 sDAI', '5 wETH', '1 dollar', '1 pound', '1 token',
  'a thousand dollar idea', 'a million dollar idea', '300,000 of their treasury', '300,000+ in the treasury', '300,000 + in the treasury', 'a 50,000+ grant', 'a 50,000 + grant',
]
const ALSO_NONE = [
  'v1.5 ETH', 'A1,5 CHF', 'raised 2mining rigs', '300 $a', 'aUSD 5', 'A3CAD 300', 'A3TOP 50000', 'XTOP 50000', 'xTOP 50000', '$TOP 50000', 'top 50,000', '12 CHFs', '5 tokenized assets', '15 OPEN calls', 'a multimillion dollar idea', 'a subtreasury of 400,000', 'praised 40,000 times', 'a migrant of 20,000', '50,000 roundtable guests',
]
describe('each piece of it', () => {
  it.each(ALSO_SUMS.map(t => [t]))('a sum: %s', t => { expect(statesAmount(t)).toBe(true) })
  it.each(ALSO_NONE.map(t => [t]))('none: %s', t => { expect(statesAmount(t)).toBe(false) })
  it('a title as long as may be is read, what it grows into past that is not', () => { expect([statesAmount('a'.repeat(300)), statesAmount('\u00bd'.repeat(300)), statesAmount('\ufb03'.repeat(201))]).toEqual([false, true, true]) })
})
