import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import clsx from 'clsx'
import { IconButton } from './Button'
import { Link } from './Link'
import { Tooltip } from './Tooltip'

export type IdentifierProps = {
  /** The whole machine value: an id, a SHA-256, a commit, a path, a URL. */
  value: string
  /** Show only the first this-many characters and an ellipsis. The full value is in a tooltip, read by screen readers, copied and printed. */
  short?: number
  /** A Copy button after it. Default true. */
  copy?: boolean
  /** Make it a link (routed like Link, through a NavigateProvider). */
  href?: string
  /** What the value is ("SHA-256", "Run id"): its accessible name and the copy button's label. */
  label?: string
  /** Called after a copy, with whether it worked. */
  onCopy?: (ok: boolean) => void
  /** Layout only. */
  className?: string
}

/**
 * A long machine value in a property list, table cell or callout: an id, a
 * hash, a path. Monospace and small; it wraps anywhere, so it never pushes a
 * cell wider; it copies in one click; `short` shows only the start.
 *
 *   <Identifier label="SHA-256" value={sha} />
 *   <Identifier label="Run" value={runId} short={8} href={`/runs/${runId}`} />
 */
export function Identifier({ value, short, copy = true, href, label, onCopy, className }: IdentifierProps) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const cut = short !== undefined && short > 0 && value.length > short + 1
  const shown = cut ? `${value.slice(0, short)}…` : value
  const name = label ? `${label}: ${value}` : value

  const doCopy = async () => {
    clearTimeout(timer.current)
    let ok = true
    try {
      if (!navigator.clipboard) throw new Error('no clipboard')
      await navigator.clipboard.writeText(value)
    } catch {
      ok = false
    }
    setCopied(ok ? 'yes' : 'failed')
    onCopy?.(ok)
    timer.current = setTimeout(() => setCopied(null), 1500)
  }

  // The text: the short form on screen (hidden from screen readers), the full
  // value for screen readers and on paper.
  const text = cut ? (
    <>
      <span aria-hidden className="print:hidden">{shown}</span>
      <span className="sr-only print:not-sr-only">{name}</span>
    </>
  ) : label ? (
    <>
      <span className="sr-only">{label}: </span>
      {value}
    </>
  ) : value
  const body = href
    ? <Link href={href} className="font-mono">{text}</Link>
    : <span>{text}</span>

  return (
    <span data-identifier className={clsx('inline-flex max-w-full min-w-0 items-start gap-0.5 align-baseline font-mono text-2xs break-all whitespace-normal text-fg', className)}>
      {cut ? <Tooltip content={<span className="font-mono break-all">{value}</span>}>{body}</Tooltip> : body}
      {copy && (
        <span className="-my-1 shrink-0 print:hidden">
          <IconButton
            size="sm"
            icon={copied === 'yes' ? Check : Copy}
            label={copied === 'yes' ? 'Copied' : copied === 'failed' ? "Couldn't copy" : `Copy ${label ?? 'value'}`}
            onClick={doCopy}
          />
          <span role="status" className="sr-only">
            {copied === 'yes' ? 'Copied to clipboard' : copied === 'failed' ? "Couldn't copy. Select the text and copy it instead." : ''}
          </span>
        </span>
      )}
    </span>
  )
}
