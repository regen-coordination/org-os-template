/** The membrane in code (spec 2026-11-27 §3.4). An item reaches a board only as `Admitted`, and `admit` is its only
 *  maker: each source adapter calls it with the reason the item may be shown. A config names a source kind, never a
 *  reader, so nothing in a portal file can reach a record the adapters would not let through. */
import type { Admitted, WallItem, Why } from '../../../app/src/portal/wall/wall.model.ts'
import type { ListItem } from './shape.ts'

const reasons = new WeakMap<object, Why>()

/** Let one item through, saying why. The item is copied, so what the page draws is what was admitted. */
export function admit<T extends object>(item: T, why: Why): Admitted<T> {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) throw new TypeError(`admit: ${JSON.stringify(item)} is not an item`)
  const copy = { ...item }
  reasons.set(copy, why)
  return copy as Admitted<T>
}

/** Why an item was let through; undefined for anything `admit` did not make. */
export const whyOf = (item: object): Why | undefined => reasons.get(item)

/** The `list` source: items written in the portal file itself. Everything in a portal file is published with it. */
export function readList(spec: { list: ListItem[] }): Admitted<WallItem>[] {
  return spec.list.map(i => admit<WallItem>({ ...i }, 'in the portal file'))
}
