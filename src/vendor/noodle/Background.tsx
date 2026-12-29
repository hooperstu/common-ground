/**
 * Backgrounds people choose: a page's cover, a board's backdrop. One spec
 * (`BackgroundSpec`), one renderer (`Background`) and one picker
 * (`BackgroundPicker`) for every place that offers it.
 *
 * The rule that keeps contrast whatever is chosen: text never sits on a
 * background. Covers are a band above the title; on a board the columns and
 * cards are surfaces. So a dark photo, a light photo or a tone in either theme
 * leaves every word on its own surface colour.
 *
 * Air-gapped: there is no image library to fetch from. Tones and patterns come
 * from tokens (they follow theme and brand); images are the user's own,
 * scaled down in the browser and kept as a data URL.
 */
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { ImagePlus, Paintbrush, X } from 'lucide-react'
import clsx from 'clsx'
import { Backdrop, type BackdropFade, type BackdropPattern } from './Backdrop'
import { Button } from './Button'
import { Popover } from './Overlays'

/** Colour tones, drawn from the chart palette and mixed into the surface: they follow light and dark. */
export const BACKGROUND_TONES = {
  harbour: { label: 'Harbour', from: 'var(--chart-1)', to: 'var(--chart-2)' },
  moss: { label: 'Moss', from: 'var(--chart-3)', to: 'var(--chart-1)' },
  dusk: { label: 'Dusk', from: 'var(--chart-4)', to: 'var(--chart-1)' },
  ember: { label: 'Ember', from: 'var(--chart-5)', to: 'var(--chart-4)' },
  sand: { label: 'Sand', from: 'var(--chart-6)', to: 'var(--chart-5)' },
  rose: { label: 'Rose', from: 'var(--chart-7)', to: 'var(--chart-4)' },
  slate: { label: 'Slate', from: 'var(--fg-subtle)', to: 'var(--fg-muted)' },
} as const
export type BackgroundTone = keyof typeof BACKGROUND_TONES

const PATTERNS: { pattern: BackdropPattern; label: string }[] = [
  { pattern: 'meander', label: 'Meander' },
  { pattern: 'strands', label: 'Strands' },
  { pattern: 'grid', label: 'Grid' },
  { pattern: 'dots', label: 'Dots' },
  { pattern: 'glow', label: 'Glow' },
]

/** What a background is. `null` is none. */
export type BackgroundSpec =
  | { kind: 'tone'; tone: BackgroundTone }
  | { kind: 'pattern'; pattern: BackdropPattern }
  /** The user's own image, as a data URL (see `imageToBackground`). `focus` is the CSS object-position: "50% 30%". */
  | { kind: 'image'; src: string; focus?: string }

/** Plain name of a background, for labels and messages. */
export const backgroundName = (b: BackgroundSpec | null) =>
  !b ? 'None' : b.kind === 'tone' ? BACKGROUND_TONES[b.tone].label : b.kind === 'pattern' ? PATTERNS.find((p) => p.pattern === b.pattern)?.label ?? b.pattern : 'Your image'

/**
 * A tone is a tint of the canvas (surface-0), not a mid-tone wash: a little
 * colour mixed into the page's own background, so it is pale in light, deep
 * in dark, and follows the brand's surfaces. The panels on it stay the lighter
 * layer, as they do on the plain canvas.
 */
const toneStyle = (tone: BackgroundTone) => {
  const t = BACKGROUND_TONES[tone]
  return {
    backgroundImage: `linear-gradient(135deg, color-mix(in oklab, ${t.from} 24%, var(--surface-0)) 0%, color-mix(in oklab, ${t.to} 14%, var(--surface-0)) 100%)`,
  }
}

/**
 * Draws a background, filling its nearest positioned ancestor (give it
 * `relative isolate overflow-hidden`). It sits on the behind layer, under
 * everything else in that parent, so the content needs no wrapper. Decorative: hidden
 * from assistive technology, no pointer events. Text goes on a surface above
 * it, never on it.
 *
 * `fade` applies to patterns: 'none' (the default) fills the area, as a cover
 * band wants; 'top-right' is the hero fade, strongest in one corner and gone
 * by the far side, for large areas such as a board.
 */
