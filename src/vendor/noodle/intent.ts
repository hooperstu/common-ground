/**
 * Intent is the one colour axis every component shares. It says what an
 * element means, never what colour it is:
 *
 *   none      neutral, the default
 *   primary   the main action in a region; selection; links
 *   info      information that needs no action (a blue tint with an icon, never a button)
 *   success   completed, healthy, safe to proceed
 *   warning   needs attention; reversible risk
 *   danger    destructive or irreversible; failure
 *
 * Intent is never the only signal: pair it with an icon or a label.
 */
export type Intent = 'none' | 'primary' | 'info' | 'success' | 'warning' | 'danger'

/** The intents an action (button, menu item, transition) may take: never info, which is never an action. */
export type ActionIntent = Exclude<Intent, 'info'>

/** Solid fill (filled buttons, toasts). Full class strings so Tailwind can see them. */
export const SOLID: Record<Intent, string> = {
  none: 'bg-surface-2 text-fg border-line-field hover:bg-surface-hover active:bg-surface-active',
  primary: 'bg-primary text-primary-fg border-transparent hover:bg-primary-hover',
  info: 'bg-info text-info-fg border-transparent hover:bg-info-hover',
  success: 'bg-success text-success-fg border-transparent hover:bg-success-hover',
  warning: 'bg-warning text-warning-fg border-transparent hover:bg-warning-hover',
  danger: 'bg-danger text-danger-fg border-transparent hover:bg-danger-hover',
}

/** Tinted background + intent text (tags, callouts, minimal buttons when active). */
export const SOFT: Record<Intent, string> = {
  none: 'bg-surface-2 text-fg-muted',
  primary: 'bg-primary-soft text-primary-text',
  info: 'bg-info-soft text-info-text',
  success: 'bg-success-soft text-success-text',
  warning: 'bg-warning-soft text-warning-text',
  danger: 'bg-danger-soft text-danger-text',
}

/**
 * SOFT on an opaque panel base: the tint is laid over surface-1 inside the
 * element, so a pill keeps the contrast `tokens:check` measured (X-text on
 * X-soft over surface-1) even inside a hovered, selected or tinted row.
 * Use for small text on a tint (tags, badges, counts).
 */
export const PILL: Record<Intent, string> = {
  none: 'bg-surface-active text-fg',
  primary: 'bg-surface-1 bg-linear-to-r from-primary-soft to-primary-soft text-primary-text',
  info: 'bg-surface-1 bg-linear-to-r from-info-soft to-info-soft text-info-text',
  success: 'bg-surface-1 bg-linear-to-r from-success-soft to-success-soft text-success-text',
  warning: 'bg-surface-1 bg-linear-to-r from-warning-soft to-warning-soft text-warning-text',
  danger: 'bg-surface-1 bg-linear-to-r from-danger-soft to-danger-soft text-danger-text',
}

/** Intent-coloured text on a neutral surface. */
export const TEXT: Record<Intent, string> = {
  none: 'text-fg',
  primary: 'text-primary-text',
  info: 'text-info-text',
  success: 'text-success-text',
  warning: 'text-warning-text',
  danger: 'text-danger-text',
}

/**
 * Whole-box colour for a callout that must be noticed (GOV.UK notification
 * banner): intent border all round over the intent tint. Neutral stays plain.
 */
export const BANNER: Record<Intent, string> = {
  none: 'border-line bg-surface-1',
  primary: 'border-primary bg-surface-1 bg-linear-to-r from-primary-soft to-primary-soft',
  info: 'border-info bg-surface-1 bg-linear-to-r from-info-soft to-info-soft',
  success: 'border-success bg-surface-1 bg-linear-to-r from-success-soft to-success-soft',
  warning: 'border-warning bg-surface-1 bg-linear-to-r from-warning-soft to-warning-soft',
  danger: 'border-danger bg-surface-1 bg-linear-to-r from-danger-soft to-danger-soft',
}

/** Left accent bar (callouts, toasts). */
export const ACCENT: Record<Intent, string> = {
  none: 'border-l-line-strong',
  primary: 'border-l-primary',
  info: 'border-l-info',
  success: 'border-l-success',
  warning: 'border-l-warning',
  danger: 'border-l-danger',
}
