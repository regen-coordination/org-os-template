import { useEffect, useState } from 'react'
import { Redirect, Route, Switch, useLocation, useSearch } from 'wouter'
import { Shell, useFrame } from './design/Shell.tsx'
import Nav, { HouseBottom } from './Nav.tsx'
import ReadOnlyNotice from './ReadOnly.tsx'
import Inspector from './inspector/Inspector.tsx'
import { InspectorProvider } from './inspector/InspectorContext.tsx'
import { PanelProvider, usePanel } from './parts/panels.tsx'
import { LiveRegion } from './parts/live.tsx'
import { ProposalRedirect, RegistryRedirect, ToBoard } from './redirects.tsx'
import { BoardPage } from './boards/Board.tsx'
import { BlockSettings } from './boards/BlockSettings.tsx'
import { useArrangeDraft, arrangeStore } from './boards/arrangeStore.ts'
import NotFound from './pages/NotFound.tsx'
import Boards from './pages/Boards.tsx'
import Activity from './pages/Activity.tsx'
import Library from './pages/Library.tsx'
import Commons from './pages/Commons.tsx'
import Entry from './pages/Entry.tsx'
import CommonsSetup from './pages/CommonsSetup.tsx'
import Review from './pages/Review.tsx'
import Load from './pages/Load.tsx'
import Publish from './pages/Publish.tsx'
import RegistryList from './pages/RegistryList.tsx'
import AllRecords from './pages/AllRecords.tsx'
import RecordPage from './pages/Record.tsx'
import Governance from './pages/Governance.tsx'
import ProposalPage from './pages/Proposal.tsx'
import NewRecord from './pages/NewRecord.tsx'
import Changes from './pages/Changes.tsx'
import SignInPage from './pages/SignInPage.tsx'
import { SessionProvider } from './session/session.ts'
import { useHouseSource } from './session/houseSource.ts'
import Needs from './pages/Needs.tsx'
import Systems from './pages/Systems.tsx'
import MapTheRest from './pages/MapTheRest.tsx'
import Federation from './pages/Federation.tsx'
import Network from './pages/Network.tsx'
import Across from './pages/Across.tsx'
import Shelf from './pages/Shelf.tsx'
import Portals from './pages/Portals.tsx'
import PortalScreen from './pages/PortalScreen.tsx'
import Roles from './pages/Roles.tsx'
import AccountLinks from './pages/AccountLinks.tsx'
import NetworkAccounts from './pages/NetworkAccounts.tsx'
import NetworkAccount from './pages/NetworkAccount.tsx'
import SignOutPage from './pages/SignOutPage.tsx'
import AtmospherePage from './pages/AtmospherePage.tsx'
import Workspace from './pages/Workspace.tsx'
import PagePage from './workspace/PagePage.tsx' // DAO-OS L6 Task 16: /p/:id
import CollectionPage from './workspace/CollectionPage.tsx' // DAO-OS L6 Task 17: /c/:collection, /c/:collection/:view
import { pageThread } from './workspace/ConversationThread.tsx' // DAO-OS L6 Task 18: a page's comment thread
import { useMentionNeeds } from './workspace/mentionNeeds.ts' // DAO-OS L6 Task 18: the top bar's unread mentions
import SourcesPage from './workspace/SourcesPage.tsx' // DAO-OS L6 Task 19: /sources
import FilePage from './workspace/FilePage.tsx' // DAO-OS L6 Task 19: /files/*, the source editor
import { filesPathOf } from './workspace/files.ts'
import { useQuery } from '@tanstack/react-query' // DAO-OS L6 Task 16: a page's title in the path
import { api } from './api.ts'
import Tray from './changes/Tray.tsx'
import ProposePanel from './changes/ProposePanel.tsx'
import { sectionById } from './sections.ts'
import { safeDecode } from './hrefs.ts'
import { sectionBoardId } from '../../lib/board-query.mjs'
import PartsPage, { PartsGroupPage } from './parts/PartsPage.tsx'
import WizardPage from './wizards/WizardPage.tsx'
import Compose from './pages/Compose.tsx'
import Deploy from './pages/Deploy.tsx'
import Palette from './palette/Palette.tsx'
import { KeyMap } from './keys/KeyMap.tsx'
import { HouseKeys } from './keys/useHouseKeys.ts'
import { useServerEvents } from './ws.ts'
import { useResources, useStatus } from './queries.ts'
import { applySkin, chosenSkin } from './skin.ts'
import { applyStoredAppearance } from './orgTheme.ts'
import { ViewAsBand, ViewAsProvider, useCanWrite, useViewer, useVisibilitySource } from './viewAs/ViewAs.tsx'
import { TopBar } from './frame/TopBar.tsx'
import { PhoneBar } from './frame/PhoneBar.tsx'
import { SitesBar } from './frame/SitesBar.tsx'
import { namedIn, pathOf } from './frame/path.ts'
import { useEntryOfResources } from './blocks/entries.ts'
import { shownName } from './record/restricted.ts'
import { useRouteFocus } from './frame/useRouteFocus.ts'
import { useBoards } from './boards/queries.ts'
import { PortalPage } from './portal/PortalPage.tsx'
import SignInLinkPage from './pages/SignInLinkPage.tsx'
import Launcher from './launcher/Launcher.tsx'
import type { PortalModel } from './portal/portal.ts'
import { PORTAL_PUBLIC } from './test/fixtures/house/portal.ts'
import { FIXED_NOW } from './test/fixtures/parts.ts'

