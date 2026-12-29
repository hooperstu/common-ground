import { Truncated } from './Tooltip'
import { useState, type ReactNode } from 'react'
import { Download, ExternalLink, FileImage, FileText, FileQuestion } from 'lucide-react'
import clsx from 'clsx'
import { PanelHeader } from './Panel'
import { NonIdealState } from './Callout'
import { Link } from './Link'
import { DownloadLink, useDownloadsOff } from './download'

export type FilePreviewKind = 'pdf' | 'image' | 'other'

/** Kind from a MIME type, or else the URL's extension. */
export function fileKind(src: string, type?: string): FilePreviewKind {
  if (type) {
    if (type === 'application/pdf') return 'pdf'
    if (type.startsWith('image/')) return 'image'
    return 'other'
  }
  const ext = src.split(/[?#]/)[0].split('.').pop()?.toLowerCase()
  if (ext === 'pdf') return 'pdf'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp'].includes(ext ?? '')) return 'image'
  return 'other'
}

const ACTION = 'inline-flex h-control-sm items-center gap-1 rounded-sm px-1.5 text-2xs font-medium whitespace-nowrap text-fg-muted transition-colors duration-(--duration-fast) hover:bg-surface-hover hover:text-fg'

/**
 * A PDF or image shown in the page, in a panel with Download and Open in new
 * tab. PDFs use the browser's own viewer; where there isn't one (many phones)
 * or the file fails to load, a link to the file stands in.
 */
export function FilePreview({ src, name, type, kind: kindProp, alt, height = 480, download = true, actions, className }: {
  /** URL of the file (same origin or a CORS-free URL the browser can open). */
  src: string
  /** File name: the panel title and the download name. */
  name: string
  /** MIME type, if known. Otherwise the kind comes from the extension. */
  type?: string
  /** Force the kind. */
  kind?: FilePreviewKind
  /** Text alternative for an image: what it shows. Defaults to the file name, which says little: pass one. */
  alt?: string
  /** Body height in px (PDFs); images fit within it. */
  height?: number
  /** Show the Download action. */
  download?: boolean
  /** Extra header actions, before Download. */
  actions?: ReactNode
  className?: string
}) {
  const kind = kindProp ?? fileKind(src, type)
  const [broken, setBroken] = useState(false)
  // Downloads off (FB-251): no Download, and no Open in new tab (a tab of its own saves it as a file).
  const off = useDownloadsOff()
  const Icon = kind === 'pdf' ? FileText : kind === 'image' ? FileImage : FileQuestion

  const fallback = (
    <NonIdealState
      icon={Icon}
      title="Preview not available"
      description={off ? undefined : <>This file can't be shown here. <Link href={src} external>Open {name}</Link></>}
    />
  )

  return (
    <section aria-label={name} className={clsx('@container flex min-w-0 flex-col overflow-hidden rounded-sm border border-line bg-surface-1', className)}>
      <PanelHeader
        title={<span className="flex min-w-0 items-center gap-1.5"><Icon size={13} aria-hidden className="shrink-0 text-fg-muted" /><Truncated><span className="truncate">{name}</span></Truncated></span>}
        actions={
          <>
            {actions}
            {download && !off && (
              <DownloadLink href={src} name={name} className={ACTION}>
                <Download size={12} aria-hidden />
                <span className="hidden @sm:inline">Download</span>
                <span className="sr-only @sm:hidden">Download</span>
              </DownloadLink>
            )}
            {!off && <a href={src} target="_blank" rel="noopener noreferrer" className={ACTION}>
              <ExternalLink size={12} aria-hidden />
              <span className="hidden @sm:inline">Open in new tab</span>
              <span className="sr-only @sm:hidden">Open in new tab</span>
            </a>}
          </>
        }
      />
      <div className="relative min-h-0 bg-surface-0" style={{ height }}>
        {broken || kind === 'other' ? (
          fallback
        ) : kind === 'pdf' ? (
          <object data={src} type="application/pdf" aria-label={name} className="block size-full">
            {fallback}
          </object>
        ) : (
          <img
            src={src}
            alt={alt ?? name}
            onError={() => setBroken(true)}
            className="block size-full object-contain p-2"
          />
        )}
      </div>
    </section>
  )
}
