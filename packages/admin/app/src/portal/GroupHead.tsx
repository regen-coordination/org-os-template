/** A group's small heading on the page (Funding's, Docs & artifacts' and Ways to participate's groups, a rim panel's):
 *  the portal's eyebrow, with the group's count when it has one ("Docs · 6"). A section's group is an `h3` with the
 *  group spacing; a panel's group is named by its region, so its heading is a plain eyebrow (`as="p"`). */
export function GroupHead({ head, n, as = 'h3', id }: { head: string; n?: number; as?: 'h3' | 'p'; id?: string }) {
  const Tag = as
  return <Tag className={as === 'h3' ? 'portal-eyebrow portal-grp' : 'portal-eyebrow'} id={id}>{head}{n !== undefined && ` · ${n}`}</Tag>
}
