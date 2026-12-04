/** Draft 007: a visit to an open proposal the Hub has not built yet answers at once that it is being built, and the Hub
 *  builds it in the background. A case that reads what the page draws visits again until it is built (a few seconds at
 *  most), as the page does when it is told. */
const BEING = /is being built, and this page shows it when it is\.$/

/** `visit` again until its answer is no longer "being built"; that answer, whole. */
export async function settled<T>(visit: () => Promise<T>, noteOf: (v: T) => unknown = v => (v as { note?: unknown } | null)?.note): Promise<T> {
  for (let i = 0; ; i++) {
    const v = await visit()
    const note = noteOf(v)
    if (!(typeof note === 'string' && BEING.test(note)) || i >= 400) return v
    await new Promise(r => setTimeout(r, 25))
  }
}

/** The same for a visit that answers a Response: the last one, its body unread. */
export async function untilBuilt(visit: () => Promise<Response> | Response): Promise<Response> {
  const r = await settled(async () => { const res = await visit(); const text = await res.text(); return { res, text } }, ({ text }) => { try { return (JSON.parse(text) as { note?: unknown } | null)?.note } catch { return undefined } })
  return new Response(r.text, { status: r.res.status, headers: r.res.headers })
}
