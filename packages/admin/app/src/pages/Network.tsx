import { useQuery } from '@tanstack/react-query'
import { api, type WindowItem, type WindowView } from '../api.ts'
import { Button, ButtonLink } from '../design/Button.tsx'
import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { Note } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Section } from '../design/Section.tsx'
import { Skeleton } from '../design/Skeleton.tsx'
import { StatusMark } from '../design/StatusMark.tsx'
import { useWritesOff } from '../viewAs/ViewAs.tsx'
import { dateLine, draftReasons, indexLine, linkChip, privateLine, profileWord } from './networkWords.ts'

const ABOUT = 'What the organisations you are linked to have published, what touches your work, and what you could publish back. '
  + 'Everything here is read from their own repositories; nothing on this page is sent anywhere.'

/** /network, the member's window: the network as this organisation sees it from inside its own Hub. Top to bottom: who it
 *  speaks as, its links, needs and offers that meet its own, what the network knows that touches its work, the newest
 *  records from its links, and its network profile ready to publish. A section shows only when something real exists
 *  for it (the network's Q24): nothing hand-written, nothing "example", and nothing in a hidden section's place, except
 *  the one line that says no network index is configured. Read-only: Publish is shown unavailable, with why. */
export default function Network() {
  const read = useQuery({ queryKey: ['federation', 'window'], queryFn: api.federationWindow })
  const writesOff = useWritesOff()
  if (read.isPending) return <><PageHead title="The network" about={ABOUT} /><Skeleton rows={4} shape="row" label="The network" /></>
  if (read.error) return <><PageHead title="The network" about={ABOUT} /><Note state="error">{read.error.message}</Note></>
  const v = read.data
  const meta = v.index.configured ? [indexLine(v.index)] : []
  return (
    <>
      <PageHead title={`The network, from ${v.org.name}`} about={ABOUT} meta={meta}>
        <ButtonLink small variant="ghost" href="/federation">Federation</ButtonLink>
        <ButtonLink small variant="ghost" href="/c/knowledge/across">Across groups</ButtonLink>
      </PageHead>
      {!v.index.configured && <Note state="notYet">{v.index.problem}</Note>}
      <SpeaksAs v={v} />
      <Links links={v.links} />
      <Matches matches={v.matches} />
      <Touches touches={v.touches} />
      <Feed feed={v.feed} />
      <Ready draft={v.draft} readOnly={writesOff} />
    </>
  )
}

function SpeaksAs({ v }: { v: WindowView }) {
  const { self } = v
  if (!self.did) {
    return (
      <Note state="notYet">
        {`${v.org.name} has no atproto account yet, so it does not speak on the network. Once it has one, its DID goes in federation.yaml (identity.did) and kms.yaml (atproto).`}
      </Note>
    )
  }
  return (
    <div className="net-strip">
      <FieldTable label="Speaks as">
        {self.handle && <FieldRow label="Speaks as"><span className="mono">{self.handle}</span></FieldRow>}
        <FieldRow label="DID"><span className="mono">{self.did}</span></FieldRow>
        {self.certified && <FieldRow label="Certified profile">Published</FieldRow>}
        <FieldRow label="Network profile">{profileWord(self.profile)}</FieldRow>
      </FieldTable>
      {self.kmsDiffers && <p className="fed-line">kms.yaml names another DID than federation.yaml. They should be the same account.</p>}
    </div>
  )
}

function Links({ links }: { links: WindowView['links'] }) {
  const counted = privateLine(links.private)
  if (links.rows.length === 0 && !counted) return null
  return (
    <Section label="Your links" count={links.rows.length}>
      {links.rows.length > 0 && (
        <ul className="fed-list">
          {links.rows.map(r => {
            const chip = linkChip(r)
            return (
              <li key={r.name} className="fed-item" aria-label={r.name}>
                <div className="fed-head"><span className="fed-t">{r.name}</span><StatusMark mark={chip.mark} label={chip.label} /></div>
                <p className="fed-line">{chip.line}</p>
              </li>
            )
          })}
        </ul>
      )}
      {counted && <p className="fed-line">{counted}</p>}
    </Section>
  )
}

/** One record: what kind, who published it and its own date over its title; the words that met, when asked. */
function RecordRow({ item }: { item: WindowItem }) {
  const meta = [item.kind, item.publisher, dateLine(item.date)].filter(Boolean).join(' · ')
  return (
    <li className="net-row" aria-label={item.title}>
      <span className="net-k">{meta}</span>
      <span className="net-t">{item.title}</span>
      {item.why && item.why.length > 0 && <span className="net-why">{`Meets: ${item.why.join(', ')}`}</span>}
    </li>
  )
}

function Matches({ matches }: { matches: WindowView['matches'] }) {
  if (matches.length === 0) return null
  return (
    <Section label="Needs and offers that meet yours" count={matches.length}>
      <ul className="net-rows">
        {matches.map(m => (
          <li key={`${m.mine.uri}>${m.theirs.uri}`} className="net-pair" aria-label={m.mine.title}>
            <div className="net-side">
              <span className="net-k">{m.side === 'need' ? 'Your need' : 'Your offer'}</span>
              <span className="net-t">{m.mine.title}</span>
            </div>
            <div className="net-side">
              <span className="net-k">{`${m.theirs.publisher} ${m.side === 'need' ? 'offers' : 'needs'}`}</span>
              <span className="net-t">{m.theirs.title}</span>
            </div>
            <span className="net-why">{`Meets: ${m.why.join(', ')}`}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function Touches({ touches }: { touches: WindowView['touches'] }) {
  if (touches.items.length === 0) return null
  return (
    <Section label="What the network knows that touches your work" count={touches.items.length}>
      <p className="fed-line">{`Matched against the words of your own profile: ${touches.words.join(', ')}.`}</p>
      <ul className="net-rows">{touches.items.map(i => <RecordRow key={i.uri} item={i} />)}</ul>
    </Section>
  )
}

function Feed({ feed }: { feed: WindowItem[] }) {
  if (feed.length === 0) return null
  return (
    <Section label="From your links, lately" count={feed.length}>
      <ul className="net-rows">{feed.map(i => <RecordRow key={i.uri} item={{ ...i, why: undefined }} />)}</ul>
    </Section>
  )
}

function Ready({ draft, readOnly }: { draft: WindowView['draft']; readOnly: boolean }) {
  const reasons = draftReasons(draft.why, readOnly)
  return (
    <Section label="Ready to publish">
      <p className="fed-line">Your network profile, drafted from your federation file. It adds to a Certified profile and never repeats it.</p>
      <pre className="mono-well net-rec" aria-label="The network profile record">{JSON.stringify(draft.record, null, 2)}</pre>
      <div className="fed-acts fed-foot">
        <Button primary unavailable={reasons[0] ?? 'Publishing is not wired from this page yet.'}>Publish…</Button>
      </div>
      <ul className="net-reasons" aria-label="Why it is not published">
        {(reasons.length > 0 ? reasons : ['Publishing is not wired from this page yet.']).map(r => <li key={r}>{r}</li>)}
      </ul>
    </Section>
  )
}
