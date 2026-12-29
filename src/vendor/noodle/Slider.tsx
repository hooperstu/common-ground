import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Slider as BaseSlider } from '@base-ui/react/slider'
import { Pause, Play } from 'lucide-react'
import clsx from 'clsx'
import { IconButton } from './Button'
import type { ControlSize } from './Input'

/**
 * A mark under the track: a bare value, or a value with a visible label.
 * Marks are drawn at the value's position; they never change what the
 * slider can be set to (that is `step`).
 */
export type SliderMark = number | { value: number; label?: ReactNode }

type SliderBase = {
  /** The visible name, also the accessible name of every thumb. */
  label: string
  /** Keep the label for screen readers only (a toolbar that already says what it steps through). */
  hideLabel?: boolean
  /** Lowest value. Ignored when `values` is given (then 0). Default 0. */
  min?: number
  /** Highest value. Ignored when `values` is given (then `values.length - 1`). Default 100. */
  max?: number
  /** Distance between allowed values. Ignored when `values` is given (then 1). Default 1. */
  step?: number
  /** How far Page Up / Page Down and Shift + arrow move. Default 10 steps, or a tenth of `values`. */
  largeStep?: number
  /**
   * One label per step, for a slider over named positions (dates, run ids,
   * versions). The value is then the index into this list, and each label is
   * shown as the value and read out as `aria-valuetext`.
   */
  values?: readonly string[]
  /** Text for a value, shown and read out. Default: the number in the user's locale. Not used with `values`. */
  format?: (value: number) => string
  /** Show the current value beside the label. Default true. */
  showValue?: boolean
  /**
   * Marks under the track. `true` puts one at every step (labelling the ends
   * with `values` or `format`); an array places them where you say.
   */
  marks?: boolean | readonly SliderMark[]
  disabled?: boolean
  /** Submits the value (one hidden range input per thumb) with a form. */
  name?: string
  size?: ControlSize
  /** Layout only. */
  className?: string
}

export type SliderProps = SliderBase & {
  value?: number
  defaultValue?: number
  /** Every change: drag, key, track press, and each play step. */
  onValueChange?: (value: number) => void
  /** When a drag or key press ends; use it for work too heavy to run while dragging. */
  onValueCommitted?: (value: number) => void
  /**
   * Show a Play / Pause button that steps through the values in order, for
   * a chart or map over time. Playing never starts by itself; it stops at the
   * end (or wraps, with `loop`) and as soon as the person moves the slider.
   */
  play?: boolean
  /** Time on each step while playing, in ms. Default 1000. */
  playInterval?: number
  /** Go back to the start after the last step instead of stopping. */
  loop?: boolean
}

export type RangeSliderProps = SliderBase & {
  value?: readonly [number, number]
  defaultValue?: readonly [number, number]
  onValueChange?: (value: [number, number]) => void
  onValueCommitted?: (value: [number, number]) => void
  /** Names for the two thumbs, added to the label. Default `['from', 'to']`. */
  thumbLabels?: readonly [string, string]
  /** Fewest steps that must stay between the two thumbs. Default 0. */
  minStepsBetweenValues?: number
}

const THUMB: Record<ControlSize, string> = { sm: 'size-3', md: 'size-3.5', lg: 'size-4.5' }
const TRACK: Record<ControlSize, string> = { sm: 'h-1', md: 'h-1', lg: 'h-1.5' }
const CONTROL: Record<ControlSize, string> = { sm: 'h-control-sm', md: 'h-control', lg: 'h-control-lg' }
const TEXT: Record<ControlSize, string> = { sm: 'text-2xs', md: 'text-xs', lg: 'text-sm' }

/** The range a slider covers, after `values` (if any) has taken over min, max and step. */
export function sliderRange(p: Pick<SliderBase, 'min' | 'max' | 'step' | 'values'>) {
  if (p.values) return { min: 0, max: Math.max(0, p.values.length - 1), step: 1 }
  return { min: p.min ?? 0, max: p.max ?? 100, step: p.step ?? 1 }
}

/** The text a slider shows and reads out for `value`. */
export function sliderValueText(value: number, p: Pick<SliderBase, 'values' | 'format'>): string {
  if (p.values) return p.values[Math.round(value)] ?? String(value)
  if (p.format) return p.format(value)
  return value.toLocaleString()
}

/** The next value when playing one step on: `null` at the end unless looping. */
export function nextPlayValue(value: number, min: number, max: number, step: number, loop = false): number | null {
  // Count in whole steps, then round to the step's decimals, so 0.1 steps don't drift (0.30000000000000004).
  const decimals = (String(step).split('.')[1] ?? '').length
  const next = Number((min + (Math.round((value - min) / step) + 1) * step).toFixed(decimals))
  if (next <= max) return next
  return loop ? min : null
}

