import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearch } from 'wouter'
import { api, ApiError, type LeaveOffSays, type WallBoardEdit, type WallBuilt, type WallDraft, type WallEdit, type WallItemEdit } from '../api.ts'
import { useChanges } from '../changes/useChanges.ts'
import { Button } from '../design/Button.tsx'
import { FieldRow, FieldTable } from '../design/FieldRow.tsx'
import { Choice } from '../design/inputs/index.ts'
import { Note, NoteBlock } from '../design/Note.tsx'
import { PageHead } from '../design/PageHead.tsx'
import { Rows, type Column } from '../design/Rows.tsx'
import { Section } from '../design/Section.tsx'
import { announce } from '../parts/live.tsx'
import { DEFAULT_HEADINGS, variantsOf, type BoardKind } from '@org-os/portals/model'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const said = (e: unknown) => (e instanceof ApiError && e.errors.length > 0 ? e.errors.map(x => x.message).join(' ') : e instanceof Error ? e.message : String(e))
const headingOf = (b: WallBoardEdit) => b.heading ?? DEFAULT_HEADINGS[b.kind as BoardKind]
interface Row { id: number; board: WallBoardEdit; out?: true }
const itemsOf = (b: WallBoardEdit) => b.source.list as WallItemEdit[] | undefined
const withOut = <T extends object>(o: T, k: keyof T, v: unknown): T => { const { [k]: _was, ...rest } = o; return (v === undefined || v === '' ? rest : { ...o, [k]: v }) as T }

/** Where a board reads from, in words: what a person can change of it is a field beside. */
function sourceWords(s: Record<string, unknown>): string {
  const [k, v] = Object.entries(s)[0] as [string, Record<string, unknown>]
  if (k === 'library') return v.own === true ? 'this group’s own library' : `the library “${String(v.name)}”, through the network’s reading`
  return ({ list: 'what is written here', index: 'the network’s index', certified: 'Certified, through the network’s reading', shelves: 'the subjects in the file', account: 'this group’s account', funding: 'co-fund’s records', calendar: 'a public calendar', portals: 'this instance’s other portals', repository: 'a repository', development: 'a project’s record' } as Record<string, string>)[k] ?? k
}
/** Which field an engine's sentence is about, from the key it names. */
function fieldOf(message: string): string | null {
  const m = /:\s(copy\.\w+|leave_off|theme|opening|boards\[(\d+)\])/.exec(message)
  return m ? (m[2] !== undefined ? `board ${m[2]}` : m[1]!) : null
}

/** /portals/<name> (spec 2026-11-29 §3): one portal, made or changed. The file stays the truth: what is typed here is a draft, the
 *  server turns it into the file and reads it back, and Save puts that file in your change. Nothing here publishes. */
export default function PortalScreen({ name }: { name: string }) {
  const starter = new URLSearchParams(useSearch()).get('starter')
  const q = useQuery({ queryKey: ['walls', name, 'draft', starter], queryFn: () => (starter ? api.wallNewDraft(name, starter) : api.wallDraft(name)), staleTime: Infinity, refetchOnWindowFocus: false })
  return (
    <>
      <PageHead title={`Portal: ${name}`} about="What it shows and how it looks. Its file is the truth: Save puts it in your change, and nothing leaves from here." />
      {q.error && <><NoteBlock title={said(q.error)} /><p><Link href="/portals">Portals</Link></p></>}
      {q.isLoading && <Note state="loading">Opening the portal’s file…</Note>}
      {q.data && <Screen name={name} draft={q.data} />}
    </>
  )
}

