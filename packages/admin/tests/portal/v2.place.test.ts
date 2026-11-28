import { describe, expect, it } from 'vitest'
import { admit } from '../../server/portal/v2/membrane.ts'

const A = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const place = (name: unknown) => (admit('read from Certified', { of: 'group', record: { did: A, name: 'G', place: { name }, short: { link: `https://certified.app/${A}` } } }) as { text?: string } | null)?.text

/** A group's published place is often a full address, and a street cannot be told from a town by its words. So only the
 *  country is drawn, and only when the last part of the place is one on a fixed list; otherwise no place is drawn. */
describe('a place on a page is a country, or nothing', () => {
  it('is the country at the end, whatever comes before it', () => {
    for (const [p, c] of [['Kitale, Kenya', 'Kenya'], ['22C3+324, Moses Example Road, Kitale, Kenya', 'Kenya'], ['12 Example Street, Springfield, USA', 'United States'], ['4228 Example Ave, Kansas City, MO 64105, United States', 'United States'],
      ['Rua das Flores 10, Pavia, Portugal', 'Portugal'], ['Rua das Flores, Portugal', 'Portugal'], ['Cocalzinho de Goiás, Brasil', 'Brazil'], ['CDMX, México', 'Mexico'], ['Example Valley Road, Upper Hutt 5371, New Zealand', 'New Zealand'],
      ['London, UK', 'United Kingdom'], ['Berlin, Deutschland', 'Germany'], ['Sarajevo, Bosna i Hercegovina', 'Bosnia & Herzegovina'], ['Bouaké, Côte d\'Ivoire', 'Côte d’Ivoire'], ['Tiendou, Guinée', 'Guinea'], ['Kenya', 'Kenya'], ['  Lima ,  Peru ', 'Peru']] as const) expect(place(p), p).toBe(c)
  })
  it('is nothing when the last part is not a country on the list', () => {
    for (const p of ['Example Street 4', '12 Example Street', 'Calle Principal', 'Rua das Flores, Pavia', '〒000-0000 東京都渋谷区１−２−３', 'Singapore 769287', 'manaus area rur', 'Farha', 'Atlanta, Georgia', 'Kenya Road', 'Road, Kenya 00100', 'someone@example.org', '+55 11 90000-0000', 'https://maps.example/1', '', ' ', ',', 42, null, undefined, {}, ['Kenya']]) expect(place(p), JSON.stringify(p)).toBeUndefined()
  })
  it('never draws a digit, a comma or anything the group wrote', () => {
    for (const p of ['1, Kenya', 'Plot 7 Secretville, Nairobi, Kenya', '<b>x</b>, Kenya', 'Secretville\nKenya']) { const c = place(p); expect(c ?? '', p).not.toMatch(/[\d,<>]|Secretville/) }
  })
})