export function Background({ value, fade = 'none', className }: { value: BackgroundSpec | null; fade?: BackdropFade; className?: string }) {
  if (!value) return null
  const cls = clsx('pointer-events-none absolute inset-0 z-(--layer-behind)', className)
  if (value.kind === 'pattern') {
    return (
      <div aria-hidden className={clsx(cls, 'bg-surface-0')}>
        <Backdrop pattern={value.pattern} fade={fade} />
      </div>
    )
  }
  if (value.kind === 'tone') return <div aria-hidden data-tone={value.tone} className={cls} style={toneStyle(value.tone)} />
  return <img aria-hidden alt="" src={value.src} className={clsx(cls, 'size-full object-cover')} style={{ objectPosition: value.focus ?? '50% 50%' }} />
}

/** Largest side of an uploaded image, in px, after scaling down. */
export const BACKGROUND_IMAGE_MAX = 1600
/** Uploads larger than this (bytes) are refused before reading. */
export const BACKGROUND_UPLOAD_LIMIT = 15 * 1024 * 1024

/**
 * An image file as a background: scaled so its longest side is at most
 * BACKGROUND_IMAGE_MAX and re-encoded as JPEG, so it stays small enough to
 * save with the record. Rejects files that are not images or too large.
 */
export async function imageToBackground(file: File): Promise<BackgroundSpec> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file (JPEG, PNG, WebP or GIF).')
  if (file.size > BACKGROUND_UPLOAD_LIMIT) throw new Error('That image is over 15 MB. Choose a smaller one.')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('That image could not be read.'))
      i.src = url
    })
    const k = Math.min(1, BACKGROUND_IMAGE_MAX / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) })
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return { kind: 'image', src: canvas.toDataURL('image/jpeg', 0.82) }
  } finally {
    URL.revokeObjectURL(url)
  }
}

const same = (a: BackgroundSpec | null, b: BackgroundSpec | null) => JSON.stringify(a) === JSON.stringify(b)

/**
 * The choice itself: none, a tone, a pattern, or your own image, as a grid of
 * swatches (a radio group) with Upload and Remove. Changes apply at once; the
 * place that saves them offers Undo. BackgroundPicker puts it in a popover;
 * put it in a Dialog to offer it from a menu ("Background…").
 */
export function BackgroundChoices({ value, onChange, label = 'Background', allowImage = true }: {
  value: BackgroundSpec | null
  onChange: (next: BackgroundSpec | null) => void
  /** Names the radio group: "Cover", "Board background". */
  label?: string
  /** Offer "Upload image". Default true. */
  allowImage?: boolean
}) {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const id = useId()
  const choose = (b: BackgroundSpec | null) => {
    setError(undefined)
    onChange(b)
  }
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setBusy(true)
    try {
      choose(await imageToBackground(f))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That image could not be used.')
    } finally {
      setBusy(false)
    }
  }
  const swatch = (b: BackgroundSpec | null, name: string) => {
    const on = same(b, value)
    return (
      <button
        key={name}
        type="button"
        role="radio"
        aria-checked={on}
        aria-label={name}
        title={name}
        onClick={() => choose(b)}
        className={clsx('relative isolate h-12 overflow-hidden rounded-sm border text-left', on ? 'border-primary ring-2 ring-primary' : 'border-line hover:border-line-strong')}
      >
        {b ? <Background value={b} /> : <span className="flex h-full items-center justify-center bg-surface-0 text-2xs text-fg-muted">None</span>}
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span id={`${id}-h`} className="text-xs font-semibold text-fg">{label}</span>
        <span className="text-2xs text-fg-muted">{backgroundName(value)}</span>
      </div>
      <div role="radiogroup" aria-labelledby={`${id}-h`} className="flex flex-col gap-2">
        <span className="text-2xs font-medium text-fg-muted">Tones</span>
        <div className="grid grid-cols-4 gap-1.5">
          {swatch(null, 'None')}
          {(Object.keys(BACKGROUND_TONES) as BackgroundTone[]).map((t) => swatch({ kind: 'tone', tone: t }, BACKGROUND_TONES[t].label))}
        </div>
        <span className="text-2xs font-medium text-fg-muted">Patterns</span>
        <div className="grid grid-cols-4 gap-1.5">{PATTERNS.map((p) => swatch({ kind: 'pattern', pattern: p.pattern }, p.label))}</div>
        {value?.kind === 'image' && (
          <>
            <span className="text-2xs font-medium text-fg-muted">Your image</span>
            <div className="grid grid-cols-4 gap-1.5">{swatch(value, 'Your image')}</div>
          </>
        )}
      </div>
      {allowImage && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={upload} />
          <div className="flex gap-1.5">
            <Button size="sm" variant="secondary" icon={ImagePlus} loading={busy} onClick={() => file.current?.click()}>Upload image</Button>
            {value && <Button size="sm" variant="minimal" icon={X} onClick={() => choose(null)}>Remove</Button>}
          </div>
          <p className="text-2xs text-fg-muted">Scaled to {BACKGROUND_IMAGE_MAX}px and kept with the page. Text stays on its own panel, so any image is fine.</p>
          {error && <p role="alert" className="text-2xs text-danger-text">{error}</p>}
        </div>
      )}
    </div>
  )
}