function Screen({ name, draft }: { name: string; draft: WallDraft }) {
  const changes = useChanges()
  const [wall, setWall] = useState(draft.wall)
  const [rows, setRows] = useState<Row[]>(() => draft.wall.boards.map((board, id) => ({ id, board })))
  const next = useRef(draft.wall.boards.length)
  const [saved, setSaved] = useState({ wall: draft.wall, base: draft.base })
  const [reads, setReads] = useState(draft.readsGroups)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const now: WallEdit = useMemo(() => ({ ...wall, boards: rows.filter(r => !r.out).map(r => r.board) }), [wall, rows])
  const dirty = JSON.stringify(now) !== JSON.stringify(saved.wall)
  const edit = (f: (w: WallEdit) => WallEdit) => { setWall(f); setProblem(null); setDone(null) }
  const editRows = (f: (r: Row[]) => Row[]) => { setRows(f); setProblem(null); setDone(null) }
  const at = problem ? fieldOf(problem) : null
  const errOf = (key: string) => (at === key ? problem ?? undefined : undefined)
  const save = async () => {
    setBusy(true); setProblem(null); setDone(null)
    try {
      const r = await api.wallCheck(name, now)
      await changes.stage([{ op: 'file', path: r.path, text: r.text, base: saved.base }])
      setReads(r.readsGroups); setSaved(s => ({ ...s, wall: now })); setDone([`${r.path} is staged in your change: apply it or propose it from the tray, under your group’s rules.`, ...(r.said ?? [])].join(' '))
    } catch (e) { setProblem(said(e)) } finally { setBusy(false) }
  }
  const copy = (k: keyof WallEdit['copy'], label: string, help?: string) => (
    <FieldRow label={label} htmlFor={`ps-${k}`} error={errOf(`copy.${k}`)} {...(help ? { help } : {})}>
      <input id={`ps-${k}`} className="input" value={wall.copy[k] ?? ''} autoComplete="off" onChange={e => { const v = e.target.value; edit(w => ({ ...w, copy: k === 'title' || k === 'headline' ? { ...w.copy, [k]: v } : withOut(w.copy, k, v) })) }} />
    </FieldRow>
  )
  return (
    <>
      <Section label="Look">
        <FieldTable label="Theme"><FieldRow label="Theme" error={errOf('theme')}>
          <div role="radiogroup" aria-label="Theme" className="ps-themes">{draft.choices.themes.map(t => <Choice key={t} type="radio" name="ps-theme" checked={wall.theme === t} label={cap(t)} onChange={() => edit(w => ({ ...w, theme: t }))} />)}</div>
        </FieldRow></FieldTable>
        <FieldTable label="Its words">
          {copy('title', 'Title')}{copy('eyebrow', 'Small line')}{copy('headline', 'Headline')}{copy('accent', 'Words set apart', 'Words the headline has, drawn apart from the rest.')}{copy('description', 'Description')}
          <FieldRow label="Counts at the top" htmlFor="ps-opening" error={errOf('opening')}>
            <select id="ps-opening" className="input" value={wall.opening ?? ''} onChange={e => edit(w => withOut(w, 'opening', e.target.value))}><option value="">None</option><option value="boards">The page’s own</option><option value="reads">What was read of the network</option></select>
          </FieldRow>
        </FieldTable>
      </Section>
      <Boards rows={rows} theme={wall.theme} kinds={draft.choices.kinds} members={draft.membersBoards} errorAt={i => errOf(`board ${i}`)} edit={editRows} add={kind => editRows(rs => { const last = rs.reduce((n, r, i) => (r.board.layer ? n : i), -1), source: Record<string, unknown> = kind === 'collections' ? { library: { own: true, limit: 10 } } : { list: [{ title: 'A first line' }] }; return [...rs.slice(0, last + 1), { id: next.current++, board: { kind, source } }, ...rs.slice(last + 1)] })} />
      {reads && <LeftOff page={wall.leaveOff ?? ''} error={errOf('leave_off')} set={v => edit(w => withOut(w, 'leaveOff', v))} />}
      <SeeIt name={name} wall={now} />
      <Section label="Save">
        {draft.comments && <Note state="notYet">The comments in the file are not kept when it is saved from here.</Note>}
        {dirty && <ul aria-label="What will change">{changed(saved.wall, now).map(c => <li key={c}>{c}</li>)}</ul>}
        {problem && at === null && <Note state="error">{problem}</Note>}
        {problem && at !== null && <Note state="error" quiet>Not saved: see what is said beside the field.</Note>}
        {done && <Note state="notYet">{done}</Note>}
        <div className="rh-acts rp-acts"><Button primary disabled={!dirty} busy={busy ? 'Saving…' : undefined} onClick={() => void save()}>Save</Button></div>
      </Section>
      <Build name={name} dirty={dirty} isNew={draft.base === null} />
    </>
  )
}

/** What a save would change, a line for each. */
function changed(a: WallEdit, b: WallEdit): string[] {
  const out: string[] = [], words: [keyof WallEdit['copy'], string][] = [['title', 'The title'], ['eyebrow', 'The small line'], ['headline', 'The headline'], ['accent', 'The words set apart'], ['description', 'The description']]
  for (const [k, w] of words) if (a.copy[k] !== b.copy[k]) out.push(w)
  if (a.theme !== b.theme) out.push(`The theme: ${a.theme} to ${b.theme}`)
  if (a.opening !== b.opening) out.push('The counts at the top')
  if (a.leaveOff !== b.leaveOff) out.push('The page where a group asks not to be shown')
  const of = (w: WallEdit) => w.boards.filter(x => !x.layer).map(x => JSON.stringify(x)), [x, y] = [of(a), of(b)]
  if (x.length !== y.length) out.push(`The boards: ${x.length} before, ${y.length} now`)
  else if (x.join() !== y.join()) out.push([...x].sort().join() === [...y].sort().join() ? 'The order of the boards' : 'What is in the boards')
  return out
}

