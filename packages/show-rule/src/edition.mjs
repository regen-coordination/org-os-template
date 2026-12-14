// packages/show-rule/src/edition.mjs — a library's record in the names every page reads (AT 4a, R1). The types have two
// editions, and until AT 4b a page meets both: whoever takes a record in asks here once, and reads a note's fields in the
// file's own names from then on. Which edition it is, and what each field is called, is the toolkit's one map
// (record-map.mjs), which imports nothing.
import { readRecord, schemaOfName } from '../../toolkit-framework/src/record-map.mjs';

/** A record of a library's type, whoever's: its type's last name (members.mjs draws six of them). */
const OF_A_LIBRARY = /\.kb\.([a-z][A-Za-z0-9]*)$/;

/**
 * `record` with the file's names for its fields: itself where it has them already (the first edition, and any record that is
 * not a library's), so asking twice changes nothing. Null for a record that says its public use in both editions, which
 * nobody can read: it is not drawn. `createdAt`, which no file holds, stays.
 * @param {string} collection
 * @param {Record<string, unknown>} record
 * @returns {Record<string, unknown> | null}
 */
export function inFileNames(collection, record) {
  const name = OF_A_LIBRARY.exec(collection)?.[1];
  if (name === undefined) return record;
  const read = readRecord(record, schemaOfName(name));
  if (read === null) return null;
  if (read.edition === 1) return record;
  return { ...read.object, ...(record.createdAt === undefined ? {} : { createdAt: record.createdAt }) };
}
