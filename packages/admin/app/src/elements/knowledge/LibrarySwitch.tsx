import { useLocation } from 'wouter'
import { Seg } from '../../design/Seg.tsx'

type At = 'yours' | 'across'
const HREF: Record<At, string> = { yours: '/c/knowledge', across: '/c/knowledge/across' }

/** The knowledge page's two views (the window, W1): the group's own library, and the library across groups. */
export function LibrarySwitch({ at }: { at: At }) {
  const [, go] = useLocation()
  return (
    <Seg<At> label="Library" value={at} onChange={v => { if (v !== at) go(HREF[v]) }}
      options={[{ value: 'yours', label: 'Your library' }, { value: 'across', label: 'Across groups' }]} />
  )
}