function Boards({ rows, theme, kinds, members, errorAt, edit, add }: { rows: Row[]; theme: string; kinds: string[]; members: number; errorAt: (i: number) => string | undefined; edit: (f: (r: Row[]) => Row[]) => void; add: (kind: string) => void }) {
  const [kind, setKind] = useState(kinds[0] ?? 'joining')
  const open = rows.filter(r => !r.board.layer)
  const focus = useRef<{ id: number; way: 'up' | 'down' } | null>(null), buttons = useRef(new Map<string, HTMLButtonElement | null>())
  useEffect(() => { const f = focus.current; if (!f) return; focus.current = null; const same = buttons.current.get(`${f.id} ${f.way}`); (same && !same.disabled ? same : buttons.current.get(`${f.id} ${f.way === 'up' ? 'down' : 'up'}`))?.focus() })
  const set = (id: number, f: (b: WallBoardEdit) => WallBoardEdit) => edit(rs => rs.map(r => (r.id === id ? { ...r, board: f(r.board) } : r)))
  const move = (id: number, way: 'up' | 'down') => {
    const i = open.findIndex(r => r.id === id), j = way === 'up' ? i - 1 : i + 1, other = open[j]
    if (!other) return
    focus.current = { id, way }
    edit(rs => rs.map(r => (r.id === id ? other : r.id === other.id ? open[i]! : r)))
    announce(`${headingOf(open[i]!.board)} is now ${j + 1} of ${open.length}.`)
  }
  // an error names a board by its place in the file, where one taken out is not
  const placeOf = (id: number) => rows.filter(r => !r.out).findIndex(r => r.id === id)
  return (
    <Section label="Boards" count={open.filter(r => !r.out).length}>
      {open.map((r, i) => {
        const b = r.board, h = headingOf(b), p = `ps-b${r.id}`
        if (r.out) return <p key={r.id}>{h} is taken out. <Button small onClick={() => edit(rs => rs.map(x => (x.id === r.id ? { id: x.id, board: x.board } : x)))}>{`Put ${h} back`}</Button></p>
        const [sk, sv] = Object.entries(b.source)[0] as [string, Record<string, unknown>], items = itemsOf(b)
        const setSource = (v: unknown) => set(r.id, x => ({ ...x, source: { [sk]: v } }))
        return (
          <Fragment key={r.id}>
          <h3 className="ps-board">{`${i + 1} · ${h}`}</h3>
          <FieldTable label={`Board ${i + 1}: ${h}`}>
            <FieldRow label="Heading" htmlFor={`${p}-h`} error={errorAt(placeOf(r.id))}><input id={`${p}-h`} className="input" value={b.heading ?? ''} placeholder={DEFAULT_HEADINGS[b.kind as BoardKind]} onChange={e => set(r.id, x => withOut(x, 'heading', e.target.value))} /></FieldRow>
            <FieldRow label="Lead" htmlFor={`${p}-l`}><input id={`${p}-l`} className="input" value={b.lead ?? ''} onChange={e => set(r.id, x => withOut(x, 'lead', e.target.value))} /></FieldRow>
            <FieldRow label="Drawing" htmlFor={`${p}-v`}><select id={`${p}-v`} className="input" value={variantsOf(b.kind as BoardKind, theme).includes(b.variant ?? '') ? b.variant : ''} onChange={e => set(r.id, x => withOut(x, 'variant', e.target.value))}><option value="">The first of its kind</option>{variantsOf(b.kind as BoardKind, theme).map(v => <option key={v} value={v}>{cap(v)}</option>)}</select></FieldRow>
            <FieldRow label="Reads from">{sourceWords(b.source)}</FieldRow>
            {sk === 'library' && <FieldRow label="Library" htmlFor={`${p}-n`} help="Empty: this group’s own. Else the name of one the network’s reading holds."><input id={`${p}-n`} className="input mono-in" value={typeof sv.name === 'string' ? sv.name : ''} onChange={e => setSource(e.target.value.trim() === '' ? { own: true, limit: sv.limit } : { name: e.target.value.trim(), limit: sv.limit })} /></FieldRow>}
            {!Array.isArray(sv) && sv !== null && typeof sv === 'object' && 'limit' in sv && <FieldRow label="How many" htmlFor={`${p}-m`}><input id={`${p}-m`} className="input" type="number" min={1} value={String(sv.limit)} onChange={e => setSource({ ...sv, limit: Number(e.target.value) })} /></FieldRow>}
            {items && <FieldRow label="Lines"><Lines id={p} items={items} set={l => setSource(l)} /></FieldRow>}
            <FieldRow label="Place">
              <span className="rh-acts">
                {(['up', 'down'] as const).map(way => <Button key={way} small ref={el => { buttons.current.set(`${r.id} ${way}`, el) }} disabled={way === 'up' ? i === 0 : i === open.length - 1} label={`Move ${h} ${way}`} onClick={() => move(r.id, way)}>{cap(way)}</Button>)}
                <Button small label={`Take out ${h}`} onClick={() => edit(rs => rs.map(x => (x.id === r.id ? { ...x, out: true } : x)))}>Take out</Button>
              </span>
            </FieldRow>
          </FieldTable>
          </Fragment>
        )
      })}
      {members > 0 && <Note state="notYet">{`${members} ${members === 1 ? 'board' : 'boards'} for members ${members === 1 ? 'is' : 'are'} in the file: kept as ${members === 1 ? 'it is' : 'they are'}, and not drawn here.`}</Note>}
      <FieldTable label="Another board"><FieldRow label="Add a board" htmlFor="ps-add">
        <select id="ps-add" className="input" value={kind} onChange={e => setKind(e.target.value)}>{kinds.map(k => <option key={k} value={k}>{DEFAULT_HEADINGS[k as BoardKind]}</option>)}</select> <Button small onClick={() => add(kind)}>Add it</Button>
      </FieldRow></FieldTable>
    </Section>
  )
}

