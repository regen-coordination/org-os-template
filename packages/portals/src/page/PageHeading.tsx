/** @jsxRuntime automatic */
/** @jsxImportSource react */
import type { ReactNode } from 'react'

/** The page's heading, the engine's own (line d, step 4): a portal's page is drawn on its own, never inside a gallery,
 *  so it is always the page's h1. A copy with an end: admin's design/PageHeading.tsx draws the same for the older
 *  portal and goes with it; tests/portal/engine.install.test.ts draws both and compares them until then. */
export function PageHeading({ className, id, children }: { className?: string; id?: string; children: ReactNode }) {
  return <h1 className={className} id={id}>{children}</h1>
}
