/** The skins the client ships. Each is a CSS file of tokens beside this one (house.css, bare.css, rc.css), imported
 *  by index.css; a skin is chosen by `data-skin` on <html> (skin.ts). Add one: packages/admin/README.md. */
export interface Skin { id: string; label: string }
export const SKINS: readonly Skin[] = [
  { id: 'bare', label: 'Bare' },
  { id: 'house', label: 'Hub' }, // the Hub's own look (Q66): the id stays the code name
  { id: 'rc', label: 'Regen Coordination' }, // Regen Coordination's DESIGN.md v1.0.0: sky-to-sun, Poppins and Inter
  { id: 'plain', label: 'Plain' }, // the one-pagers' look: white paper, a system serif, blue links (portals spec 2026-11-27 §3.6)
]
/** The skin of last resort and of the shipped build: house owns the plain :root (house.css). */
export const FALLBACK_SKIN = 'house'