function Lines({ id, items, set }: { id: string; items: WallItemEdit[]; set: (l: WallItemEdit[]) => void }) {
  const put = (i: number, k: 'title' | 'text' | 'href', v: string) => set(items.map((x, j) => (j === i ? (k === 'title' ? { ...x, title: v } : withOut(x, k, v)) : x)))
  return (
    <>
      {items.map((x, i) => (
        <span key={i} className="ps-line">
          {(['title', 'text', 'href'] as const).map(k => { const label = `${k === 'href' ? 'Address' : cap(k)} ${i + 1}`; return <input key={k} id={`${id}-${i}-${k}`} className="input" aria-label={label} placeholder={k === 'href' ? 'https://' : cap(k)} value={x[k] ?? ''} disabled={k === 'href' && x.read !== undefined} onChange={e => put(i, k, e.target.value)} /> })}
          <Button small label={`Take out line ${i + 1}`} disabled={items.length === 1} onClick={() => set(items.filter((_, j) => j !== i))}>Take out</Button>
          {x.read !== undefined && <span className="faint">{`its page was read ${x.read}`}</span>}
        </span>
      ))}
      <Button small onClick={() => set([...items, { title: 'A line' }])}>Add a line</Button>
    </>
  )
}

/** Being left off (spec §4): the page where a group asks, and the keeper's list. How many are on it, and never who. */
function LeftOff({ page, error, set }: { page: string; error: string | undefined; set: (v: string) => void }) {
  const qc = useQueryClient(), list = useQuery({ queryKey: ['leave-off'], queryFn: api.leaveOff })
  const [value, setValue] = useState(''), [problem, setProblem] = useState<string | null>(null)
  const act = async (f: () => Promise<LeaveOffSays>) => { setProblem(null); try { qc.setQueryData(['leave-off'], await f()); setValue(''); void qc.invalidateQueries({ queryKey: ['walls'], predicate: q => q.queryKey[2] === 'needs' }) } catch (e) { setProblem(said(e)) } }
  const l = list.data
  return (
    <Section label="Being left off">
      <FieldTable label="Being left off">
        <FieldRow label="Page where a group asks not to be shown" htmlFor="ps-off" error={error} help={page === '' ? 'Without one this page can be looked at, and not built.' : 'A plain https page: no message app, no address with a number in its path.'}><input id="ps-off" className="input mono-in" value={page} placeholder="https://" onChange={e => set(e.target.value.trim())} /></FieldRow>
        <FieldRow label="The list of who asked">
          {l && (l.where === 'none' ? 'There is none yet, and nothing that reads groups is built without one. An empty list is a list. ' : l.count === null ? 'The list can’t be read, so nobody is shown. ' : `${l.count} on the list. `)}
          {l?.where === 'named' && 'It is the one named for this Hub, and is changed there.'}
          {l?.where === 'none' && <Button small onClick={() => void act(api.leaveOffStart)}>Start the list</Button>}
        </FieldRow>
        {l?.where === 'here' && l.count !== null && <FieldRow label="Account or address" htmlFor="ps-one" help="An account (did:…) or a whole https address. The list stays on this machine, outside the repository."><input id="ps-one" className="input mono-in" value={value} autoComplete="off" onChange={e => setValue(e.target.value.trim())} /> <Button small disabled={value === ''} onClick={() => void act(() => api.leaveOffChange({ add: value }))}>Leave it off</Button> <Button small disabled={value === ''} onClick={() => void act(() => api.leaveOffChange({ remove: value }))}>Take it off the list</Button></FieldRow>}
      </FieldTable>
      {problem && <Note state="error">{problem}</Note>}
    </Section>
  )
}

