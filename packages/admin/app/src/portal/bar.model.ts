/** The instance's shared bar and its themes, as a portal's model carries them (PortalBar.tsx). The same shapes as org-os
 *  0.7.1's house (server/instanceBar.ts, server/instanceThemes.ts), so the same bar and the same six worlds show on
 *  every site of an instance: here the bar comes from the portal config's `bar:` block, the themes from
 *  `house/themes.yaml`. */
export interface BarSite { label: string; href: string; current: boolean; note?: string }
export interface PortalBarModel { label: string | null; sites: BarSite[] }
export interface PortalTheme { id: string; label: string; scheme: 'light' | 'dark'; note?: string }
