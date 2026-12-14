/** Line d, first commit: the engine has an install of its own, so a file here may import `react`, `react-dom/server` and
 *  `yaml`. This is the smallest one that imports all three. It is on no page: it is here for the tests that hold the
 *  install to what it must give (one React in anything that renders together, C1 and C2), and goes when the page itself
 *  arrives and holds them to it. */
import { createElement, useState } from 'react'
import { renderToString } from 'react-dom/server'
import { parse } from 'yaml'

/** A title from a little yaml, and how often it was pressed: a hook, which only works where there is one React. */
export function Counted({ source }: { source: string }) {
  const { title } = parse(source) as { title: string }
  const [n, setN] = useState(0)
  return createElement('button', { type: 'button', onClick: () => setN(n + 1) }, `${title}: ${n}`)
}

/** The same, drawn on the server. What the engine draws there it draws itself, with the React beside it. */
export const drawn = (source: string): string => renderToString(createElement(Counted, { source }))
