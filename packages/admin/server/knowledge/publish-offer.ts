/** Whether the Hub offers 'publish' for a library, and what it says where it does not (LIBRARY.md section 2, L2 item 5).
 *  Only a public plane publishes; a private library and a canon are told the sequence in plain words. */

export const PRIVATE_SEQUENCE = 'This library is private, so it is not published from here. To publish it, name a public plane for it in kms.yaml, export it into that plane, then publish from the plane.'
export const canonSequence = (plane: string): string => `This library is a canon, so it is not published from here. To publish it, export it into its public plane (${plane}), then publish from the plane.`

/** The library's plane role, as kms's own planeRole reads it. A stub until item 5 is built. */
export function offerRole(_config: unknown): string | null { return null }
