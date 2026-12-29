/**
 * The contrast contract: every text/fill pair the system uses, with its WCAG
 * minimum. Checked by `npm run tokens:check` and shown on Foundations → Colour.
 */
const TEXT = 4.5, LARGE = 3

/**
 * [foreground, background, minimum]. Translucent tokens are composited over the
 * background; a translucent background over surface-1, or over the surface
 * named after a slash ('primary-soft/surface-0': a selected row on the canvas).
 */
export const CONTRAST_PAIRS: [fg: string, bg: string, min: number][] = [
  ['fg', 'surface-0', 7],
  ['fg', 'surface-1', 7],
  ['fg', 'surface-3', 7],
  ['fg-muted', 'surface-0', TEXT],
  ['fg-muted', 'surface-1', TEXT],
  ['fg-muted', 'surface-2', TEXT],
  ['fg-muted', 'surface-3', TEXT],
  ['fg-muted', 'surface-active', TEXT],
  // fg-subtle is still text (captions, units, placeholders, table metadata): 4.5:1 wherever it's used.
  // The bundled map basemap (mapStyle.ts) draws coasts and boundaries in it, on land (surface-1)
  // and sea (surface-0): these two rows hold those lines above the 3:1 they need.
  // Page chrome: the header (surface-bar) and the sidebar (surface-nav) carry every kind of text, links and the focus ring.
  ['fg', 'surface-bar', 7],
  ['fg', 'surface-nav', 7],
  ['fg-muted', 'surface-bar', TEXT],
  ['fg-muted', 'surface-nav', TEXT],
  ['fg-subtle', 'surface-bar', TEXT],
  ['fg-subtle', 'surface-nav', TEXT],
  ['primary-text', 'surface-bar', TEXT],
  ['primary-text', 'surface-nav', TEXT],
  // Saved, in the header.
  ['success-text', 'surface-bar', TEXT],
  ['focus', 'surface-bar', LARGE],
  ['focus', 'surface-nav', LARGE],
  ['fg-subtle', 'surface-0', TEXT],
  ['fg-subtle', 'surface-1', TEXT],
  ['fg-subtle', 'surface-2', TEXT],
  ['fg-subtle', 'surface-3', TEXT],
  ['fg-subtle', 'surface-hover', TEXT],
  ['fg-subtle', 'primary-soft', TEXT],
  ['fg-subtle', 'primary-soft/surface-0', TEXT],
  ['fg-subtle', 'field', TEXT],
  ['fg', 'primary-soft', TEXT],
  ['fg-muted', 'primary-soft/surface-0', TEXT],
  ['primary-fg', 'primary', TEXT],
  ['primary-fg', 'primary-hover', TEXT],
  ['success-fg', 'success', TEXT],
  ['warning-fg', 'warning', TEXT],
  ['danger-fg', 'danger', TEXT],
  ['info-fg', 'info', TEXT],
  ['info-fg', 'info-hover', TEXT],
  ['primary-text', 'surface-1', TEXT],
  // Link colour on cards (surface-0): board card IDs use it.
  ['primary-text', 'surface-0', TEXT],
  ['success-text', 'surface-1', TEXT],
  ['warning-text', 'surface-1', TEXT],
  ['danger-text', 'surface-1', TEXT],
  ['info-text', 'surface-1', TEXT],
  ['info-text', 'surface-0', TEXT],
  ['primary-text', 'primary-soft', TEXT],
  // A chosen filter chip on the page.
  ['primary-text', 'primary-soft/surface-0', TEXT],
  // A count in the side navigation.
  ['primary-text', 'primary-soft/surface-nav', TEXT],
  ['success-text', 'success-soft', TEXT],
  ['warning-text', 'warning-soft', TEXT],
  ['danger-text', 'danger-soft', TEXT],
  ['info-text', 'info-soft', TEXT],
  // Info callouts: body text on the info tint, over panels and the canvas.
  ['fg', 'info-soft', TEXT],
  ['fg-muted', 'info-soft', TEXT],
  ['fg', 'info-soft/surface-0', TEXT],
  ['today-fg', 'today', TEXT],
  // The today line, over the chart's panel and an unstarted bar.
  ['today', 'surface-1', LARGE],
  ['today', 'surface-active', LARGE],
  ['line-field', 'field', LARGE],
  ['focus', 'surface-1', LARGE],
  ['focus', 'surface-0', LARGE],
  ['focus', 'surface-3', LARGE],
  // Glass (the sidebar over a chosen background): text passes over the worst
  // image, pure black or pure white, under the glass, in both themes.
  ['fg', 'surface-glass/black', TEXT],
  ['fg', 'surface-glass/white', TEXT],
  ['fg-muted', 'surface-glass/black', TEXT],
  ['fg-muted', 'surface-glass/white', TEXT],
  ['fg-subtle', 'surface-glass/black', TEXT],
  ['fg-subtle', 'surface-glass/white', TEXT],
  ['primary-text', 'surface-glass/black', TEXT],
  ['primary-text', 'surface-glass/white', TEXT],
  // Done on a board: the tick and the card's left edge, on a card (surface-0).
  ['success-text', 'surface-0', LARGE],
  ['success', 'surface-0', LARGE],
  // The Done column's header: title, count and icon on the success tint.
  ['fg', 'success-soft', TEXT],
  ['fg-muted', 'success-soft', TEXT],
  ['fg', 'danger-soft', TEXT],
  ['fg-muted', 'danger-soft', TEXT],
  // Annotation highlights (::highlight in base.css): body text, muted text and
  // links on the warning tint, over panels (surface-1) and the canvas (surface-0).
  ['fg', 'warning-soft', TEXT],
  ['fg-muted', 'warning-soft', TEXT],
  ['primary-text', 'warning-soft', TEXT],
  ['fg', 'warning-soft/surface-0', TEXT],
  ['fg-muted', 'warning-soft/surface-0', TEXT],
  ['primary-text', 'warning-soft/surface-0', TEXT],
  // A notebook's error output (stderr) on the warning tint: ANSI colours and captions in it.
  ['fg-subtle', 'warning-soft', TEXT],
  ['danger-text', 'warning-soft', TEXT],
  ['success-text', 'warning-soft', TEXT],
  // Whiteboard notes and shapes: fg text on each colour's tint over the canvas (surface-0).
  ['fg', 'primary-soft/surface-0', TEXT],
  ['fg', 'success-soft/surface-0', TEXT],
  ['fg', 'danger-soft/surface-0', TEXT],
  ['fg', 'surface-2', TEXT],
]