function markList(marks: SliderBase['marks'], min: number, max: number, step: number, text: (v: number) => string): { value: number; label?: ReactNode }[] {
  if (!marks) return []
  if (marks === true) {
    const count = Math.floor((max - min) / step + 1e-9) + 1
    // Past ~60 ticks they merge into a solid bar; keep the end labels only.
    const every = count > 60 ? [] : Array.from({ length: count }, (_, i) => min + i * step)
    const ends = new Set([min, max])
    const out = every.map((value) => ({ value, label: ends.has(value) ? text(value) : undefined }))
    if (!every.length) return [{ value: min, label: text(min) }, { value: max, label: text(max) }]
    return out
  }
  return marks.map((m) => (typeof m === 'number' ? { value: m } : m))
}

function pct(value: number, min: number, max: number) {
  return max === min ? 0 : ((value - min) / (max - min)) * 100
}

/**
 * Track, indicator, thumbs and marks, shared by Slider and RangeSlider.
 * Nothing animates: the thumb jumps to each value (a transition would lag
 * behind a drag), so there is no motion to reduce.
 */
function Body({ size, marks, min, max, thumbs, label, thumbLabels, text }: {
  size: ControlSize
  marks: { value: number; label?: ReactNode }[]
  min: number
  max: number
  thumbs: number
  label: string
  thumbLabels?: readonly [string, string]
  text: (v: number) => string
}) {
  const labelled = marks.some((m) => m.label != null)
  return (
    <BaseSlider.Control className={clsx('relative flex w-full touch-none items-center select-none', CONTROL[size])}>
      <BaseSlider.Track className={clsx('relative w-full rounded-full bg-line-field', TRACK[size])}>
        <BaseSlider.Indicator className="rounded-full bg-primary data-disabled:bg-fg-subtle" />
        {Array.from({ length: thumbs }, (_, i) => (
          <BaseSlider.Thumb
            key={i}
            index={thumbs > 1 ? i : undefined}
            getAriaLabel={thumbs > 1 && thumbLabels ? (n) => `${label}, ${thumbLabels[n]}` : undefined}
            getAriaValueText={(_f, v) => text(v)}
            className={clsx(
              'rounded-full border-2 border-primary bg-surface-1 shadow-elevation-1',
              "before:absolute before:-inset-[7px] before:content-[''] pointer-coarse:before:-inset-[13px]",
              'has-[:focus-visible]:border-field-focus-edge! has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-field-focus',
              'data-dragging:scale-110 data-disabled:border-fg-subtle',
              THUMB[size],
            )}
          />
        ))}
      </BaseSlider.Track>
      {marks.length > 0 && (
        <div aria-hidden className={clsx('pointer-events-none absolute inset-x-0 top-1/2', labelled ? 'mt-1.5' : 'mt-1')}>
          {marks.map((m, i) => {
            const at = pct(m.value, min, max)
            // The end labels sit inside the control instead of overhanging it.
            const align = at <= 0 ? 'translate-x-0 items-start' : at >= 100 ? '-translate-x-full items-end' : '-translate-x-1/2 items-center'
            return (
              <span key={i} className={clsx('absolute top-0 flex flex-col', align)} style={{ left: `${at}%` }}>
                <span className="h-1.5 w-px bg-line-strong" />
                {m.label != null && <span className="mt-0.5 whitespace-nowrap text-2xs text-fg-muted">{m.label}</span>}
              </span>
            )
          })}
        </div>
      )}
    </BaseSlider.Control>
  )
}

function Header({ label, hideLabel, value, size }: { label: string; hideLabel?: boolean; value?: string; size: ControlSize }) {
  if (hideLabel && value == null) return <BaseSlider.Label className="sr-only">{label}</BaseSlider.Label>
  return (
    <div className={clsx('flex items-baseline justify-between gap-3', TEXT[size])}>
      <BaseSlider.Label className={clsx('text-fg', hideLabel && 'sr-only')}>{label}</BaseSlider.Label>
      {/* Already read out by each thumb's aria-valuetext; hidden here so it isn't announced twice. */}
      {value != null && <span aria-hidden data-numeric className="ml-auto font-semibold text-fg">{value}</span>}
    </div>
  )
}

/**
 * Picks one value from a range by dragging or with the keyboard: a threshold,
 * a sample rate, a step in time. With `values` it steps through named
 * positions (dates, versions) and reads each one out; with `play` it gets a
 * Play / Pause button for stepping through time.
 */
