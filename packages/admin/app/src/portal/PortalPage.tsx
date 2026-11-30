import { useEffect, useMemo, type ReactNode } from 'react'
import { AddressChip } from '../elements/atoms/AddressChip.tsx'
import { ChainList } from '../elements/atoms/ChainChip.tsx'
import { applyTheme } from '../theme.ts'
import { applyOrgTheme, applyStoredAppearance } from '../orgTheme.ts'
import { PortalBar } from './PortalBar.tsx'
import { ageText } from '../time.ts'
import { PreviewBanner } from './PreviewBanner.tsx'
import { PortalFoot } from './PortalFoot.tsx'
import { PortalSection } from './PortalSection.tsx'
import { PortalTop, membersHref } from './PortalTop.tsx'
import { Hero } from './Hero.tsx'
import { Ledger, WritingLedger } from './Ledger.tsx'
import { MapPlate, NETWORK_ANCHOR } from './MapPlate.tsx'
import { PoolCard } from './PoolCard.tsx'
import { SignerDots } from './SignerDots.tsx'
import { Docs } from './Docs.tsx'
import { Commons, commonsNav } from './Commons.tsx'
import { Funding } from './Funding.tsx'
import { Participate } from './Participate.tsx'
import { ProjectRows } from './ProjectRows.tsx'
import { Tooling } from './Tooling.tsx'
import { OrganisationRows } from './OrganisationRows.tsx'
import { RimRadial } from './RimRadial.tsx'
import { rimAnchors, rimModel } from './rimModel.ts'
import { boardName, portalLead, portalSections, rowAnchors, showsUnconfirmed, type PortalModel, type PortalSectionId } from './portal.ts'
import { networkPlate, portalSettings } from './settings.ts'

/** While the portal is drawn the page follows the reader's system light or dark (C-29): a `data-theme` the Hub keeps
 *  for this browser is taken off <html> — not forgotten, nothing is stored — and put back when the portal goes. A
 *  portal that offers its instance's themes (its bar's picker) draws the theme this browser chose there instead, as
 *  the inline script in index.html already did. Run in an effect only: on the server there is no document. */
function useSystemTheme(on: boolean, themed: boolean): void {
  useEffect(() => {
    if (!on) return
    const root = document.documentElement
    const kept = root.dataset.theme
    const keptOrg = root.dataset.orgTheme
    if (themed) applyStoredAppearance(root)
    else applyTheme(null, root)
    return () => {
      applyTheme(kept === 'light' || kept === 'dark' ? kept : null, root)
      if (themed) applyOrgTheme(keptOrg ? { id: keptOrg, scheme: kept === 'dark' ? 'dark' : 'light' } : null, root)
    }
  }, [on, themed])
}

/** The hats, flat in the tree's order, indented by level below the shallowest one (three steps at most). */
function Hats({ hats }: { hats: PortalModel['hats'] }) {
  const top = Math.min(...hats.map(h => h.level))
  return (
    <ul className="portal-hats">
      {hats.map((h, i) => (
        <li key={h.id ?? `${h.name}-${i}`} className="portal-hat" data-level={Math.min(3, Math.max(0, h.level - top))}>
          <span className="portal-hat-n">{h.name}</span>
          <span className="portal-hat-l">{h.open ? 'open' : h.line}</span>
        </li>
      ))}
    </ul>
  )
}

function Treasury({ treasury: t, hats, now }: { treasury: NonNullable<PortalModel['treasury']>; hats: PortalModel['hats']; now: Date }) {
  const signerHat = hats.find(h => /signer/i.test(h.name))
  const age = ageText(t.readAt, now)
  return (
    <div className="portal-cards">
      <article className="portal-card">
        <p className="portal-eyebrow">Signers</p>
        <SignerDots threshold={t.threshold} signers={t.signers} />
        <h3 className="portal-card-t">Any {t.threshold} of {t.signers}</h3>
        {signerHat && <p className="portal-card-p">Signers are whoever wears the {signerHat.name} hat.</p>}
      </article>
      <article className="portal-card">
        <p className="portal-eyebrow">Address</p>
        <AddressChip value={t.address} full />
        <ChainList chains={t.chains} />
        {age && <p className="portal-age">balances read <time dateTime={t.readAt} title={t.readAt} data-volatile="" suppressHydrationWarning>{age}</time></p>}
      </article>
    </div>
  )
}

function Main({ specimen, children }: { specimen: boolean; children: ReactNode }) {
  return specimen ? <div>{children}</div> : <main id="portal-main">{children}</main>
}

/** The portal (spec §12): the org's website, built from *public* records only — the caller passes a model that
 *  went through `publicOnly`. The top, the hero, the map plate (a DAO's map; a network's board, the macro picture of
 *  every home above its rim radial, the first numbered section), then the numbered sections that have public content
 *  (`portalSections`), then the foot. It reads nothing and writes nothing: no control on it changes anything, and
 *  nothing on it needs a member. It draws on the server as it does in the browser (`renderToString`, no `window`
 *  while drawing). `now` is the clock its read ages are told against; `notice` is a line above the top (the Hub's
 *  `/portal` says its values are fixtures). `specimen` draws it inside another page (/parts): no skip link, no `<main>`
 *  of its own, and the page's theme left alone. */
