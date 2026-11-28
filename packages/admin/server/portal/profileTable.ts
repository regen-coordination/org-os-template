/** The GitHub org profile's table, made from the same cleaned model as the page (`api/portal.json`): organisation ·
 *  projects · tools, with links. It holds no people and no dates. The build writes it as `profile-table.md` beside
 *  `site/`, never inside it. */
import type { PortalModel } from '../../app/src/portal/portal.ts'

/** What shows in place of an address the config has not set yet. */
export const NO_URL = '(address not set yet)'

/** A name as one line of a table cell: whitespace (newlines too) collapsed to one space, and every character markdown
 *  would read as markup escaped: the backslash first, so the escapes themselves survive. */
const cell = (s: string): string => s.trim().replace(/\s+/g, ' ')
  .replace(/\\/g, '\\\\').replace(/[|[\]<>`*_]/g, c => `\\${c}`).replace(/&/g, '&amp;')

/** An address as a link's target: only http(s), with the characters that end or open a link target percent-encoded. */
const target = (href: string): string | null =>
  /^https?:\/\/\S+$/i.test(href) ? href.replace(/[()<>[\]]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`) : null

const link = (name: string, href: string | undefined): string => {
  const to = href === undefined ? null : target(href)
  return to ? `[${cell(name)}](${to})` : cell(name)
}

export function profileTable(model: PortalModel, url: string): string {
  const projects = model.projects ?? []
  const tools = model.tools ?? []
  const orgs = [...(model.organisations ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'en'))
  const rows = orgs.map(o => {
    const own = o.projects.flatMap(id => projects.filter(p => p.id === id))
    const mine = tools.filter(t => !t.builtHere && t.usedBy.some(u => own.some(p => p.id === u.id)))
    const ps = own.map(p => `${link(p.name, p.links[0]?.href)}${p.tool ? ' (tool)' : ''}`).join(', ') || '—'
    const ts = mine.map(t => link(t.name, t.href || undefined)).join(', ') || '—'
    return `| ${cell(o.name)} | ${ps} | ${ts} |`
  })
  return ['Start here → ' + (url || NO_URL), '', '| Organisation | Projects | Tools |', '| --- | --- | --- |', ...rows].join('\n') + '\n'
}
