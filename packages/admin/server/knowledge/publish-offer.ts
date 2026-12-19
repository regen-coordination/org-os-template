/** Whether the Hub offers 'publish' for a library, and what it says where it does not (LIBRARY.md section 2, L2 item 5).
 *  Only a public plane publishes; a private library and a canon are told the sequence in plain words. */

export const PRIVATE_SEQUENCE = 'This library is private, so it is not published from here. To publish it, name a public plane for it in kms.yaml, export it into that plane, then publish from the plane.'
export const canonSequence = (plane: string): string => `This library is a canon, so it is not published from here. To publish it, export it into its public plane (${plane}), then publish from the plane.`

/** The library's plane role, read as kms's own planeRole reads it (packages/org-os-kms/src/planes/role.mjs), synchronously
 *  so the operations catalogue can ask it; a test holds the two equal over one table. Where kms refuses the setting, this
 *  throws too. */
export function offerRole(config: unknown): 'canon' | 'public' | null {
  const planes = (config as { planes?: any } | null | undefined)?.planes // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!planes) return null
  const isCanon = Boolean(planes.public?.instance)
  if (planes.role !== undefined && planes.role !== 'public') throw new Error(`kms.yaml: planes.role is ${JSON.stringify(planes.role)}: the only value is "public"`)
  if (isCanon && planes.role === 'public') throw new Error('kms.yaml: planes declares both a public plane and role: public')
  return isCanon ? 'canon' : planes.role === 'public' ? 'public' : null
}

/** Why the Hub does not offer publish for this library, in plain words, or null where it does (a public plane). A setting
 *  kms refuses is said in its own words. */
export function publishNotOffered(config: unknown): string | null {
  let role: 'canon' | 'public' | null
  try { role = offerRole(config) } catch (err) { return `${(err as Error).message}, so this library is not published from here.` }
  if (role === 'public') return null
  if (role === 'canon') {
    const plane = (config as { planes: { public: { instance: unknown } } }).planes.public.instance
    return canonSequence(typeof plane === 'string' ? plane : 'its public plane')
  }
  return PRIVATE_SEQUENCE
}
