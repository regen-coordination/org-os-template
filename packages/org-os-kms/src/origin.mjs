// packages/org-os-kms/src/origin.mjs — whether an entry came from elsewhere: the one test, asked by the page model (the
// "from a peer" line) and by the one matcher (a store holding any such entry needs a leave-off list to publish or export).
// The test itself is the show rule's (record.mjs fromElsewhere, LIB4 lead H): sourceUri or viaUri set and not an at://
// record of the library's own account, or a did or account that is not its own. A url or a web-address lineage alone is not.

import { fromElsewhere as elsewhere } from '../../show-rule/src/record.mjs';

/** The account an at:// address belongs to. */
export const didOf = (uri) => uri.slice('at://'.length).split('/')[0];

/** Whether `object` came from elsewhere. `ownDid` is the library's own account (kms.yaml atproto.did), where it has one.
 *  @param {Record<string, unknown>} object @param {Record<string, any>} [config] @param {string | null} [ownDid] */
export function fromElsewhere(object, config, ownDid = config?.atproto?.did ?? null) {
  return elsewhere(object ?? {}, ownDid);
}
