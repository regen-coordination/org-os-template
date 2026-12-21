// The steward's preview folder (written by `render pages --preview`, src/pages/write.mjs). It holds the whole library,
// internal titles included, so no public plane may hold it (LIBRARY.md section 3, row 2): `validate` in the canon and
// `publish` in the plane both fail while it is there.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const PREVIEW_FOLDER = join('renders', 'preview');
export const PLANE_HOLDS_PREVIEW = 'The public plane holds a renders/preview folder: a preview holds what the plane does not publish. Remove that folder from the plane; the preview is written in the canon.';
/** True when the folder `planeDir` holds the steward's preview. */
export const holdsPreview = (planeDir) => existsSync(join(planeDir, PREVIEW_FOLDER));
