/**
 * Tier 2: semantic tokens. What components use. Each theme maps the same
 * names onto primitives, so a theme is just a different set of references.
 *
 * A reference is "ramp.step" (e.g. "gray.950") or [ref, alpha] for a tint.
 */
import type { RampName } from './primitives.ts'

export type Ref = `${RampName}.${number}` | [`${RampName}.${number}`, number]
export type Theme = 'dark' | 'light'

/** Name → description. The docs and the token reference are generated from this. */
export const SEMANTIC_DOCS: Record<string, { group: string; use: string }> = {
  'surface-0': { group: 'Surface', use: 'Canvas: the app background, behind panels' },
  'surface-1': { group: 'Surface', use: 'Panels: inspectors, chart panels, cards (side navigation is surface-nav)' },
  'surface-2': { group: 'Surface', use: 'Control fill and header strips (buttons, table headers)' },
  'surface-3': { group: 'Surface', use: 'Overlays: popovers, menus, tooltips, dialogs, toasts' },
  'surface-bar': { group: 'Surface', use: 'Page chrome across the top: the app bar and header navigation. A step darker than the page in light, a shade in dark (below the canvas), so the header reads apart from the sidebar and the page' },
  'surface-nav': { group: 'Surface', use: 'Side navigation: the AppShell sidebar, a docs or settings menu. A step darker than the page in light, a step above the canvas in dark' },
  'surface-glass': { group: 'Surface', use: 'Glass: the sidebar over a chosen background. Translucent panel, blurred; text on it passes over any image' },
  'surface-hover': { group: 'Surface', use: 'Hover state on any surface' },
  'surface-active': { group: 'Surface', use: 'Pressed or toggled-on state on any surface' },
  field: { group: 'Surface', use: 'Text-entry background (inputs, selects)' },
  line: { group: 'Line', use: 'Dividers and panel borders' },
  'line-strong': { group: 'Line', use: 'Emphasised dividers, table header rule' },
  'line-field': { group: 'Line', use: 'Control borders; 3:1 against field (WCAG 1.4.11)' },
  fg: { group: 'Text', use: 'Primary text and icons' },
  'fg-muted': { group: 'Text', use: 'Secondary text: labels, metadata' },
  'fg-subtle': { group: 'Text', use: 'Tertiary text: placeholders, captions, units. 4.5:1 on surfaces 0-3, hover and primary-soft; use fg-muted on surface-active' },
  'fg-disabled': { group: 'Text', use: 'Disabled text' },
  primary: { group: 'Intent', use: 'Primary fill: main action, selection' },
  'primary-hover': { group: 'Intent', use: 'Primary fill, hovered' },
  'primary-fg': { group: 'Intent', use: 'Text on primary fill' },
  'primary-text': { group: 'Intent', use: 'Primary as text or icon on a surface (links)' },
  'primary-soft': { group: 'Intent', use: 'Primary tint: selected rows, primary tags' },
  success: { group: 'Intent', use: 'Success fill' },
  'success-hover': { group: 'Intent', use: 'Success fill, hovered' },
  'success-fg': { group: 'Intent', use: 'Text on success fill' },
  'success-text': { group: 'Intent', use: 'Success as text on a surface' },
  'success-soft': { group: 'Intent', use: 'Success tint' },
  warning: { group: 'Intent', use: 'Warning fill' },
  'warning-hover': { group: 'Intent', use: 'Warning fill, hovered' },
  'warning-fg': { group: 'Intent', use: 'Text on warning fill (dark: amber is light)' },
  'warning-text': { group: 'Intent', use: 'Warning as text on a surface' },
  'warning-soft': { group: 'Intent', use: 'Warning tint' },
  danger: { group: 'Intent', use: 'Danger fill: destructive actions' },
  'danger-hover': { group: 'Intent', use: 'Danger fill, hovered' },
  'danger-fg': { group: 'Intent', use: 'Text on danger fill' },
  'danger-text': { group: 'Intent', use: 'Danger as text on a surface' },
  'danger-soft': { group: 'Intent', use: 'Danger tint' },
  info: { group: 'Intent', use: 'Info fill: information that needs no action (never the main action)' },
  'info-hover': { group: 'Intent', use: 'Info fill, hovered' },
  'info-fg': { group: 'Intent', use: 'Text on info fill' },
  'info-text': { group: 'Intent', use: 'Info as text or icon on a surface' },
  'info-soft': { group: 'Intent', use: 'Info tint: info callouts and tags' },
  today: { group: 'Utility', use: 'The today marker on a timeline: line and label fill. Used for nothing else' },
  'today-fg': { group: 'Utility', use: 'Text on the today label' },
  focus: { group: 'Utility', use: 'Focus ring' },
  backdrop: { group: 'Utility', use: 'Behind modal dialogs' },
}

/**
 * How the Navy palettes are used in each mode. The guidance they publish is by
 * palette (Action for actions, Danger for destructive), not by mode, so the
 * steps below are Noodle's choice:
 *
 *   light          The page is shaded, never white, and layers go either
 *                  way from it: the sidebar (100) and header (150) darker,
 *                  panels lighter (000). Pure white is only for menus,
 *                  dialogs and fields. The page stays near 95% lightness and
 *                  low in colour, where Carbon (Gray 10), Polaris
 *                  and Blueprint keep theirs: darker reads as murky, and
 *                  takes the contrast that links and grey text need.
 *                  Fills take the dark end (700, 800) under white text;
 *                  the main action is Action 800, navy, so a button is never
 *                  the same blue as a link (700).
 *   dark           Depth also goes lighter: page 900, panels 700, menus 600,
 *                  hover 500. Fills stay at 700 and 800 so they don't glare;
 *                  words and lines in a colour move to 300 and 400.
 *   high contrast  A brand of its own (brands.ts): pure black and white, no
 *                  tinted surfaces, Action 800 in light and 300 in dark, and
 *                  every word at 7:1.
 */