/** The page as it would be, from the draft: a frame in which nothing runs, no link leads anywhere and nothing is sent. */
function SeeIt({ name, wall }: { name: string; wall: WallEdit }) {
  const [seen, setSeen] = useState<{ html?: string; of?: string; error?: string; busy?: boolean }>({ busy: true })
  const key = JSON.stringify(wall)
  const look = async (w: WallEdit, of: string) => { setSeen(s => ({ ...s, busy: true })); try { setSeen({ html: await api.wallSee(name, w), of }) } catch (e) { setSeen({ error: said(e), of }) } }
  useEffect(() => { void look(wall, key) }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, as it opens: again when asked
  return (
    <Section label="See it">
      {seen.busy && <Note state="loading">Drawing the page…</Note>}
      {seen.error && <Note state="error">{seen.error}</Note>}
      {!seen.busy && seen.of !== key && <Note state="notYet">Something changed since this was drawn.</Note>}
      {seen.html !== undefined && <iframe className="ps-frame" title="The page as it would be" sandbox="allow-same-origin" srcDoc={seen.html} />}
      <div className="rh-acts rp-acts"><Button onClick={() => void look(wall, key)}>See it again</Button></div>
    </Section>
  )
}

function Build({ name, dirty, isNew }: { name: string; dirty: boolean; isNew: boolean }) {
  const needs = useQuery({ queryKey: ['walls', name, 'needs'], queryFn: () => api.wallNeeds(name), enabled: !isNew })
  const [built, setBuilt] = useState<WallBuilt | null>(null), [problem, setProblem] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const build = async () => { setBusy(true); setProblem(null); setBuilt(null); try { setBuilt(await api.wallBuild(name)) } catch (e) { setProblem(said(e)) } finally { setBusy(false) } }
  const files: Column<WallBuilt['files'][number]>[] = [{ key: 'path', label: 'File', cell: f => <code>{f.path}</code>, sort: f => f.path }, { key: 'bytes', label: 'Bytes', cell: f => f.bytes, sort: f => f.bytes, mono: true, right: true }]
  return (
    <Section label="Build">
      {isNew ? <Note state="notYet">It is built once its file is saved and applied.</Note> : dirty && <Note state="notYet">A build is of the page as it is saved and applied: what is only on this screen is not in it.</Note>}
      {needs.data?.needs.map(n => <Note key={n.what} state="unavailable">{n.words}{n.href && <> <Link href={n.href}>Open the library</Link></>}</Note>)}
      {needs.error && <Note state="error">{said(needs.error)}</Note>}
      <div className="rh-acts rp-acts"><Button disabled={isNew || needs.data === undefined || needs.data.needs.length > 0} busy={busy ? 'Building…' : undefined} onClick={() => void build()}>Build</Button></div>
      {problem && <Note state="error">{problem}</Note>}
      {built && (
        <>
          <FieldTable label="What was built"><FieldRow label="Folder"><code>{built.folder}</code></FieldRow><FieldRow label="The same, as one file"><a href={built.zip} download>Download the zip</a></FieldRow></FieldTable>
          {built.said.map(s => <Note key={s} state="notYet">{s}</Note>)}
          <Rows label="The files" rows={built.files} columns={files} rowKey={f => f.path} />
          {built.leftOut.length > 0 && <ul aria-label="Left out">{built.leftOut.map(l => <li key={l.path}><code>{l.path}</code>: {l.why}</li>)}</ul>}
          <p>It works as it is in a repository of pages, dropped on a host, or in a folder of a site you have. Nothing was sent anywhere.</p>
        </>
      )}
    </Section>
  )
}
