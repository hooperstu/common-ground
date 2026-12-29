/**
 * Non-colour scales: density, type, radius, motion, elevation, layers.
 * Each entry carries its own documentation so the docs are generated from
 * the same source as the CSS.
 */

export type Density = 'compact' | 'default' | 'comfortable'

/** Fixed heights. Density is a token: switching it resizes every control together. */
export const SIZES: Record<string, { use: string } & Record<Density, number>> = {
  'control-sm': { use: 'Small buttons and inputs: inside rows, tags, toolbars in panels', compact: 20, default: 24, comfortable: 28 },
  control: { use: 'Default buttons, inputs, selects, menu items', compact: 24, default: 28, comfortable: 32 },
  'control-lg': { use: 'Large controls: dialogs, empty states', compact: 32, default: 36, comfortable: 40 },
  row: { use: 'Table rows and list items', compact: 22, default: 28, comfortable: 34 },
  header: { use: 'Panel header strip and tab strip', compact: 24, default: 28, comfortable: 32 },
  bar: { use: 'App toolbar', compact: 32, default: 36, comfortable: 44 },
}

export const DENSITY_DOCS: Record<Density, string> = {
  compact: 'Maximum information per screen. For expert users on large monitors scanning many rows.',
  default: 'The standard. Dense but comfortable for a full day of work.',
  comfortable: 'Larger targets. For touch screens, occasional users, and presenting.',
}

/**
 * Type scale: one family, seven steps. Sizes are in CSS pixels at the browser's
 * default text size (16px); the CSS uses rem, so every step grows with the
 * reader's browser text size and with zoom. `pt` is the same size in points
 * (1pt = 4/3 px), for print and for designers who spec in points.
 *
 * Accessibility: nothing is ever smaller than MIN_TEXT_PX (12px, 9pt), and
 * body text is 14px (10.5pt). Line heights are at least 1.33x the size, and
 * no step sets a fixed height around its text, so WCAG 2.2 1.4.4 (resize to
 * 200%), 1.4.10 (reflow) and 1.4.12 (text spacing) hold. ds-lint blocks any
 * font size that is not one of these steps (FB-151).
 */
export const MIN_TEXT_PX = 12

export const TYPE: Record<string, { size: number; pt: number; line: number; use: string }> = {
  '2xs': { size: 12, pt: 9, line: 16, use: 'The smallest text: labels, captions, help and error text, tags, badges, keyboard keys, chart axes and legends' },
  xs: { size: 14, pt: 10.5, line: 20, use: 'Body: running text, controls, menu items, table cells, tooltips' },
  sm: { size: 16, pt: 12, line: 24, use: 'Panel titles, lead paragraphs, large controls, chart titles' },
  md: { size: 18, pt: 13.5, line: 26, use: 'Dialog titles and section headings' },
  lg: { size: 24, pt: 18, line: 32, use: 'Page titles' },
  xl: { size: 30, pt: 22.5, line: 38, use: 'Headline figures (Stat values) and landing-page section headings' },
  '2xl': { size: 40, pt: 30, line: 48, use: 'Hero headline on landing pages only' },
}

/** A text role: one job that text does on screen, the step it uses, and its weight. */
export type TypeRole = { step: '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'; weight: 'regular' | 'medium' | 'semibold'; use: string }

/**
 * Every job text does, and the step it uses. Pick the role, then use its step;
 * a design that needs text the roles don't cover is a gap to raise in
 * FEEDBACK.md, not a new size. Point values come from TYPE.
 */
export const TYPE_ROLES = {
  hero: { step: '2xl', weight: 'semibold', use: 'Landing-page hero headline' },
  'landing-heading': { step: 'xl', weight: 'semibold', use: 'Section headings on landing pages' },
  'stat-value': { step: 'xl', weight: 'semibold', use: 'The headline number in a Stat, and a gauge reading' },
  'chart-total': { step: 'lg', weight: 'semibold', use: 'The total in the middle of a donut chart' },
  'page-title': { step: 'lg', weight: 'semibold', use: 'The one title of a page (PageHeader, docs, settings)' },
  'dialog-title': { step: 'md', weight: 'semibold', use: 'Dialog, sheet and drawer titles' },
  'section-heading': { step: 'md', weight: 'semibold', use: 'Headings that divide a page into sections (h2)' },
  'panel-title': { step: 'sm', weight: 'semibold', use: 'Panel, card and inspector titles (h3)' },
  lead: { step: 'sm', weight: 'regular', use: 'The first paragraph under a page title' },
  'chart-title': { step: 'sm', weight: 'semibold', use: 'The title drawn inside a chart' },
  'control-lg': { step: 'sm', weight: 'medium', use: 'Text in large buttons and inputs' },
  reading: { step: 'sm', weight: 'regular', use: 'Text people read end to end: report and document body (DocumentFrame, .noodle-content[data-reading])' },
  body: { step: 'xs', weight: 'regular', use: 'Workspace running text, descriptions, list items' },
  control: { step: 'xs', weight: 'medium', use: 'Text in default buttons, inputs, selects, tabs and menu items' },
  'table-cell': { step: 'xs', weight: 'regular', use: 'Table and grid cell values' },
  'table-header': { step: 'xs', weight: 'semibold', use: 'Table and grid column headers' },
  tooltip: { step: 'xs', weight: 'regular', use: 'Tooltips, including chart tooltips' },
  code: { step: 'xs', weight: 'regular', use: 'Code blocks and the code editor (mono)' },
  label: { step: '2xs', weight: 'medium', use: 'Form field labels, Stat labels, eyebrow labels' },
  'control-sm': { step: '2xs', weight: 'medium', use: 'Text in small buttons and inputs' },
  help: { step: '2xs', weight: 'regular', use: 'Help text under a field, and field error messages' },
  caption: { step: '2xs', weight: 'regular', use: 'Captions, timestamps, metadata, figure captions' },
  tag: { step: '2xs', weight: 'medium', use: 'Tags, badges, count badges, avatars initials' },
  kbd: { step: '2xs', weight: 'regular', use: 'Keyboard keys (Kbd) and code-language labels (mono)' },
  'chart-axis': { step: '2xs', weight: 'regular', use: 'Chart axis ticks and axis names' },
  'chart-legend': { step: '2xs', weight: 'regular', use: 'Chart legends and visual-map labels' },
  'chart-label': { step: '2xs', weight: 'regular', use: 'Data labels drawn on chart marks (pie, treemap, sankey, graph)' },
} as const satisfies Record<string, TypeRole>

