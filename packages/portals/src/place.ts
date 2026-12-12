/** Where a group is, as a page may say it: its country, or nothing. What a group publishes as its place is often a full
 *  address, sometimes a home, and a street cannot be told from a town by its words. So the rule does not try: the last part
 *  of the place must be a country on a fixed list, and only that country is returned, in the list's own spelling. */
const key = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()

/** Two-letter codes that are not a country on their own, and one whose name is also another place's (Georgia). */
const NOT = new Set(['EU', 'EZ', 'UN', 'ZZ', 'XA', 'XB', 'QO', 'GE'])
const COUNTRIES = (() => {
  const en = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }), map = new Map<string, string>(), A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const others = ['pt', 'es', 'fr', 'de', 'it', 'nl', 'id', 'sw', 'bs', 'tr', 'pl'].map(l => new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }))
  const codes: string[] = []
  for (const a of A) for (const b of A) if (!NOT.has(a + b) && en.of(a + b)) codes.push(a + b)
  for (const c of codes) map.set(key(en.of(c)!), en.of(c)!)
  // another language's word for a country, unless English already uses it for a different one
  for (const l of others) for (const c of codes) { const n = l.of(c); if (n && !map.has(key(n))) map.set(key(n), en.of(c)!) }
  for (const [n, c] of [['usa', 'US'], ['u.s.a.', 'US'], ['united states of america', 'US'], ['uk', 'GB'], ['england', 'GB'], ['scotland', 'GB'], ['wales', 'GB'], ["cote d'ivoire", 'CI'], ['ivory coast', 'CI'], ['vietnam', 'VN'], ['viet nam', 'VN'], ['czech republic', 'CZ'], ['turkey', 'TR'], ['aotearoa new zealand', 'NZ']] as const) map.set(n, en.of(c)!)
  for (const n of ['georgia', 'jersey']) map.delete(n) // a state, and part of another's name
  return map
})()

export function countryOf(place: unknown): string | undefined {
  if (typeof place !== 'string') return undefined
  return COUNTRIES.get(key(place.split(',').pop()!))
}
