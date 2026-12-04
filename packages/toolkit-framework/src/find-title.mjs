// src/find-title.mjs — #14 (draft 017): before it stores, an agent asks whether a title meets an object already stored or
// in the batch (the accepted work orders `store` has not yet written), and, given its candidate, what store would do
// with it and, for a merge, what survives. Read only: it writes nothing. The plan comes from the adapter's own plan(),
// the one store() writes, run over the batch first and the candidate last, as store would meet them.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { loadWorkOrders } from './workorder.mjs';
import { slugify } from './util.mjs';

/** The accepted work orders not yet stored, each with its entries, in the order `store` reads them. */
export function pendingOrders(workOrdersDir) {
  return loadWorkOrders(workOrdersDir).filter((w) => w.status === 'accepted' && !w.produced).map((wo) => {
    const dir = join(workOrdersDir, wo.id, 'accepted');
    const files = readdirSync(dir).filter((f) => f.endsWith('.yaml'));
    return { wo, entries: files.map((f) => ({ file: join(dir, f), entry: yaml.load(readFileSync(join(dir, f), 'utf8')) })) };
  });
}

const titleOf = (object) => object?.title || object?.id || '';

/**
 * Where a title meets, and what store would do with a candidate.
 * @param {{ adapter: object, target: string, workOrdersDir?: string, title?: string, candidate?: { schema: string, object: object }, onCollision?: 'suffix'|'merge' }} a
 * @returns {{ slug: string, hits: Array<{ where: 'store'|'batch', schema: string, ref?: string, work_order?: string, file?: string }>, plan: object|null }}
 */
export function findTitle({ adapter, target, workOrdersDir = '.workorders', title, candidate, onCollision = 'suffix' }) {
  const name = candidate ? titleOf(candidate.object) : title;
  if (!name) throw new Error('find-title needs a title, or a candidate with a title or id');
  const slug = slugify(name);
  const same = (schema, object) => slugify(titleOf(object)) === slug && (!candidate || schema === candidate.schema);
  const hits = [];
  for (const { schema, object, ref } of adapter.list(target)) if (same(schema, object)) hits.push({ where: 'store', schema, ref });
  const orders = pendingOrders(workOrdersDir);
  for (const { wo, entries } of orders) {
    for (const { file, entry } of entries) if (same(entry.schema, entry.object)) hits.push({ where: 'batch', schema: entry.schema, work_order: wo.id, file });
  }
  let plan = null;
  if (candidate) {
    if (typeof adapter.plan !== 'function') throw new Error(`the ${adapter.name} adapter cannot say what it would store`);
    const batch = orders.flatMap((o) => o.entries.map((e) => e.entry));
    plan = adapter.plan(target, [...batch, candidate], { onCollision }).steps.at(-1);
  }
  return { slug, hits, plan };
}

/** The look-up said in lines, for the command line. */
export function describeFind({ slug, hits, plan }) {
  const lines = [`${slug}: meets ${hits.length ? `${hits.length} object${hits.length === 1 ? '' : 's'}` : 'nothing'}${!hits.length && !plan ? '; store would write it new' : ''}`];
  for (const h of hits) lines.push(h.where === 'store' ? `  store  ${h.schema}  ${h.ref}` : `  batch  ${h.schema}  ${h.work_order}  ${h.file}`);
  if (!plan) return lines.join('\n');
  const said = {
    new: `store would write it new at ${plan.ref}`,
    same: `store would find the same object at ${plan.ref}; nothing changes`,
    update: `store would write it over the object of the same id at ${plan.ref}`,
    suffix: `store would give it a key of its own, ${plan.ref}, beside the object of the same title`,
    replace: `store would write it at ${plan.ref}, the ref it replaces`,
    merge: `store would merge it into ${plan.ref}`,
  }[plan.action];
  lines.push(said);
  if (plan.action === 'merge') {
    const m = plan.merge;
    if (m.kept.length) lines.push(`  kept from what is stored: ${m.kept.join(', ')}`);
    if (m.filled.length) lines.push(`  filled from the newcomer: ${m.filled.join(', ')}`);
    if (m.combined.length) lines.push(`  combined, both kept: ${m.combined.join(', ')}`);
    const who = { existing: 'the stored one stays primary', newcomer: 'the newcomer\'s becomes primary', none: 'none on either side' }[m.provenance.primary];
    lines.push(`  provenance: ${who}; ${m.provenance.added.length} added`);
  }
  return lines.join('\n');
}
