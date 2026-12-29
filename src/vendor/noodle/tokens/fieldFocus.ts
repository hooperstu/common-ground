/**
 * The focus look of a form field: GOV.UK's yellow, with a near-black edge
 * inside it. Kept apart from `focus` (links and buttons), so the field someone
 * is in doesn't share the blue of everything else that is active.
 *
 * The same in every theme and brand. Yellow alone is about 1.3:1 on white, so
 * the pair does the work (WCAG technique C40): on a light surface the edge
 * carries the contrast, on a dark one the yellow does. Use them together.
 * Checked on every surface by `tokens:check`.
 *
 * Values: GOV.UK Frontend's focus colour and focus text colour
 * (design-system.service.gov.uk/get-started/focus-states).
 */
export const FIELD_FOCUS = {
  'field-focus': { value: '#ffdd00', forced: 'CanvasText', use: 'Ring round the form field in use, 3px. Always with field-focus-edge' },
  'field-focus-edge': { value: '#0b0c0c', forced: 'CanvasText', use: 'Border of the form field in use, inside the ring: carries the contrast on light surfaces' },
} as const

/** The better of ring and edge against any surface a field sits on (1.4.11), and one against the other (C40). */
export const FIELD_FOCUS_MIN = { surface: 3, pair: 9 }
/** The surfaces a field sits on. */
export const FIELD_FOCUS_SURFACES = ['surface-0', 'surface-1', 'surface-2', 'surface-3', 'surface-bar', 'surface-nav', 'field'] as const
