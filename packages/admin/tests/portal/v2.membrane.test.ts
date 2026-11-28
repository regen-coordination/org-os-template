import { describe, expect, it } from 'vitest'
import type { Admitted, WallItem } from '../../app/src/portal/wall/wall.model.ts'
import { admit, readList, whyOf } from '../../server/portal/v2/membrane.ts'

describe('the membrane', () => {
  it('readList admits each item of the portal file, in order, saying why', () => {
    const items = readList({ list: [{ title: 'A' }, { title: 'B', href: 'https://example.org' }] })
    expect(items).toEqual([{ title: 'A' }, { title: 'B', href: 'https://example.org' }])
    expect(items.map(whyOf)).toEqual(['in the portal file', 'in the portal file'])
  })

  it('readList copies: a later change to the file object does not reach the page', () => {
    const spec = { list: [{ title: 'A' }] }
    const items = readList(spec)
    spec.list[0]!.title = 'changed'
    expect(items[0]!.title).toBe('A')
  })

  it('an object nobody admitted has no reason', () => {
    expect(whyOf({ title: 'x' })).toBeUndefined()
  })

  it('admit refuses what is not an item', () => {
    expect(() => admit(null as unknown as object, 'in the portal file')).toThrow('not an item')
    expect(() => admit([] as unknown as object, 'in the portal file')).toThrow('not an item')
  })

  it('a raw record does not type as admitted (tsc pins this line)', () => {
    // @ts-expect-error a plain object is not Admitted: only admit() makes one
    const raw: Admitted<WallItem> = { title: 'x' }
    expect(whyOf(raw)).toBeUndefined()
  })
})