export function PortalPage({ model, now = new Date(), notice, specimen = false }: { model: PortalModel; now?: Date; notice?: ReactNode; specimen?: boolean }) {
  useSystemTheme(!specimen, (model.themes?.length ?? 0) > 0)
  const sections = portalSections(model, now)
  const settings = portalSettings(model)
  // a commons portal (`views: [commons]`) draws the Commons view, its sections first in the nav
  const commons = settings.views.includes('commons') ? model.commons : undefined
  // the rc top also links the board's plate, first: it is the Network section there (no rim radial follows it, whose id it would share)
  const board = networkPlate(model) ? [{ id: NETWORK_ANCHOR, name: boardName(model) }] : []
  const nav = [...(commons ? commonsNav(commons) : []), ...board, ...sections.filter(s => s.id !== 'writing').map(s => ({ id: s.id, name: s.nav }))]
  // a commons portal under the instance's bar has one bar, as the Commons site does: the sections go into it, there is
  // no portal top, and the notice is a quiet line over the hero, not a band
  const oneBar = !!model.bar && !!commons
  // The network's sections: the board's plate (unnumbered) under the hero, then Network, the rim radial (its organisations, people and projects
  // in its panels); Funding is early, its calls record rows; Docs & artifacts replaces Writing, its documents record
  // rows by kind; Ways to participate is last, the meeting calls and each organisation's way in. A record elsewhere
  // links to the panel row or node that holds it (`anchors`). Ideas are not drawn.
  // only what the rim radial draws is an anchor: with no network section (no project to show) a reference is plain text
  const network = sections.some(s => s.id === 'network')
  // the rc portal draws its board with no rim radial in its views, and a record's anchor is its row in Projects or
  // Organisations; any other portal keeps the board only beside its rim radial, as before
  const rimless = model.skin === 'rc' && !settings.views.includes('network')
  const anchors = useMemo(() => (network ? rimAnchors(rimModel(model)) : rimless ? rowAnchors(model) : new Set<string>()), [model, network, rimless])
  const members = showsUnconfirmed(model)
  const early = <span className="portal-pill">early</span>
  const tag: Partial<Record<PortalSectionId, ReactNode>> = { funding: early }
  const body: Partial<Record<PortalSectionId, () => ReactNode>> = {
    funding: () => <Funding funding={model.funding ?? []} proposals={model.proposals} joint={model.jointFundraising} projects={model.projects} matching={settings.matching} funds={model.funds} anchors={anchors} members={members} now={now} />,
    docs: () => <Docs documents={model.documents ?? []} projects={model.projects} organisations={model.organisations} first={settings.docsFirst} anchors={anchors} members={members} />,
    participate: () => <Participate model={model} />,
    who: () => <Hats hats={model.hats} />,
    fund: () => <>
      <div className="portal-cards">{model.pools.map(p => <PoolCard key={p.id ?? p.address} pool={p} />)}</div>
      {model.openNote && (
        <p className="portal-note"><span className="portal-pill">Open</span><span>{model.openNote.text.trim().replace(/\.$/, '')} — {model.openNote.id}.</span></p>
      )}
    </>,
    treasury: () => <Treasury treasury={model.treasury!} hats={model.hats} now={now} />,
    decisions: () => <Ledger decisions={model.decisions} />,
    writing: () => <WritingLedger writing={model.writing} />,
    projects: () => <ProjectRows model={model} anchors={anchors} />,
    tooling: () => <Tooling model={model} anchors={anchors} />,
    organisations: () => <OrganisationRows model={model} anchors={anchors} />,
  }
  return (
    <div className="portal-page">
      {/* the skip link and the bar share one child slot, so a portal without a bar draws exactly as before (useId) */}
      {model.bar
        ? <>{!specimen && <a className="skip" href="#portal-main">Skip to the portal</a>}<PortalBar bar={model.bar} themes={model.themes ?? []} nav={oneBar ? nav : []} /></>
        : !specimen && <a className="skip" href="#portal-main">Skip to the portal</a>}
      {notice !== undefined && !oneBar && <p className="portal-notice">{notice}</p>}
      <div className="portal">
        {!oneBar && <PortalTop org={model.org} nav={nav} members={model.skin === 'rc' ? null : membersHref(model.membersOrigin)} links={model.skin === 'rc' ? model.links : undefined} />}
        <Main specimen={specimen}>
          {notice !== undefined && oneBar && <p className="portal-shared">{notice}</p>}
          {model.preview && <PreviewBanner />}
          <Hero org={model.org} facts={model.facts} wide={network} skin={model.skin} />
          {/* one child slot for the plate or the Commons view, so a portal without the view draws exactly as before (useId) */}
          {commons ? <Commons commons={commons} /> : settings.views.includes('board') && (model.projects ? network || rimless : model.map.items.length > 0) && <MapPlate model={model} now={now} />}
          {sections.map(s => (s.id === 'network'
            ? <RimRadial key={s.id} model={model} now={now} name={s.name} no={s.no} />
            : (
              <PortalSection key={s.id} id={s.id} no={s.no} name={s.name} lead={portalLead(model, s.id)} tag={tag[s.id]}>
                {body[s.id]?.()}
              </PortalSection>
            )))}
        </Main>
        <PortalFoot also={model.also} daoUri={model.daoUri} hub={!commons} {...(model.skin === 'rc' ? { rc: { links: model.links, builtAt: model.builtAt, builtOn: model.builtOn, licence: model.licence } } : {})} />
      </div>
    </div>
  )
}