/**
 * Choose a background from a button: BackgroundChoices in a popover. Where
 * the page has a ⋯ menu, prefer a "Background…" item opening BackgroundChoices
 * in a Dialog (Collection and RecordPage do), so the toolbar keeps to its work.
 */
export function BackgroundPicker({ value, onChange, label = 'Background', allowImage = true, size = 'sm' }: {
  value: BackgroundSpec | null
  onChange: (next: BackgroundSpec | null) => void
  /** The button and the choices: "Cover", "Board background". */
  label?: string
  /** Offer "Upload image". Default true. */
  allowImage?: boolean
  size?: 'sm' | 'md'
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={label}
      align="end"
      trigger={<Button size={size} variant="secondary" icon={Paintbrush} aria-expanded={open}>{label}</Button>}
      className="w-[19rem] max-w-[calc(100vw-1rem)]"
    >
      <div className="p-1">
        <BackgroundChoices value={value} onChange={onChange} label={label} allowImage={allowImage} />
      </div>
    </Popover>
  )
}

/** localStorage key for the person's own app background (usePersonalBackground). */
export const PERSONAL_BACKGROUND_KEY = 'noodle-background'
const PERSONAL_EVENT = 'noodle-background-change'

function readPersonal(): BackgroundSpec | null {
  try {
    const raw = localStorage.getItem(PERSONAL_BACKGROUND_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as BackgroundSpec
    if (v?.kind === 'tone' && v.tone in BACKGROUND_TONES) return v
    if (v?.kind === 'pattern' && PATTERNS.some((p) => p.pattern === v.pattern)) return v
    if (v?.kind === 'image' && typeof v.src === 'string' && v.src.startsWith('data:image/')) return v
    return null
  } catch {
    return null
  }
}

/**
 * The person's own background for the whole app: pass it to AppShell's
 * `background` and offer BackgroundChoices from the user menu. Kept in this
 * browser (PERSONAL_BACKGROUND_KEY), shared by every shell on the page, and
 * read back defensively: only tones, patterns and data-URL images are kept,
 * never a linked image (air-gapped, and nothing is fetched).
 */
export function usePersonalBackground(): [BackgroundSpec | null, (next: BackgroundSpec | null) => void] {
  const [value, setValue] = useState<BackgroundSpec | null>(readPersonal)
  useEffect(() => {
    const sync = () => setValue(readPersonal())
    window.addEventListener(PERSONAL_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(PERSONAL_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const set = (next: BackgroundSpec | null) => {
    try {
      if (next) localStorage.setItem(PERSONAL_BACKGROUND_KEY, JSON.stringify(next))
      else localStorage.removeItem(PERSONAL_BACKGROUND_KEY)
    } catch {
      /* storage full or private mode: kept for this visit only */
    }
    setValue(next)
    window.dispatchEvent(new Event(PERSONAL_EVENT))
  }
  return [value, set]
}