export const WEIGHTS = { regular: 400, medium: 500, semibold: 600 }

export const RADIUS: Record<string, { px: number; use: string }> = {
  sm: { px: 2, use: 'Controls, tags, cells: anything inside a dense layout' },
  md: { px: 3, use: 'Overlays: popovers, menus, dialogs, toasts' },
  lg: { px: 4, use: 'Cards and callouts on open canvas' },
}

/** Motion: short and functional. All durations become 0 under prefers-reduced-motion. */
export const DURATION: Record<string, { ms: number; use: string }> = {
  instant: { ms: 0, use: 'State that must not lag: selection, focus' },
  fast: { ms: 75, use: 'Hover and press feedback, tooltips' },
  base: { ms: 150, use: 'Overlays opening and closing, tab indicator' },
  slow: { ms: 250, use: 'Toasts entering, panels collapsing' },
}

export const EASING: Record<string, { value: string; use: string }> = {
  standard: { value: 'cubic-bezier(0.2, 0, 0, 1)', use: 'Moving or resizing something on screen' },
  enter: { value: 'cubic-bezier(0, 0, 0.2, 1)', use: 'Something appearing (decelerates in)' },
  exit: { value: 'cubic-bezier(0.4, 0, 1, 1)', use: 'Something leaving (accelerates out)' },
}

/**
 * Elevation: how far a surface sits above the canvas. Panels sit flat and are
 * separated by hairlines, not shadows; only things that float get a shadow.
 */
export const ELEVATION: Record<string, { use: string; dark: string; light: string }> = {
  '0': { use: 'Canvas and panels: separated by lines, never shadows', dark: 'none', light: 'none' },
  '1': { use: 'Sticky headers and floating map controls', dark: '0 1px 2px oklch(0 0 0 / 0.4)', light: '0 1px 2px oklch(0.2 0.02 239 / 0.08)' },
  '2': { use: 'Popovers, menus, tooltips, toasts', dark: '0 4px 16px oklch(0 0 0 / 0.45), 0 0 0 1px oklch(0 0 0 / 0.25)', light: '0 4px 16px oklch(0.2 0.02 239 / 0.12), 0 0 0 1px oklch(0.2 0.02 239 / 0.08)' },
  '3': { use: 'Dialogs', dark: '0 12px 40px oklch(0 0 0 / 0.55), 0 0 0 1px oklch(0 0 0 / 0.3)', light: '0 12px 40px oklch(0.2 0.02 239 / 0.18), 0 0 0 1px oklch(0.2 0.02 239 / 0.08)' },
}

/** Layers: the stacking order of everything that floats. Use these, never a raw z-index. */
export const LAYERS: Record<string, { z: number; use: string }> = {
  behind: { z: -1, use: 'Decoration behind page content (Background), inside an isolate parent' },
  base: { z: 0, use: 'Page content' },
  sticky: { z: 10, use: 'Sticky table headers, in-panel tooltips' },
  backdrop: { z: 40, use: 'Behind a modal dialog' },
  modal: { z: 50, use: 'Dialogs, command palette' },
  popover: { z: 60, use: 'Popovers, menus, selects (above dialogs, so they work inside one)' },
  toast: { z: 70, use: 'Toasts' },
  tooltip: { z: 80, use: 'Tooltips: always on top' },
}

/**
 * Print: the page box, and the room kept on every printed page for the
 * marking banners (FB-027). In millimetres. On paper the light theme is used
 * whatever the screen's theme (tokens.css repeats the light values in print).
 */
export const PRINT: Record<string, { mm: number; use: string }> = {
  'margin-block': { mm: 12, use: 'Top and bottom page margin (@page)' },
  'margin-inline': { mm: 14, use: 'Left and right page margin (@page)' },
  'banner-space': { mm: 8, use: 'Room kept at the top and bottom of every printed page for the MarkingBanner fixed there' },
}
