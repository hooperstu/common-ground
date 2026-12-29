import { Truncated } from './Tooltip'
import type { ReactNode } from 'react'
import { Lock, ShieldAlert, ShieldCheck, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { PILL, SOLID, type Intent } from './intent'
import type { MarkingTone } from './tokens/marking.ts'

export type { MarkingTone }

/**
 * One level of a marking scheme: its name as written, the intent it falls back
 * to, and optionally its marking colour (`tone`). Without a tone, a level named
 * OFFICIAL-SENSITIVE, SECRET or TOP SECRET takes that level's colour (MOD.UK
 * grey, pink, yellow); any other level (OFFICIAL too) is drawn in its intent.
 */
export type MarkingLevel = { name: string; intent: Intent; tone?: MarkingTone | null }

/**
 * Fill and text per marking colour (tokens/marking.ts). These are not intents:
 * a marking keeps its colour in every theme and brand, and danger red stays for
 * destructive actions. Full class strings so Tailwind can see them.
 */
export const MARKING_SOLID: Record<MarkingTone, string> = {
  'official-sensitive': 'bg-marking-official-sensitive text-marking-official-sensitive-fg border-transparent',
  secret: 'bg-marking-secret text-marking-secret-fg border-transparent',
  'top-secret': 'bg-marking-top-secret text-marking-top-secret-fg border-transparent',
}

/** The standard levels' colours, by name. Used for levels without a `tone`, and for markings outside the scheme in use. */
export const MARKING_TONE: Record<string, MarkingTone> = {
  'OFFICIAL-SENSITIVE': 'official-sensitive',
  SECRET: 'secret',
  'TOP SECRET': 'top-secret',
}

export const MARKING_TONE_ICON: Record<MarkingTone, LucideIcon> = {
  'official-sensitive': ShieldAlert,
  secret: Lock,
  'top-secret': Lock,
}

/**
 * A marking scheme: its levels from lowest to highest. The app's own (a
 * configurable scheme) is set once with `setMarkingScheme`, before rendering.
 * The text shown is always the app's; the scheme only ranks it and picks the
 * intent, which is a second signal beside the words, never the only one.
 */
export type MarkingScheme = readonly MarkingLevel[]

/** The default: the UK Government Security Classifications. */
export const UK_MARKING_SCHEME: MarkingScheme = [
  { name: 'OFFICIAL', intent: 'none' },
  { name: 'OFFICIAL-SENSITIVE', intent: 'warning' },
  { name: 'SECRET', intent: 'danger' },
  { name: 'TOP SECRET', intent: 'danger' },
]

let current: MarkingScheme = UK_MARKING_SCHEME

/**
 * Use the app's marking scheme everywhere (banners, tags, ranking, the
 * highest marking on a page). Call once at start-up, beside initTheme. Level
 * names are matched without regard to case.
 */
export function setMarkingScheme(scheme: MarkingScheme) {
  if (!scheme.length) throw new Error('A marking scheme needs at least one level')
  current = scheme.map((l) => ({ name: l.name.trim().toUpperCase(), intent: l.intent, ...(l.tone !== undefined && { tone: l.tone }) }))
}

/** The scheme in use. */
export const markingScheme = (): MarkingScheme => current

/**
 * Default intent per level of the UK scheme. Kept for older code: the scheme
 * in use is `markingScheme()`.
 */
export const MARKING_INTENT: Record<string, Intent> = Object.fromEntries(UK_MARKING_SCHEME.map((l) => [l.name, l.intent]))

export const MARKING_ICON: Record<Intent, LucideIcon> = {
  none: ShieldCheck,
  primary: ShieldCheck,
  info: ShieldCheck,
  success: ShieldCheck,
  warning: ShieldAlert,
  danger: Lock,
}

/** The level a marking is, or starts with ("SECRET // ABC", "SECRET UK EYES ONLY" → SECRET): its index, or -1. */
function levelIndex(marking: string, scheme: MarkingScheme): number {
  const m = marking.trim().toUpperCase()
  let best = -1
  let bestLength = -1
  scheme.forEach((l, i) => {
    const n = l.name.toUpperCase()
    const hit = m === n || m.startsWith(n + ' ') || m.startsWith(n + '-') || m.startsWith(n + '/')
    // The longest match names the level ("OFFICIAL-SENSITIVE", not "OFFICIAL").
    if (hit && n.length > bestLength) { best = i; bestLength = n.length }
  })
  return best
}

const STANDARD: MarkingScheme = Object.keys(MARKING_TONE).map((name) => ({ name, intent: 'none' as const }))

/**
 * The marking colour for a marking string: its level's `tone`, else the
 * standard level of that name ("SECRET // ABC" → secret), also for a standard
 * level the scheme in use doesn't list. OFFICIAL has none (neutral, as
 * unmarked paper is white). A level set to `tone: null` opts out. Undefined when there is none: draw the
 * level's intent instead (`markingIntent`).
 */
export function markingTone(marking: string, scheme: MarkingScheme = current): MarkingTone | undefined {
  const i = levelIndex(marking, scheme)
  if (i >= 0) {
    const l = scheme[i]
    if (l.tone !== undefined) return l.tone ?? undefined
    return MARKING_TONE[l.name.toUpperCase()]
  }
  const j = levelIndex(marking, STANDARD)
  return j < 0 ? undefined : MARKING_TONE[STANDARD[j].name]
}

/** Fill classes and icon for a marking: its tone's, or with an explicit intent (or no tone) its intent's. */
function markingLook(marking: string, intent?: Intent): { fill: string; Icon: LucideIcon; tone?: MarkingTone; intent: Intent } {
  const tone = intent ? undefined : markingTone(marking)
  if (tone) return { fill: MARKING_SOLID[tone], Icon: MARKING_TONE_ICON[tone], tone, intent: 'none' }
  const i = intent ?? markingIntent(marking)
  return { fill: SOLID[i].replace(/hover:\S+|active:\S+/g, ''), Icon: MARKING_ICON[i], intent: i }
}

/** Intent for a marking string: its level's intent in the scheme (the app's, by default); 'none' for anything else. Banners and tags draw a level's marking colour (`markingTone`) where it has one. */
export function markingIntent(marking: string, scheme: MarkingScheme = current): Intent {
  const i = levelIndex(marking, scheme)
  return i < 0 ? 'none' : scheme[i].intent
}

/**
 * The protective marking of everything on screen, as the app writes it (for
 * example "SECRET // ABC / DEF // UK EYES ONLY"), with optional caveats or
 * handling text. Noodle never computes the words; the marking scheme
 * (`setMarkingScheme`, UK by default) only picks the colour and icon: the
 * level's marking colour (`markingTone`), else its intent.
 *
 * A slim full-width strip of fixed height. `position="top"` sits above the app
 * bar and stays there when the page scrolls; `"bottom"` repeats it at the
 * foot. In print both become fixed to the page edge, so the browser repeats
 * them on every printed page. Leave room with an @page margin (see docs).
 */
export function MarkingBanner({ marking, caveats, position = 'top', sticky = true, intent, className }: {
  /** The marking, shown exactly as given (uppercased). */
  marking: string
  /** Caveats, descriptors or handling text after the marking: "UK EYES ONLY", "Handle via approved systems". */
  caveats?: ReactNode
  position?: 'top' | 'bottom'
  /** Stick to the top/bottom of the scrolling container. Turn off when the banner is already outside the scrolling area. */
  sticky?: boolean
  /** Draw in this intent instead of the marking's colour (`markingTone`) or the scheme's intent. */
  intent?: Intent
  className?: string
}) {
  const { fill, Icon, tone } = markingLook(marking, intent)
  return (
    <div
      role="note"
      aria-label="Protective marking"
      data-marking-banner={position}
      data-marking-tone={tone}
      className={clsx(
        'flex h-5 w-full shrink-0 items-center justify-center gap-1.5 overflow-hidden border-line px-2 text-2xs whitespace-nowrap',
        fill,
        position === 'top' ? 'border-b' : 'border-t',
        sticky && clsx('sticky z-(--layer-sticky)', position === 'top' ? 'top-0' : 'bottom-0'),
        // Print: pin to the page edge so it repeats on every page; keep the fill.
        'print:fixed print:inset-x-0 print:[print-color-adjust:exact] print:[-webkit-print-color-adjust:exact]',
        position === 'top' ? 'print:top-0' : 'print:bottom-0',
        className,
      )}
    >
      <Icon size={11} aria-hidden className="shrink-0" />
      <span className="font-semibold tracking-wide uppercase">{marking}</span>
      {caveats && (
        <Truncated><span className="min-w-0 truncate focus-visible:outline-current">
          <span aria-hidden className="mx-0.5">·</span>
          {caveats}
        </span></Truncated>
      )}
    </div>
  )
}

/** The UK scheme's levels from lowest to highest. Kept for older code: ranking uses the scheme in use. */
export const MARKING_LEVELS = ['OFFICIAL', 'OFFICIAL-SENSITIVE', 'SECRET', 'TOP SECRET'] as const

/** A marking's level: its index in the scheme (lowest first), by exact level or the level it starts with; -1 if none. */
export function markingRank(marking: string, scheme: MarkingScheme = current): number {
  return levelIndex(marking, scheme)
}

/**
 * The highest of several markings, in the scheme in use: what a page banner
 * shows when the system, the record and anything embedded each have one. Ties
 * keep the first given (so the system's own wording wins). Empty and missing
 * values are skipped.
 */
export function highestMarking(...markings: (string | null | undefined)[]): string | undefined {
  let top: string | undefined
  for (const m of markings) if (m && (top === undefined || markingRank(m) > markingRank(top))) top = m
  return top
}

/**
 * A marking as a Tag: the marking's colour (`markingTone`) and icon, uppercased
 * text. A level without a marking colour is a tinted Tag in its intent. For
 * one record or version, not the page. The text is never cut, because the end
 * of a marking is where its caveat is: it wraps where the text around it
 * wraps, and in a column that hugs its content it widens the column.
 */
export function MarkingTag({ marking, caveats, intent, className }: { marking: string; caveats?: string[]; intent?: Intent; className?: string }) {
  const look = markingLook(marking, intent)
  const text = markingText(marking, caveats)
  const Icon = look.Icon
  // Tag's shape, with the marking's own fill (Tag's fills are intents), as tall as its text.
  return (
    <span
      data-marking-tone={look.tone}
      className={clsx('inline-flex min-h-4.5 max-w-full items-center gap-1 rounded-sm px-1.5 py-px text-2xs font-medium', look.tone ? look.fill : PILL[look.intent], className)}
    >
      <Icon size={11} aria-hidden className="shrink-0" />
      <span className="min-w-0 wrap-break-word">{text}</span>
    </span>
  )
}

/** A marking's words as MarkingTag shows them: uppercased, with its caveats. */
export const markingText = (marking: string, caveats?: string[]) => [marking.toUpperCase(), ...(caveats ?? [])].join(' · ')