export function Slider({
  label, hideLabel, values, format, showValue = true, marks, disabled, name, size = 'md', className,
  value, defaultValue, onValueChange, onValueCommitted, largeStep, play, playInterval = 1000, loop, ...rangeProps
}: SliderProps) {
  const { min, max, step } = sliderRange({ ...rangeProps, values })
  const [inner, setInner] = useState(() => defaultValue ?? min)
  const current = value ?? inner
  const [playing, setPlaying] = useState(false)
  const text = (v: number) => sliderValueText(v, { values, format })

  const set = (v: number) => {
    if (value === undefined) setInner(v)
    onValueChange?.(v)
  }
  // The interval reads the latest value and callback without restarting.
  const latest = useRef({ current, set })
  latest.current = { current, set }

  useEffect(() => {
    if (!playing || disabled) return
    const t = window.setInterval(() => {
      const next = nextPlayValue(latest.current.current, min, max, step, loop)
      if (next == null) setPlaying(false)
      else {
        // Ahead of the re-render, so a second tick before it lands still moves on.
        latest.current.current = next
        latest.current.set(next)
      }
    }, playInterval)
    return () => window.clearInterval(t)
  }, [playing, disabled, min, max, step, loop, playInterval])

  const togglePlay = () => {
    if (!playing && current >= max && !loop) set(min)
    setPlaying(!playing)
  }

  const body = (
    <BaseSlider.Root
      value={current}
      onValueChange={(v) => { setPlaying(false); set(v as number) }}
      onValueCommitted={(v) => onValueCommitted?.(v as number)}
      min={min} max={max} step={step}
      largeStep={largeStep ?? (values ? Math.max(1, Math.round(values.length / 10)) : step * 10)}
      disabled={disabled} name={name}
      className="flex min-w-0 flex-1 flex-col gap-0.5"
    >
      <Header label={label} hideLabel={hideLabel} value={showValue ? text(current) : undefined} size={size} />
      <Body size={size} marks={markList(marks, min, max, step, text)} min={min} max={max} thumbs={1} label={label} text={text} />
    </BaseSlider.Root>
  )

  if (!play) return <div className={clsx('flex w-full', hasMarkLabels(marks) && 'pb-4', className)}>{body}</div>
  return (
    <div className={clsx('flex w-full items-end gap-2', hasMarkLabels(marks) && 'pb-4', className)}>
      <IconButton
        label={playing ? `Pause ${label}` : `Play ${label}`}
        icon={playing ? Pause : Play}
        variant="secondary"
        size={size}
        tooltip={false}
        disabled={disabled}
        active={playing}
        onClick={togglePlay}
        className="shrink-0"
      />
      {body}
    </div>
  )
}

/** Mark labels hang below the control; leave room for them. */
function hasMarkLabels(marks: SliderBase['marks']) {
  if (!marks) return false
  if (marks === true) return true
  return marks.some((m) => typeof m !== 'number' && m.label != null)
}

/**
 * Picks a span (from, to) from a range with two thumbs: a date window, a
 * value band. Same options as Slider, without play.
 */
export function RangeSlider({
  label, hideLabel, values, format, showValue = true, marks, disabled, name, size = 'md', className,
  value, defaultValue, onValueChange, onValueCommitted, largeStep, thumbLabels = ['from', 'to'], minStepsBetweenValues, ...rangeProps
}: RangeSliderProps) {
  const { min, max, step } = sliderRange({ ...rangeProps, values })
  const [inner, setInner] = useState<readonly [number, number]>(() => defaultValue ?? [min, max])
  const current = value ?? inner
  const text = (v: number) => sliderValueText(v, { values, format })

  return (
    <div className={clsx('flex w-full', hasMarkLabels(marks) && 'pb-4', className)}>
      <BaseSlider.Root
        value={current as readonly number[]}
        onValueChange={(v) => {
          const pair = [v[0], v[1]] as [number, number]
          if (value === undefined) setInner(pair)
          onValueChange?.(pair)
        }}
        onValueCommitted={(v) => onValueCommitted?.([v[0], v[1]])}
        min={min} max={max} step={step}
        largeStep={largeStep ?? (values ? Math.max(1, Math.round(values.length / 10)) : step * 10)}
        minStepsBetweenValues={minStepsBetweenValues}
        thumbCollisionBehavior="none"
        disabled={disabled} name={name}
        className="flex min-w-0 flex-1 flex-col gap-0.5"
      >
        <Header label={label} hideLabel={hideLabel} value={showValue ? `${text(current[0])} – ${text(current[1])}` : undefined} size={size} />
        <Body size={size} marks={markList(marks, min, max, step, text)} min={min} max={max} thumbs={2} label={label} thumbLabels={thumbLabels} text={text} />
      </BaseSlider.Root>
    </div>
  )
}
