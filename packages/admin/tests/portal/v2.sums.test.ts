import { describe, expect, it } from 'vitest'
import { statesAmount } from '../../server/portal/v2/titles.ts'

// Ways a title states a sum that the first rule let through (found on 30 Nov 2026 by reading 1,507 real titles), and what is none.
const SUMS = [
  '865,000+ DAI raised', '1M+ USD in a year', '5k+ dollars', '865,000 + DAI', '~300,000 MCO2 in a treasury', 'Over 3 million tokens issued', '~300,000 (~10%) in a treasury', '500 xDAI', '20 wxDAI a month', '100 €', '100€ each', '80 £', '2.5m $', '12 000 euros', '12’000 dollars', '10–20 ETH', '10-20 ETH', '2,5 mil reais', '1.2mn USD', '3bn dollars',
  '5 USDT', '300 cREAL', '300 cKES', 'US$ 40', 'US$40', 'USD5000', 'EUR5', '1,000 KLIMA', '40 BCT', '40 NCT', '7 stETH', '9 rETH', 'R$1.200', '5 Euro', '5 EUROS', '40 USD-worth', '15 USD.', '(15 DAI)', '1.5 million USD', '1,5 million euros', '25K USDC', '$.50', '$ 12', '≈ 40 dollars', '40 US dollars', '40 Canadian dollars', '300 pesos', '40 million pesos', '2 lakh rupees',
  '300,000 in the treasury', '672k of its treasury', 'a treasury of 400,000', 'raised 40,000', 'a 50,000 grant', 'a grant of 20,000', 'Raises 1.2M', 'a 250k seed round', '1 million dollar market', 'multi-billion-dollar flows',
]
const NONE = [
  '$ReFi token announced', '$EARTH Coin', 'ECORISE DAO ($ECO / $RISE)', 'GG21 (August 2024)', 'Grants Round 15 (Sept 2022)', 'Optimism Retro Funding Round 4 (On-chain Builders, May 2024)', 'A grant wave of 14 recipients, Feb 2023', 'First grant wave (14 recipients), as of Feb 2023', 'VM0044', 'ERC721A', 'The first 90 days', '24 initiatives', '25M of ~1B credits', '4M+ Amazon credits', '672k HFC-23 credits from the BCT pool', '2,500+ Lex Icons', '15 million hectares', '250k tonnes of carbon', '100M hectares restored', '40+ participants, 1000 trees', 'a 2023 bar', '5.8M supporters', 'an 80/20 revenue split', '~2% of philanthropic funding', '90% of gross transaction value', '150+ countries, 100+ venture-funded projects', 'ReFi Podcast S2E18', 'Celo 2.0', '15 op-eds', '12 bread ovens', 'Web3 in 2030', 'A treasury in 3 steps', 'The grant of 2022', 'raised beds in 2021', 'a pool of 12 nodes', 'Funding winter, Q4 2022', '9 stewards across three funding categories', 'a token for 2 forests', 'Token launch 2024', 'GG18, Optimism, 15–29 August 2023', 'Arbitrum 2023', 'Live since 2026-06-16', '20 ways to fund', '18–24-month runway',
]
describe('what states a sum', () => {
  it.each(SUMS.map(t => [t]))('%s', t => { expect(statesAmount(t)).toBe(true) })
  it.each(SUMS.map(t => [t]))('in a sentence: %s', t => { expect(statesAmount(`A claim, that ${t}, as they say (2023)`)).toBe(true) })
})
describe('what states none', () => {
  it.each(NONE.map(t => [t]))('%s', t => { expect(statesAmount(t)).toBe(false) })
  it('nothing, or an empty title', () => { expect([undefined, '', ' '].map(statesAmount)).toEqual([false, false, false]) })
})