/** The right slot: the proposal panel while proposing, block settings while arranging, else the inspector (contract: one panel per slot). A
 *  removed block, or a draft that ended (Done, Cancel, leaving the board), takes its settings with it, so
 *  the Escape stack never holds a hidden panel. A preview takes the proposal panel with it, as it takes the tray:
 *  no write form stays open under "Nothing can be changed here" (§5.9, C-23). */
function RightSlot() {
  const right = usePanel('right')
  const draft = useArrangeDraft()
  const canWrite = useCanWrite()
  const blockId = right.openId?.startsWith('block-settings:') ? right.openId.slice('block-settings:'.length) : null
  const gone = blockId !== null && !draft?.board.blocks.some(b => b.id === blockId)
  useEffect(() => { if (gone) right.close() }, [gone])
  useEffect(() => { if (right.openId === 'propose' && !canWrite) right.close() }, [right.openId, canWrite])
  // A preview ends an arrange (C6, C-23): its draft is not edited under "Nothing can be changed here" — Done would
  // stage it — so the draft ends where the viewer becomes a preview, and an open Block settings (which writes the
  // draft on every keystroke) closes with it. One place, both symptoms.
  useEffect(() => {
    if (canWrite) return
    if (arrangeStore.get() !== null) arrangeStore.end()
    if (right.openId?.startsWith('block-settings:')) right.close()
  }, [canWrite, right.openId])
  if (right.openId === 'propose') return <ProposePanel />
  return blockId !== null ? <BlockSettings blockId={blockId} /> : <Inspector />
}

/** The top bar — or on the phone the phone bar — its path named from what the client already holds: a record's
 *  name, a board's name. The path's last place is the page: it titles the document and the phone bar, and a
 *  route change moves focus to the page's h1 (§5.11). */
