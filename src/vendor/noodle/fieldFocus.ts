/**
 * How a form field shows it is in use: a 3px yellow ring and a near-black edge
 * (tokens/fieldFocus.ts). The edge is important so it also covers an invalid
 * or ticked field's own border colour: yellow alone can't be seen on white.
 * No transition: focus shows at once.
 */

/** A box with the control inside it (text, number, combobox), or a control that is its own box. */
export const boxFocus =
  'focus-within:transition-none focus-within:border-field-focus-edge! focus-within:outline-3 focus-within:outline-offset-0 focus-within:outline-solid focus-within:outline-field-focus'

/** The same look while a field's list is open and focus is in the list. */
export const openFocus =
  'data-popup-open:transition-none data-popup-open:border-field-focus-edge! data-popup-open:outline-3 data-popup-open:outline-offset-0 data-popup-open:outline-solid data-popup-open:outline-field-focus'

/** A small control reached by keyboard: checkbox, radio, switch, colour swatch. */
export const markFocus =
  'focus-visible:transition-none focus-visible:border-field-focus-edge! focus-visible:outline-3 focus-visible:outline-offset-0 focus-visible:outline-solid focus-visible:outline-field-focus'
