import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { admit } from '../../server/portal/v2/membrane.ts'

const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const place = (name: unknown) => (admit('read from Certified', { of: 'group', record: { did: A, name: 'G', place: { name }, short: { link: `https://certified.app/${A}` } } }) as { text?: string } | null)?.text

/** A group's published place is often a full address, and a street cannot be told from a town by its words. So only the
 *  country is drawn, and only when the last part of the place is one on a fixed list; otherwise no place is drawn. */
describe('a place on a page is a country, or nothing', () => {
  it('is the country at the end, whatever comes before it', () => {
    for (const [p, c] of [['Exampletown, Kenya', 'Kenya'], ['AAAA+AAA, Invented Road, Exampletown, Kenya', 'Kenya'], ['1 Invented Street, Exampletown, USA', 'United States'], ['1 Invented Avenue, Sampleville, XX 99999, United States', 'United States'],
      ['Rua Inventada 1, Vila Exemplo, Portugal', 'Portugal'], ['Rua Inventada, Portugal', 'Portugal'], ['Cidade Exemplo, Brasil', 'Brazil'], ['Ciudad Ejemplo, México', 'Mexico'], ['Invented Valley Road, Exampletown 9999, New Zealand', 'New Zealand'],
      ['Exampletown, UK', 'United Kingdom'], ['Beispielstadt, Deutschland', 'Germany'], ['Primjer, Bosna i Hercegovina', 'Bosnia & Herzegovina'], ['Villexemple, Côte d\'Ivoire', 'Côte d’Ivoire'], ['Villexemple, Guinée', 'Guinea'], ['Kenya', 'Kenya'], ['  Ejemplo ,  Peru ', 'Peru']] as const) expect(place(p), p).toBe(c)
  })
  it('is nothing when the last part is not a country on the list', () => {
    for (const p of ['Invented Street 1', '1 Invented Street', 'Calle Inventada', 'Rua Inventada, Vila Exemplo', '〒999-9999 見本県見本市０－０', 'Singapore 999999', 'an invented rural area', 'Exampleville', 'Exampletown, Georgia', 'Kenya Road', 'Road, Kenya 99999', 'someone@example.org', '+99 99 99999-9999', 'https://maps.example/1', '', ' ', ',', 42, null, undefined, {}, ['Kenya']]) expect(place(p), JSON.stringify(p)).toBeUndefined()
  })
  it('never draws a digit, a comma or anything the group wrote', () => {
    for (const p of ['1, Kenya', 'Plot 1 Secretville, Exampletown, Kenya', '<b>x</b>, Kenya', 'Secretville\nKenya']) { const c = place(p); expect(c ?? '', p).not.toMatch(/[\d,<>]|Secretville/) }
  })
})

/** Finding A5: these fixtures were once real addresses with a word changed. Every word and number a place fixture holds, here
 *  and in the other v2 tests, must be on this list of invented ones or be a country: a real one stops the test. */
describe('every place in a fixture is invented', () => {
  const INVENTED = new Set(`aaaa aaa invented road street avenue valley rural area exampletown sampleville exampleville example secretville plot place
    rua inventada vila exemplo cidade ciudad ejemplo calle beispielstadt primjer villexemple xx 見本県見本市 nowhere an x b g singapore georgia
    0 1 99 999 9999 99999 999999 99999-9999 kenya portugal brasil méxico mexico new zealand uk usa united states deutschland bosna i hercegovina côte
    d ivoire guinée peru venezuela private marker someone org https maps anexample`.split(/\s+/))
  const words = (t: string) => t.replace(/\$\{M\}/g, ' ').replace(/\\n/g, ' ').replace(/[<>/〒０－+@.:’'\\,，]/g, ' ').toLowerCase().split(/[\s-]+/).filter(Boolean)
  const strays = (src: string, file: string) => {
    const found: string[] = [...src.matchAll(/place: \{ name: (?:`([^`]*)`|'([^']*)'|"([^"]*)")/g)].map(m => m[1] ?? m[2] ?? m[3] ?? '')
    if (file === 'v2.place.test.ts') found.push(...[...src.slice(src.indexOf('for (const [p, c] of ['), src.indexOf('/** Finding A5')).matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(m => m[1]!).filter(t => !/^(Kenya|Portugal|Brazil|Mexico|Peru|Guinea|Germany|United States|United Kingdom|New Zealand|Bosnia & Herzegovina|Côte d’Ivoire)$/.test(t) && !/^(is |never )/.test(t)))
    return found.flatMap(words).filter(w => !INVENTED.has(w))
  }
  it('no stray word or number in any of them', () => {
    const dir = new URL('.', import.meta.url)
    const files = readdirSync(dir).filter(f => /^v2\..*\.test\.ts$/.test(f))
    expect(files.length).toBeGreaterThan(20)
    for (const f of files) expect(strays(readFileSync(new URL(f, dir), 'utf8'), f).length, `${f} holds a place word that is not on the invented list`).toBe(0)
  })
  it('can fail', () => {
    const KEY = ['place:', '{', 'name:'].join(' ') // in pieces, so that this file's own scan does not read the examples
    expect(strays(`{ ${KEY} 'Unlisted Lane 42, Kenya' } }`, 'x')).toEqual(['unlisted', 'lane', '42'])
    expect(strays(`{ ${KEY} "ZZZZ+ZZZ, Exampletown, Kenya" } }`, 'x')).toEqual(['zzzz', 'zzz'])
  })
})
