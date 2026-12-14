// An app of two lines, for engine.install.test.ts to bundle: the Hub's React draws a component of the engine's.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Counted } from '@org-os/portals/installed'

createRoot(document.getElementById('root')!).render(createElement(Counted, { source: 'title: Seeds' }))
