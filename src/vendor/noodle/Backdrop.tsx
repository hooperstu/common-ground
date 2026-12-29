import { useEffect, useId, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react'
import clsx from 'clsx'

/** The brand backgrounds, all drawn from the mark: its 24-unit grid, its strand, its blue. */
export type BackdropPattern = 'grid' | 'dots' | 'meander' | 'strands' | 'glow'

/** Where the pattern is strongest; it fades out away from there. */
export type BackdropFade = 'top-right' | 'top' | 'center' | 'none'

export type BackdropProps = {
  /** Which background. Default 'meander'. */
  pattern?: BackdropPattern
  /** Where it is strongest before fading out. Default 'top-right'. */
  fade?: BackdropFade
  /** Size of one 24-unit repeat in px. Defaults suit each pattern: grid 32, dots 16, meander 48, strands 56, glow 20. */
  scale?: number
  /** 0–1. Default 1. The patterns are already faint; lower it under dense content. */
  intensity?: number
  /**
   * For hero images: the pattern shows only as fog around the pointer,
   * stronger the closer it is, trailing behind as the pointer moves and
   * drifting back together when it stops, at the `slow` motion pace. Hidden
   * under reduced motion and on touch-only screens, where nothing points.
   */
  follow?: boolean
  className?: string
}

/**
 * The fog: a trail of soft blobs, each chasing the one before it, so a still
 * pointer has one glow and a moving one smears fog that drifts back together.
 * Radius (px) and strength of each blob, leader first.
 */
const FOG = [
  { r: 200, a: 100 },
  { r: 230, a: 70 },
  { r: 250, a: 50 },
  { r: 260, a: 38 },
  { r: 260, a: 28 },
  { r: 250, a: 20 },
]
/** How far outside the area the fog still shows, px. */
const REACH = 160
/** The leader catches up at the `slow` duration (250ms); each blob after it chases the one ahead at the same pace. */
const PACE_MS = 250

/** The fog mask: one radial gradient per blob, positioned by CSS variables the pointer writes. */
const FOG_MASK = FOG.map((f, i) => `radial-gradient(circle ${f.r}px at var(--b${i}x, -999px) var(--b${i}y, -999px), color-mix(in srgb, black ${f.a}%, transparent) 0%, transparent 100%)`).join(', ')

/** Pointer proximity for a follow backdrop: writes each blob's --bNx/--bNy and --bon on the layer, eased per frame. */
function useFollow(layer: RefObject<SVGSVGElement | null>, on: boolean) {
  useEffect(() => {
    const el = layer.current
    if (!on || !el) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const hover = window.matchMedia?.('(hover: hover)').matches ?? true
    if (still || !hover) return
    const host = el.parentElement
    if (!host) return
    const target = { x: 0, y: 0, on: 0 }
    const blobs = FOG.map(() => ({ x: 0, y: 0 }))
    let strength = 0
    let first = true
    let frame = 0
    let last = 0
    const paint = () => {
      blobs.forEach((b, i) => {
        el.style.setProperty(`--b${i}x`, `${b.x}px`)
        el.style.setProperty(`--b${i}y`, `${b.y}px`)
      })
      el.style.setProperty('--bon', strength.toFixed(3))
    }
    const tick = (t: number) => {
      const dt = last ? Math.min(64, t - last) : 16
      last = t
      const k = 1 - Math.exp(-dt / (PACE_MS / 3))
      let lead = target
      let moving = false
      for (const b of blobs) {
        b.x += (lead.x - b.x) * k
        b.y += (lead.y - b.y) * k
        if (Math.abs(lead.x - b.x) > 0.5 || Math.abs(lead.y - b.y) > 0.5) moving = true
        lead = { ...b, on: 0 }
      }
      strength += (target.on - strength) * k
      paint()
      frame = moving || Math.abs(target.on - strength) > 0.005 ? requestAnimationFrame(tick) : 0
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const r = host.getBoundingClientRect()
      const x = e.clientX - r.left
      const y = e.clientY - r.top
      // Proximity: full inside the area, fading to nothing REACH px outside it.
      const dx = Math.max(0, -x, x - r.width)
      const dy = Math.max(0, -y, y - r.height)
      target.x = x
      target.y = y
      target.on = Math.max(0, 1 - Math.hypot(dx, dy) / REACH)
      if (first) { for (const b of blobs) { b.x = x; b.y = y } first = false }
      if (!frame) { last = 0; frame = requestAnimationFrame(tick) }
    }
    const leave = () => {
      target.on = 0
      if (!frame) { last = 0; frame = requestAnimationFrame(tick) }
    }
    window.addEventListener('pointermove', move, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      window.removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', leave)
      cancelAnimationFrame(frame)
    }
  }, [layer, on])
}

const MASKS: Record<BackdropFade, string | undefined> = {
  'top-right': 'radial-gradient(ellipse 80% 100% at 100% 0%, black 10%, transparent 80%)',
  top: 'linear-gradient(to bottom, black 0%, transparent 85%)',
  center: 'radial-gradient(ellipse 60% 60% at 50% 50%, black 0%, transparent 80%)',
  none: undefined,
}

/** The mark's strand: up, over a turn, down, under a turn, up. */
const STRAND = 'M7.5 17V10a2.25 2.25 0 0 1 4.5 0v4a2.25 2.25 0 0 0 4.5 0V7'

/** One row of the meander: from x0, legs between y = bottom and y = top, turns of radius 2.25, five waves. */
function wave(x0: number, bottom: number, top: number) {
  let d = `M${x0} ${bottom}`
  for (let i = 0; i < 5; i++) d += `V${top}a2.25 2.25 0 0 1 4.5 0V${bottom}a2.25 2.25 0 0 0 4.5 0`
  return d
}

/**
 * A decorative background for hero areas, empty states and sign-in screens.
 * Fills its nearest positioned ancestor (give the parent `relative` and
 * `overflow-hidden`), sits behind content, takes no pointer events and is hidden
 * from assistive technology. Colours are tokens, so it follows the theme. Every
 * pattern is drawn at well under 3:1 against the surface, so text over it keeps
 * its own contrast.
 */
const SCALE: Record<BackdropPattern, number> = { grid: 32, dots: 16, meander: 48, strands: 56, glow: 20 }

export function Backdrop({ pattern = 'meander', fade = 'top-right', scale: scaleProp, intensity = 1, follow = false, className }: BackdropProps) {
  const scale = scaleProp ?? SCALE[pattern]
  const id = useId().replace(/:/g, '')
  const mask = MASKS[fade]
  // Following, the pattern shows only in the fog around the pointer: no resting fade.
  const style: CSSProperties = follow
    ? ({ opacity: `calc(var(--bon, 0) * ${intensity})`, maskImage: FOG_MASK, WebkitMaskImage: FOG_MASK } as CSSProperties)
    : { opacity: intensity, maskImage: mask, WebkitMaskImage: mask }
  const layer = useRef<SVGSVGElement>(null)
  useFollow(layer, follow)
  const stroke = 'var(--primary-text)'

  let body
  if (pattern === 'glow') {
    body = (
      <>
        <defs>
          <radialGradient id={`${id}g`} cx="85%" cy="0%" r="75%">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
          </radialGradient>
          <pattern id={`${id}p`} width={scale} height={scale} patternUnits="userSpaceOnUse">
            <circle cx={scale / 2} cy={scale / 2} r="1" fill={stroke} fillOpacity="0.3" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id}g)`} />
        <rect width="100%" height="100%" fill={`url(#${id}p)`} />
      </>
    )
  } else {
    // One repeat of each pattern, in a 24-unit cell scaled to `scale` px.
    const k = scale / 24
    const tile = {
      grid: (
        <g stroke={stroke} fill="none">
          <path d="M12 0V24M0 12H24" strokeOpacity="0.3" strokeWidth={1 / k} />
        </g>
      ),
      dots: <circle cx="12" cy="12" r={1.1 / k} fill={stroke} fillOpacity="0.55" />,
      // The strand continued: an endless noodle, up and down with the mark's turns. Drawn past both
      // edges of the tile so neighbouring tiles join without a seam.
      meander: (
        <g stroke={stroke} strokeOpacity="0.4" strokeWidth={1.2 / k} fill="none" strokeLinecap="round">
          <path d={wave(-9, 9.5, 4)} />
          <path d={wave(-4.5, 21, 16)} />
        </g>
      ),
      // The mark's strand, small and repeated like a wallpaper, in a half-drop.
      strands: (
        <g stroke={stroke} strokeOpacity="0.45" strokeWidth={1.2 / k} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={STRAND} transform="translate(0 0) scale(0.5)" />
          <path d={STRAND} transform="translate(12 12) scale(0.5)" />
        </g>
      ),
    }[pattern]
    // Meander repeats every 27 units across (three waves) so the path joins itself.
    const w = pattern === 'meander' ? 27 : 24
    body = (
      <>
        <defs>
          <pattern id={`${id}p`} width={w * k} height={24 * k} patternUnits="userSpaceOnUse">
            <g transform={`scale(${k})`}>{tile}</g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${id}p)`} />
      </>
    )
  }

  return (
    <svg ref={layer} aria-hidden className={clsx('pointer-events-none absolute inset-0 size-full', className)} style={style} data-backdrop={pattern} data-follow={follow || undefined}>
      {body}
    </svg>
  )
}

export type BackdropClearProps = {
  /** The surface the backdrop sits on, so the clearing matches it. Default 0. */
  surface?: 0 | 1 | 2
  /** Layout only. */
  className?: string
  /** One element per piece of text. Each is cleared on its own. */
  children: ReactNode
}

/**
 * Text over a Backdrop. Each direct child (the headline, the paragraph, the
 * row of links) gets its own patch of the surface colour, cut to its size and
 * faded at the edges, so the pattern shows in full between them and only
 * faintly behind the words. The patches are backgrounds and shadows (base.css), which
 * paint under every sibling's text.
 */
export function BackdropClear({ surface = 0, className, children }: BackdropClearProps) {
  return <div data-backdrop-clear={surface} className={clsx('relative', className)}>{children}</div>
}
