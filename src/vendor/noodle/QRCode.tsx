import { useMemo, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import qrcode from 'qrcode-generator'
import clsx from 'clsx'
import { Button } from './Button'

type Level = 'L' | 'M' | 'Q' | 'H'

/** Text → a "binary string" of its UTF-8 bytes, which is what the encoder's byte mode reads (one char per byte). */
function utf8Binary(s: string) {
  let out = ''
  for (const b of new TextEncoder().encode(s)) out += String.fromCharCode(b)
  return out
}

/** The QR matrix for a value, or null if it is too long to encode at this level. Runs entirely offline. */
export function encodeQR(value: string, level: Level = 'M'): boolean[][] | null {
  try {
    const qr = qrcode(0, level) // 0: smallest version that fits
    qr.addData(utf8Binary(value), 'Byte')
    qr.make()
    const n = qr.getModuleCount()
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)))
  } catch {
    return null
  }
}

/** One SVG path for all dark modules: a run of dark cells in a row becomes one rectangle. */
function toPath(m: boolean[][], q: number) {
  let d = ''
  m.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue
      let w = 1
      while (row[x + w]) w++
      d += `M${x + q} ${y + q}h${w}v1h-${w}z`
      x += w - 1
    }
  })
  return d
}

/**
 * A QR code for a URL, an `otpauth://` enrolment URI or any text, encoded in
 * the browser with no network. Drawn as SVG in the light theme's fg on surface-1 (dark on light in either
 * theme), with the 4-module quiet zone scanners need.
 *
 * Not everyone can scan: the value is shown as text with a copy button
 * underneath (turn off with `showValue={false}` only when the same text is
 * on the page already).
 */
export function QRCode({ value, label, size = 160, level = 'M', showValue = true, valueLabel = 'Can\'t scan? Copy this instead', className }: {
  value: string
  /** Accessible name: what scanning it does. "QR code to add Analysis Stack to your authenticator app". */
  label: string
  /** Width and height in px, quiet zone included. */
  size?: number
  /** Error correction: L 7%, M 15% (default), Q 25%, H 30%. Higher survives damage but needs more modules. */
  level?: Level
  /** Show the value as text with a copy button. */
  showValue?: boolean
  /** Heading over the text value. */
  valueLabel?: string
  className?: string
}) {
  const matrix = useMemo(() => encodeQR(value, level), [value, level])
  const [copied, setCopied] = useState(false)
  const quiet = 4

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <figure className={clsx('m-0 flex max-w-full flex-col items-start gap-2', className)} style={{ width: Math.max(size, 224) }}>
      {matrix ? (
        <svg
          role="img"
          aria-label={label}
          data-theme="light"
          width={size}
          height={size}
          viewBox={`0 0 ${matrix.length + quiet * 2} ${matrix.length + quiet * 2}`}
          shapeRendering="crispEdges"
          className="block max-w-full rounded-sm border border-line print:[print-color-adjust:exact] print:[-webkit-print-color-adjust:exact]"
        >
          {/* data-theme="light" pins the light theme's fg and surface here: dark on light in either theme, as some scanners can't read inverted codes. */}
          <rect width="100%" height="100%" fill="var(--surface-1)" />
          <path d={toPath(matrix, quiet)} fill="var(--fg)" />
        </svg>
      ) : (
        <div role="img" aria-label={`${label} (too long to encode)`} className="flex aspect-square w-full items-center justify-center rounded-sm border border-line bg-surface-2 p-3 text-center text-2xs text-fg-muted">
          Too long for a QR code. Use the text below.
        </div>
      )}
      {showValue && (
        <figcaption className="flex w-full min-w-0 flex-col gap-1">
          <span className="text-2xs text-fg-muted">{valueLabel}</span>
          <div className="flex min-w-0 items-start gap-1">
            <code className="min-w-0 flex-1 rounded-sm border border-line bg-surface-2 px-1.5 py-1 font-mono text-2xs break-all text-fg select-all">{value}</code>
            <Button variant="secondary" size="sm" icon={copied ? Check : Copy} onClick={copy} aria-label={copied ? 'Copied' : 'Copy value'}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <span aria-live="polite" className="sr-only">{copied ? 'Copied to clipboard' : ''}</span>
        </figcaption>
      )}
    </figure>
  )
}
