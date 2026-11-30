/** The public preview's one banner, the first thing inside <main>: the page is the public shape with the unconfirmed
 *  drawn dashed, and it is never published or indexed. */
export const PREVIEW_BANNER = 'Preview — not public. Dashed entries are not yet confirmed.'

export function PreviewBanner() {
  return <p className="portal-preview" role="note">{PREVIEW_BANNER}</p>
}