export const SEMANTIC: Record<Theme, Record<string, Ref>> = {
  dark: {
    'surface-0': 'gray.950',
    'surface-1': 'gray.850',
    // Chrome: the header a shade below the canvas, the sidebar a step above it.
    'surface-bar': 'gray.1000',
    'surface-nav': 'gray.900',
    'surface-glass': ['gray.850', 0.9],
    'surface-2': 'gray.800',
    'surface-3': 'gray.800',
    'surface-hover': 'gray.750',
    'surface-active': ['gray.700', 0.7],
    field: 'gray.950',
    line: 'gray.750',
    'line-strong': 'gray.700',
    'line-field': 'gray.500',
    fg: 'gray.100',
    'fg-muted': 'gray.300',
    'fg-subtle': 'gray.400',
    'fg-disabled': 'gray.600',
    primary: 'blue.700',
    'primary-hover': 'blue.800',
    'primary-fg': 'gray.25',
    'primary-text': 'blue.300',
    'primary-soft': ['blue.500', 0.24],
    success: 'green.800',
    'success-hover': 'green.900',
    'success-fg': 'gray.25',
    'success-text': 'green.400',
    'success-soft': ['green.500', 0.18],
    warning: 'amber.500',
    'warning-hover': 'amber.400',
    'warning-fg': 'gray.1000',
    'warning-text': 'amber.400',
    'warning-soft': ['amber.500', 0.16],
    danger: 'red.700',
    'danger-hover': 'red.800',
    'danger-fg': 'gray.25',
    'danger-text': 'red.400',
    'danger-soft': ['red.500', 0.18],
    info: 'blue.400',
    'info-hover': 'blue.300',
    'info-fg': 'gray.1000',
    'info-text': 'blue.300',
    'info-soft': ['blue.400', 0.14],
    today: 'purple.400',
    'today-fg': 'gray.1000',
    focus: 'blue.400',
    backdrop: ['gray.1000', 0.6],
  },
  light: {
    // A shaded canvas, never white: panels a step lighter, overlays lightest.
    'surface-0': 'gray.75',
    'surface-1': 'gray.25',
    // Chrome: the sidebar a step darker than the page, the header another, so they frame it.
    'surface-bar': 'gray.150',
    'surface-nav': 'gray.100',
    'surface-glass': ['gray.25', 0.9],
    'surface-2': 'gray.100',
    'surface-3': 'gray.0',
    'surface-hover': 'gray.125',
    'surface-active': 'gray.200',
    field: 'gray.0',
    line: 'gray.200',
    'line-strong': 'gray.300',
    'line-field': 'gray.500',
    fg: 'gray.950',
    'fg-muted': 'gray.700',
    'fg-subtle': 'gray.675',
    'fg-disabled': 'gray.400',
    primary: 'blue.800',
    'primary-hover': 'blue.900',
    'primary-fg': 'gray.0',
    'primary-text': 'blue.700',
    'primary-soft': ['blue.200', 0.5],
    success: 'green.800',
    'success-hover': 'green.900',
    'success-fg': 'gray.0',
    'success-text': 'green.900',
    'success-soft': ['green.500', 0.2],
    warning: 'amber.500',
    'warning-hover': 'amber.600',
    'warning-fg': 'gray.1000',
    'warning-text': 'amber.800',
    'warning-soft': ['amber.400', 0.35],
    danger: 'red.700',
    'danger-hover': 'red.800',
    'danger-fg': 'gray.0',
    'danger-text': 'red.800',
    'danger-soft': ['red.500', 0.13],
    info: 'blue.700',
    'info-hover': 'blue.800',
    'info-fg': 'gray.0',
    'info-text': 'blue.700',
    'info-soft': 'blue.100',
    today: 'purple.700',
    'today-fg': 'gray.0',
    focus: 'blue.700',
    backdrop: ['gray.1000', 0.35],
  },
}

/**
 * Windows high contrast (`forced-colors: active`): the system colour each token
 * takes, in every theme and brand. The browser throws away author colours there
 * but keeps system ones, so a fill that carries state (a chosen radio, a switch,
 * a progress bar) has to be one of these or it vanishes (FB-320). Tints and
 * surfaces go to the page colour; selection is drawn as an outline in base.css.
 */
export const FORCED_COLORS: Record<string, 'Canvas' | 'CanvasText' | 'GrayText' | 'Highlight' | 'HighlightText' | 'LinkText'> = {
  'surface-0': 'Canvas',
  'surface-1': 'Canvas',
  'surface-bar': 'Canvas',
  'surface-nav': 'Canvas',
  'surface-glass': 'Canvas',
  'surface-2': 'Canvas',
  'surface-3': 'Canvas',
  'surface-hover': 'Canvas',
  'surface-active': 'Canvas',
  field: 'Canvas',
  line: 'CanvasText',
  'line-strong': 'CanvasText',
  'line-field': 'CanvasText',
  fg: 'CanvasText',
  'fg-muted': 'CanvasText',
  'fg-subtle': 'CanvasText',
  'fg-disabled': 'GrayText',
  ...Object.fromEntries(
    ['primary', 'success', 'warning', 'danger', 'info'].flatMap((i) => [
      [i, 'Highlight'], [`${i}-hover`, 'Highlight'], [`${i}-fg`, 'HighlightText'],
      [`${i}-text`, i === 'primary' ? 'LinkText' : 'CanvasText'], [`${i}-soft`, 'Canvas'],
    ] as const),
  ),
  focus: 'CanvasText',
  today: 'Highlight',
  'today-fg': 'HighlightText',
}
