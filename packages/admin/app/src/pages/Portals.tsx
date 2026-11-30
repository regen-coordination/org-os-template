import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'wouter'
import { api, type WallPlan, type WallRow } from '../api.ts'
import { useChanges } from '../changes/useChanges.ts'
import { Button } from '../design/Button.tsx'
import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { Choice } from '../design/inputs/index.ts'
import { Note, NoteBlock } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Rows, type Column } from '../design/Rows.tsx'
import { Section } from '../design/Section.tsx'

export const NOTHING_LEAVES = 'Nothing leaves from here: this is what a publish would send. Publishing is a later step, and the operator’s word for each portal.'
const STAGED = (path: string) => `${path} is staged in your change: apply it or propose it from the tray, under your group’s rules.`
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** /portals (portals spec 2026-11-27 §7, slice 5): the instance's portals. The list; New, which stages a starter's
 *  whole file in your change (a write through the Hub's own path, under the group's rules); a wall's preview, in its
 *  own theme, in a tab of its own; and its publish plan, the GitHub Pages dry run's manifest. There is no publish
 *  button. Arranging by hand (P2) is not here. */
export default function Portals() {
  const list = useQuery({ queryKey: ['walls'], queryFn: api.walls })
  const [plan, setPlan] = useState<{ name: string; manifest?: WallPlan; error?: string; busy?: boolean } | null>(null)
  const openPlan = async (name: string) => {
    setPlan({ name, busy: true })
    try { setPlan({ name, manifest: (await api.wallPlan(name)).manifest }) } catch (e) { setPlan({ name, error: message(e) }) }
  }
  const columns: Column<WallRow>[] = [
    { key: 'name', label: 'Portal', cell: r => <><code>{r.name}</code>{r.title && r.title !== r.name ? <> · {r.title}</> : null}</>, sort: r => r.name },
    { key: 'what', label: 'What it is', cell: r => r.error ? `Does not read: ${r.error}` : r.shape === 1 ? 'the first shape: previewed at /portal' : `${r.starter} · ${r.theme} · ${r.boards} boards` },
    { key: 'audience', label: 'Audience', cell: r => r.audience ?? '—' },
    { key: 'publish', label: 'Publishes to', cell: r => r.shape !== 2 || r.error ? '—' : r.publish ? `${r.publish.target} · ${r.publish.repo}` : 'no repository named yet' },
    { key: 'acts', label: '', cell: r => r.shape === 2 && !r.error ? (
      <span className="rh-acts">
        <Link href={`/portals/${encodeURIComponent(r.name)}`} aria-label={`Change ${r.name}`}>Change</Link>{' · '}
        <a href={`/api/walls/${encodeURIComponent(r.name)}/preview`} target="_blank" rel="noreferrer" aria-label={`Preview ${r.name}`}>Preview ↗</a>
        {' · '}<Button small onClick={() => void openPlan(r.name)} label={`Plan ${r.name}`}>Plan</Button>
      </span>
    ) : null },
  ]
  return (
    <>
      <PageHead title="Portals" about="Each portal is a file in portals/: a wall of boards, each reading one source. What a portal shows is what its sources let through." />
      {list.error && <NoteBlock title={list.error.message} />}
      {list.data && (
        <Section label="The instance’s portals" count={list.data.portals.length}>
          <Rows label="The instance’s portals" rows={list.data.portals} columns={columns} rowKey={r => r.name} empty={<Note state="empty">No portal yet.</Note>} />
        </Section>
      )}
      {list.data && <NewPortal starters={list.data.starters} taken={list.data.portals.map(p => p.name)} />}
      {plan && <Plan {...plan} />}
    </>
  )
}

function NewPortal({ starters, taken }: { starters: { id: string; sentence: string }[]; taken: string[] }) {
  const changes = useChanges()
  const [name, setName] = useState('')
  const [starter, setStarter] = useState(starters[0]?.id ?? 'project')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (taken.includes(name)) { setSaid({ ok: false, text: `portals/${name}.yaml is already there: a starter never writes over a portal.` }); return }
    setBusy(true); setSaid(null)
    try {
      const f = await api.wallNew(name, starter)
      await changes.stage([{ op: 'file', path: f.path, text: f.text, base: null }])
      setSaid({ ok: true, text: STAGED(f.path) })
    } catch (err) { setSaid({ ok: false, text: message(err) }) } finally { setBusy(false) }
  }
  return (
    <Section label="New portal">
      <form onSubmit={e => void submit(e)}>
        <FieldTable label="New portal">
          <FieldRow label="Name" htmlFor="wall-name" help="Lowercase letters, digits and hyphens: the file is portals/<name>.yaml.">
            <input id="wall-name" className="input mono-in" value={name} spellCheck={false} autoComplete="off" onChange={e => setName(e.target.value.trim())} />
          </FieldRow>
          <FieldRow label="Starter">
            <div role="radiogroup" aria-label="Starter">
              {starters.map(s => <Choice key={s.id} type="card" name="wall-starter" checked={starter === s.id} label={cap(s.id)} hint={s.sentence} onChange={() => setStarter(s.id)} />)}
            </div>
          </FieldRow>
        </FieldTable>
        <div className="rh-acts rp-acts"><Button primary type="submit" disabled={name === ''} busy={busy ? 'Staging…' : undefined}>Stage the new portal</Button></div>
      </form>
      {said && <Note state={said.ok ? 'notYet' : 'error'}>{said.text}</Note>}
    </Section>
  )
}

function Plan({ name, manifest, error, busy }: { name: string; manifest?: WallPlan; error?: string; busy?: boolean }) {
  const files: Column<WallPlan['files'][number]>[] = [
    { key: 'path', label: 'File', cell: f => <code>{f.path}</code>, sort: f => f.path },
    { key: 'bytes', label: 'Bytes', cell: f => f.bytes, sort: f => f.bytes, mono: true, right: true },
    { key: 'sha', label: 'sha256', cell: f => <code>{f.sha256.slice(0, 16)}…</code>, mono: true },
  ]
  return (
    <Section label={`Publish plan: ${name}`}>
      {busy && <Note state="loading">Building the wall and staging what would leave…</Note>}
      {error && <Note state="error">{error}</Note>}
      {manifest && (
        <>
          <Note state={manifest.named ? 'notYet' : 'unavailable'}>{manifest.note}</Note>
          <FieldTable label="Where it would go">
            <FieldRow label="Target">{manifest.target}</FieldRow>
            <FieldRow label="Repository"><code>{manifest.repo}</code> · {manifest.branch}</FieldRow>
            <FieldRow label="Address"><code>{manifest.url}</code></FieldRow>
            <FieldRow label="Would leave">{manifest.total.files} files, {manifest.total.bytes} bytes</FieldRow>
          </FieldTable>
          <Rows label="What would leave" rows={manifest.files} columns={files} rowKey={f => f.path} />
          {manifest.leftOut.length > 0 && <ul aria-label="Left out">{manifest.leftOut.map(l => <li key={l.path}><code>{l.path}</code>: {l.why}</li>)}</ul>}
          <p>{NOTHING_LEAVES}</p>
        </>
      )}
    </Section>
  )
}
