import type { PortalModel } from './portal.ts'
import { PageHeading } from '../design/PageHeading.tsx'

/** The tagline with its phrase in moss italic: the one `<em>` of the H1. A phrase the tagline does not hold follows
 *  it; an empty phrase leaves the tagline plain. */
function Tagline({ tagline, phrase }: { tagline: string; phrase: string }) {
  const p = phrase.trim()
  if (!p) return <>{tagline}</>
  const at = tagline.indexOf(p)
  if (at < 0) return <>{tagline} <em>{p}</em></>
  return <>{tagline.slice(0, at)}<em>{p}</em>{tagline.slice(at + p.length)}</>
}

/** The hero (§12.2): two columns, 1.25 : 1, bottom-aligned (one under 900px); a network's (`wide`) gives its headline
 *  the room v5 did, 2.2 : 1, so a two-sentence tagline sets in three lines at 1440. The eyebrow in Mono ("A network
 *  cooperative · since 2024"), the H1 in the portal's display size with one moss phrase; then the description (not again
 *  when it is the tagline itself) and the facts, each a Fraunces figure over a mute label. */
export function Hero({ org, facts, wide = false, skin }: { org: PortalModel['org']; facts: PortalModel['facts']; wide?: boolean; skin?: string }) {
  if (skin === 'rc') return <RcHero org={org} facts={facts} />
  const eyebrow = [org.kind?.trim() || null, org.since ? `since ${org.since}` : null].filter(Boolean).join(' · ')
  return (
    <div className={wide ? 'portal-hero portal-hero-wide' : 'portal-hero'}>
      <div>
        {eyebrow && <p className="portal-eyebrow">{eyebrow}</p>}
        <PageHeading className="portal-h1"><Tagline tagline={org.tagline} phrase={org.phrase} /></PageHeading>
      </div>
      <div>
        {org.description && org.description.trim() !== org.tagline.trim() && <p className="portal-desc">{org.description}</p>}
        {facts.length > 0 && (
          <ul className="portal-facts">
            {facts.map(f => <li key={f.label} className="portal-fact"><span className="portal-fact-f">{f.figure}</span> <span className="portal-fact-l">{f.label}</span></li>)}
          </ul>
        )}
      </div>
    </div>
  )
}

/** The rc hero (spec 2026-11-12 §5.2): a static band in the brand gradient, the H1 the org's name with the tagline
 *  exactly as written beneath it (a paragraph, not a heading, with no emphasised phrase), the one plain line on what it
 *  is, and the facts. Nothing moves. */
function RcHero({ org, facts }: { org: PortalModel['org']; facts: PortalModel['facts'] }) {
  return (
    <div className="portal-hero portal-hero-rc">
      <div>
        {org.mark && <img className="portal-hero-mark" src={org.mark} alt="" />}
        <PageHeading className="portal-h1">{org.name}</PageHeading>
        <p className="portal-sub">{org.tagline}</p>
      </div>
      <div>
        {org.description && org.description.trim() !== org.tagline.trim() && <p className="portal-desc">{org.description}</p>}
        {facts.length > 0 && (
          <ul className="portal-facts">
            {facts.map(f => <li key={f.label} className="portal-fact"><span className="portal-fact-f">{f.figure}</span> <span className="portal-fact-l">{f.label}</span></li>)}
          </ul>
        )}
      </div>
    </div>
  )
}
