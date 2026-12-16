/** The error every reader of a portal file throws, apart from the files it reads (0.2.0, item 1): a browser draws a page
 *  through modules that throw it, and none of them may reach Node through it. config.ts gives the same classes. */
export class PortalConfigError extends Error {}

/** A new portal would be written where one already is. */
export class PortalExists extends PortalConfigError {}
