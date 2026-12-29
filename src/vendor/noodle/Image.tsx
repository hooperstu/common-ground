import { Truncated } from './Tooltip'
import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import clsx from 'clsx'
import { sameOriginImage } from './CardGrid'

export type ImageAspect = 'auto' | 'video' | 'photo' | 'square' | 'wide'
const ASPECT: Record<ImageAspect, string> = { auto: '', video: 'aspect-video', photo: 'aspect-[4/3]', square: 'aspect-square', wide: 'aspect-[21/9]' }
const WIDTH = { auto: '', xs: 'w-16', sm: 'w-32', md: 'w-64', lg: 'w-96', full: 'w-full' }

export type ImageProps = {
  /**
   * The picture. Same origin only (a path, a same-origin URL, a same-origin
   * blob: or a data:image of png, jpeg, gif or webp), as CardGrid: anything
   * else is refused and the placeholder is drawn, so a page can never load a
   * picture from another host (air gap, strict CSP).
   */
  src: string | undefined
  /** What the picture shows, for someone who can't see it. `""` when it's decoration and the text around it says it all. */
  alt: string
  /** cover fills the box and crops; contain shows all of it. Default cover when an aspect is set, else the picture's own shape. */
  fit?: 'cover' | 'contain'
  /** The box's shape. Default auto (the picture's own). */
  aspect?: ImageAspect
  /** The box's width. Default full (the parent's). */
  width?: keyof typeof WIDTH
  /** Round the corners (radius md). */
  rounded?: boolean
  /** A hairline border. */
  bordered?: boolean
  /** Load when near the viewport. Default true. */
  lazy?: boolean
  /** Shown under the picture, as its figcaption (the picture becomes a figure). */
  caption?: string
  /** Layout only. */
  className?: string
}

/**
 * A picture from the app's own origin: a report image, a thumbnail, a
 * preview. A refused or failed picture shows a placeholder with its alt text,
 * never a broken-image icon.
 */
export function Image({ src, alt, fit, aspect = 'auto', width = 'full', rounded, bordered, lazy = true, caption, className }: ImageProps) {
  const safe = sameOriginImage(src)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const show = safe && failedSrc !== safe
  const box = clsx(
    'relative block max-w-full overflow-hidden bg-surface-2', ASPECT[aspect], WIDTH[width],
    rounded && 'rounded-md', bordered && 'border border-line',
  )
  const objectFit = (fit ?? (aspect !== 'auto' ? 'cover' : undefined)) === 'cover' ? 'object-cover' : fit === 'contain' ? 'object-contain' : ''
  const img = (cls: string) => (
    <img src={safe!} alt={alt} loading={lazy ? 'lazy' : 'eager'} decoding="async" draggable={false} onError={() => setFailedSrc(safe)} className={cls} />
  )
  const pic = show ? (
    aspect === 'auto'
      ? img(clsx('block h-auto max-w-full', WIDTH[width], rounded && 'rounded-md', bordered && 'border border-line', objectFit, !caption && className))
      : <span className={clsx(box, !caption && className)}>{img(clsx('block size-full', objectFit))}</span>
  ) : (
    <span
      role={alt ? 'img' : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      data-image-placeholder={src ? (safe ? 'failed' : 'refused') : 'missing'}
      className={clsx(box, 'flex min-h-16 items-center justify-center gap-1.5 p-2 text-2xs text-fg-subtle', aspect === 'auto' && 'aspect-video', !caption && className)}
    >
      <ImageOff size={14} aria-hidden />
      {alt && <Truncated><span aria-hidden className="line-clamp-2">{alt}</span></Truncated>}
    </span>
  )
  if (!caption) return pic
  return (
    <figure className={clsx('m-0 flex min-w-0 flex-col gap-1', WIDTH[width], className)}>
      {pic}
      <figcaption className="text-2xs text-fg-muted">{caption}</figcaption>
    </figure>
  )
}