function HouseTop() {
  const resources = useResources().data ?? []
  const boards = useBoards().data ?? []
  const [location] = useLocation()
  const { mode, org } = useFrame()
  const { visible } = useViewer()
  const source = useVisibilitySource()
  const names: Record<string, string> = {}
  for (const b of boards) names[b.id] = b.name
  // a record by its resource id, `<kind>:<id>` (E-64): two kinds' records may share a bare id. Only the records the
  // viewer may see lend their names: previewing as Public, a members' record is named by its id (C11: the route shots
  // showed a proposal's title in the path over "this proposal is not shown"). Only the record the path names lends
  // one, read through its file entry: a name the gate marks restricted is "<hat> only", and until the entry has
  // answered the record is named by its id, so the raw name never titles the document (D-12, E-70).
  const at = namedIn(location)
  const named = visible(resources).filter(r => r.id === at)
  const entries = useEntryOfResources(named)
  if (!entries.pending) for (const r of named) names[r.id] = shownName(r, entries.entryOf(r), source)
  // --- DAO-OS L6 Task 16: a page is named by its title (/p/:id), read only while one is open
  const pages = useQuery({ queryKey: ['pages'], queryFn: api.pages, retry: false, enabled: location.startsWith('/p/') }).data ?? []
  for (const p of pages) names[p.id] = p.title || p.id
  // --- end L6 Task 16
  // --- DAO-OS L6 Task 17: a collection is named by its name (/c/:collection), its view by the collection's and its own
  const collections = useQuery({ queryKey: ['collections'], queryFn: api.collections, retry: false, enabled: location.startsWith('/c/') }).data?.collections ?? []
  const atCollection = /^\/c\/([^/?#]+)(?:\/([^/?#]+))?/.exec(location)
  // /c/knowledge/* are the commons' own pages (kms-admin), not a collection's views: the path names them by their places
  if (atCollection && atCollection[1] !== 'knowledge') {
    const id = safeDecode(atCollection[1]!)
    const def = collections.find(d => d.id === id)
    const name = def?.name ?? ({ tasks: 'Tasks', meetings: 'Meetings' } as Record<string, string>)[id] ?? id
    names[id] = name
    if (atCollection[2]) { const v = safeDecode(atCollection[2]); names[v] = `${name} · ${def?.views?.find(x => x.id === v)?.name ?? v.charAt(0).toUpperCase() + v.slice(1)}` }
  }
  // --- end L6 Task 17
  // a wizard is named by its title (/wizards/:id), from the read its page makes (walk M14: the path said its id)
  const atWizard = /^\/wizards\/([^/?#]+)/.exec(location)
  const wizardId = atWizard ? safeDecode(atWizard[1]!) : ''
  const wizard = useQuery({ queryKey: ['wizard', wizardId], queryFn: () => api.wizard(wizardId), retry: false, enabled: wizardId !== '' }).data
  if (wizard && wizardId !== '') names[wizardId] = wizard.title
  const orgName = org?.name ?? 'org-os'
  const page = pathOf(location, names).at(-1)?.label ?? orgName
  useRouteFocus(page, orgName)
  const unread = useViewer().visible(useMentionNeeds(new Date())).length > 0 // DAO-OS L6 Task 18: unread mentions wait (§8.3), as previewed
  return mode === 'phone' ? <PhoneBar org={org ?? { name: orgName, mark: null }} title={page} /> : <TopBar names={names} unread={unread} />
}

/** The Changes tray docked under every page but /changes, which draws it whole (the two would be one change twice). */
function Dock() {
  const [location] = useLocation()
  return location === '/changes' ? null : <Tray />
}

const FIXTURE_NOTICE = 'Sample values: this portal is drawn from fixtures. The real one is built from the org’s public records.'
const MEMBERS_BANNER = "Members' preview: every entry is shown, and the ones not yet confirmed are labelled. This view is not public."
/** A commons portal's members view has no unconfirmed entries to label: it is the same page, shared behind a sign-in. */
export const COMMONS_MEMBERS_BANNER = 'Shared behind a sign-in: this page is not public.'
const NO_MEMBERS_PREVIEW = "This Hub has no members' preview, so this is the public view."
const MEMBERS_REFUSED = 'The members’ preview is not open to you here, so this is the public view.'

type PortalAnswer = { model: PortalModel | null; line: string | null; members: boolean; at: Date }

/** What the public view says of entries the people list kept back for a name (GET /api/portal's count, never drawn). */
const heldLine = (model: PortalModel | null): string | null => {
  const n = (model as { heldForNames?: unknown } | null)?.heldForNames
  return typeof n === 'number' && n > 0 ? `${n} ${n === 1 ? 'entry' : 'entries'} kept back for a name.` : null
}
/** What the public view says the one matcher keeps back from the public site, by reason (LIB5 K6): the build's lines. */
const keptLine = (model: PortalModel | null): string | null => {
  const lines = (model as { keptBack?: unknown } | null)?.keptBack
  return Array.isArray(lines) && lines.length && lines.every(l => typeof l === 'string') ? lines.join(' ') : null
}

/** What /portal draws: with ?view=members the members' model; refused, or a Hub without the map, the public one with a
 *  line saying so. `{ configured: false }` or a failure is no model: the fixtures draw instead. */
async function readPortal(members: boolean, portal: string | undefined): Promise<PortalAnswer> {
  const take = (a: PortalModel | { configured: false }): PortalModel | null => ('configured' in a ? null : a)
  const at = new Date()
  let line: string | null = null
  if (members) {
    try {
      const model = take(await api.portalMembers(portal))
      if (model) return { model, line: null, members: true, at }
      line = NO_MEMBERS_PREVIEW
    } catch { line = MEMBERS_REFUSED }
  }
  try { return { model: take(await api.portal(portal)), line, members: false, at } } catch { return { model: null, line, members: false, at } }
}

/** The portal at /portal, outside the frame: no sidebar, no tray, nothing that needs a member (§12). It is drawn from the
 *  instance's own model (GET /api/portal; ?view=members is the members' preview, GET /api/portal/members; ?portal=<name>
 *  one of its portals, else its first). An instance without the network map, or a build that fails, draws the fixtures
 *  and says so. A Hub with a portal origin (hosted, ORG_OS_PORTAL_ORIGIN) sends /portal and /door to the real portal,
 *  built from the org's public records (server/portal/), before the app is served, and links to it (D-5). */
function PortalRoute() {
  const params = new URLSearchParams(useSearch())
  const members = params.get('view') === 'members'
  const portal = params.get('portal') || undefined
  // Not a query: /portal is outside the Hub's providers, and the page needs no cache, only the one read per view.
  const [answered, setAnswered] = useState<{ members: boolean; portal: string | undefined; answer: PortalAnswer } | null>(null)
  useEffect(() => {
    let live = true
    void readPortal(members, portal).then(answer => { if (live) setAnswered({ members, portal, answer }) })
    return () => { live = false }
  }, [members, portal])
  const answer = answered && answered.members === members && answered.portal === portal ? answered.answer : undefined
  const model = answer ? (answer.model ?? PORTAL_PUBLIC) : null
  useEffect(() => { if (model) document.title = model.org.name }, [model])
  const notice = answer
    ? [answer.model ? answer.line : null, heldLine(answer.model), keptLine(answer.model), answer.members ? (answer.model?.commons ? COMMONS_MEMBERS_BANNER : MEMBERS_BANNER) : null, answer.model ? null : FIXTURE_NOTICE].filter(Boolean).join(' ') || undefined
    : undefined
  // /portal is outside the Hub's frame (which mounts the page's live region in PanelProvider), so it carries its own:
  // the portal's Copy says "Copied 0x…" to someone (4.1.3, B4). The two are never mounted at once.
  return <>
    {model && <PortalPage model={model} now={answer?.model ? answer.at : FIXED_NOW} notice={notice} />}
    <LiveRegion />
  </>
}

/** /sign-in/link (Lane 3 Task 10): the emailed link's page, drawn alone like the portal — before sign-in nothing of the
 *  frame would read. */
function SignInLinkRoute() {
  const org = useStatus().data?.org ?? 'org-os'
  useEffect(() => { document.title = `Sign in · ${org}` }, [org])
  return <SignInLinkPage org={org} />
}

/** The portal's old address (it was "the public door" until 2026-11-05, PF-R118): /door, and anything under it. */
const OLD_PORTAL = /^\/door(?=\/|$)/

/** /portal is the portal, drawn alone, and so is /sign-in/link; /door lands on /portal in place of itself, its query
 *  kept, so an old link still lands; every other route is the Hub, in its frame. */
export default function App() {
  const [location] = useLocation()
  const search = useSearch()
  if (OLD_PORTAL.test(location)) return <Redirect to={location.replace(OLD_PORTAL, '/portal') + (search ? `?${search}` : '')} replace />
  // /launch is the launcher, drawn alone too: it has no instance behind it, so HubApp (which calls the instance's APIs) never mounts.
  if (location === '/launch') return <Launcher />
  return location === '/portal' ? <PortalRoute /> : location === '/sign-in/link' ? <SignInLinkRoute /> : <HubApp />
}

function HubApp() {
  useServerEvents()
  // An instance theme chosen here (orgTheme.ts) carries its scheme: it wins over the light or dark choice, as the inline
  // script in index.html already drew it.
  useEffect(() => { applyStoredAppearance(); applySkin(chosenSkin()) }, [])
  const status = useStatus()
  const [location] = useLocation()
  // What may be seen is read from the session (L5 spec §11.2): the fixtures' source until GET /api/visibility answers.
  const source = useHouseSource()
  // /sign-in is the frame's blank layout (L5 spec §11.1): the card alone, none of the frame's places, which would read
  // what the public may not. The providers stay put around it, so the live region keeps what signing in said.
  // The keys, the palette and the key map live in the frame's top: the fold key reaches the frame, and the palette's
  // phone sheet reads the frame's width (frame.css).
  return (
    <ViewAsProvider source={source}><PanelProvider><InspectorProvider><SessionProvider>
      {location === '/sign-in' ? <SignInPage /> : location === '/sign-out' ? <SignOutPage /> : location === '/sign-in/atmosphere' ? <AtmospherePage /> : <Shell title={status.data?.org ?? 'org-os'} org={{ name: status.data?.org ?? 'org-os', mark: status.data?.mark ?? null }} nav={<Nav />} sites={<SitesBar />} top={<><HouseKeys /><HouseTop /><Palette /><KeyMap /></>}
        band={<><ViewAsBand /><ReadOnlyNotice /></>} aside={<RightSlot />} foot={<Dock />} bottom={<HouseBottom />}>
        <Switch>
          <Route path="/"><ToBoard id="home" /></Route>
          <Route path="/activity" component={Activity} />
          <Route path="/library"><Library /></Route>
          {/* The commons (spec §2): L6's collection route, so the workspace lane can absorb it. */}
          <Route path="/c/knowledge" component={Commons} />
          <Route path="/c/knowledge/setup" component={CommonsSetup} />
          <Route path="/c/knowledge/review" component={Review} />
          <Route path="/c/knowledge/load" component={Load} />
          <Route path="/c/knowledge/publish" component={Publish} />
          <Route path="/c/knowledge/across" component={Across} />{/* the window (W1): before :type/:slug */}
          <Route path="/c/knowledge/across/:subject">{p => <Shelf key={p.subject} subject={decodeURIComponent(p.subject)} />}</Route>
          <Route path="/c/knowledge/:type/:slug">{p => <Entry key={`${p.type}/${p.slug}`} type={decodeURIComponent(p.type)} slug={decodeURIComponent(p.slug)} />}</Route>
          <Route path="/library/:id">{p => <Library id={safeDecode(p.id)} />}</Route>
          <Route path="/boards" component={Boards} />
          <Route path="/b/:id">{p => <BoardPage key={p.id} id={safeDecode(p.id)} />}</Route>
          <Route path="/new/:registry">{p => <NewRecord key={p.registry} registry={p.registry} />}</Route>
          <Route path="/r/proposal/:id">{p => <ProposalRedirect id={p.id} />}</Route>
          <Route path="/r/:kind/:id">{p => <RecordPage kind={safeDecode(p.kind)} id={safeDecode(p.id)} />}</Route>
          <Route path="/r/:registry">{p => <RegistryRedirect registry={p.registry} />}</Route>
          <Route path="/governance"><Redirect to="/governance/proposals" replace /></Route>
          <Route path="/governance/proposals/:id">{p => <ProposalPage id={safeDecode(p.id)} />}</Route>
          <Route path="/governance/:part">{p => (['rules', 'decisions', 'proposals'].includes(p.part) ? <Governance part={p.part} /> : <NotFound />)}</Route>
          <Route path="/maps/:map">{p => <ToBoard id={p.map} />}</Route>
          <Route path="/all" component={AllRecords} />
          <Route path="/changes" component={Changes} />
          <Route path="/all/:registry">{p => <RegistryList key={p.registry} registry={safeDecode(p.registry)} title={safeDecode(p.registry)} />}</Route>
          <Route path="/parts" component={PartsPage} />
          <Route path="/parts/:group">{p => <PartsGroupPage key={p.group} id={safeDecode(p.group)} />}</Route>
          <Route path="/wizards/:id">{p => <WizardPage key={p.id} id={safeDecode(p.id)} />}</Route>
          {/* The Hub's own sections (L4-R22, E-33): before /:section, which would send /systems to a board */}
          <Route path="/needs" component={Needs} />
          <Route path="/systems/map" component={MapTheRest} />{/* network N1: before /systems */}
          <Route path="/federation" component={Federation} />{/* network N2 Task 13 */}
          <Route path="/network" component={Network} />{/* the member's window */}
          <Route path="/portals/:name">{p => <PortalScreen key={p.name} name={safeDecode(p.name)} />}</Route>
          <Route path="/portals" component={Portals} />{/* portals slice 5: the instance's walls */}
          <Route path="/systems" component={Systems} />
          <Route path="/compose" component={Compose} />{/* DAO-OS L7 Task 17 */}
          <Route path="/deploy" component={Deploy} />{/* DAO-OS L7 Task 18 */}
          <Route path="/roles" component={Roles} />
          <Route path="/account-links" component={AccountLinks} />{/* refi-dao-os network app B4 */}
          <Route path="/network-accounts" component={NetworkAccounts} />{/* refi-dao-os network app B6: stewards' node accounts */}
          <Route path="/network-account" component={NetworkAccount} />{/* network app, final review: a node adds or removes its account */}
          <Route path="/workspace"><Workspace /></Route>
          <Route path="/p/:id">{p => <PagePage key={p.id} id={safeDecode(p.id)} thread={pageThread} />}</Route>{/* DAO-OS L6 Task 16; its thread, Task 18 */}
          {/* DAO-OS L6 Task 17: a collection and its views */}
          <Route path="/c/:collection">{p => <CollectionPage key={p.collection} collection={safeDecode(p.collection)} />}</Route>
          <Route path="/c/:collection/:view">{p => <CollectionPage key={p.collection} collection={safeDecode(p.collection)} view={safeDecode(p.view)} />}</Route>
          {/* DAO-OS L6 Task 19: the Sources page and the source editor, before /:section (which sent /sources to /b/sources) */}
          <Route path="/sources" component={SourcesPage} />
          <Route path="/files"><FilePage path="" /></Route>
          <Route path="/files/*">{p => <FilePage path={filesPathOf(p['*'])} />}</Route>
          <Route path="/:section">{p => (sectionById(p.section) ? <ToBoard id={sectionBoardId(p.section)} /> : <NotFound />)}</Route>
          <Route><NotFound /></Route>
        </Switch>
      </Shell>}
    </SessionProvider></InspectorProvider></PanelProvider></ViewAsProvider>
  )
}
