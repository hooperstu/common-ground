/**
 * A browsable grid of picture cards (FB-066): reports in a catalogue, chart
 * examples, saved maps. Each card is one link: a thumbnail at a fixed aspect
 * ratio, a title, a meta line, tags and the record's marking. Arrow keys move
 * between cards by row and column, Home and End jump to the ends, and the
 * whole grid is one Tab stop.
 *
 * Thumbnails are loaded lazily and only from this page's own origin (a
 * relative path, a same-origin URL, a raster `data:image` or a same-origin
 * `blob:`), so the grid never reaches another host. A card with no thumbnail,
 * one on another origin, or one that fails to load shows a placeholder icon
 * instead, and the card's text says nothing different.
 */
import { Tooltip, Truncated } from './Tooltip'
import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode } from 'react'
import { Image as ImageIcon, ImageOff, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { MarkingTag } from './MarkingBanner'
import { Tag } from './Tag'

export type CardGridItem = {
  id: string
  /** Plain text: the card's link text and accessible name. */
  title: string
  /** Where the card goes. Without it (and without `onOpen` on the grid) the card is not a link. */
  href?: string
  /** A same-origin image URL. Anything else is refused and the placeholder shows. */
  thumbnail?: string
  /**
   * Alt text when the picture says something the title doesn't. Default
   * empty: the picture is a preview of the titled thing, so it is decorative.
   */
  thumbnailAlt?: string
  /**
   * A live preview drawn in the thumbnail's place, when a picture would be a
   * copy of something the page can draw itself: a colour theme shown on a
   * small page, a layout. It is decorative and inert (no focus, no clicks, hidden
   * from assistive tech), cropped to the card's aspect, and wins over
   * `thumbnail`. Keep it light: one per card, nothing that fetches.
   */
  preview?: ReactNode
  /** The placeholder's icon when there is no picture. Default: an image icon. */
  icon?: LucideIcon
  /**
   * Short facts under the title ("Updated 4 Dec · Grid Ops"). Never cut: it
   * wraps, so keep it to a few words. A sentence about the thing goes in
   * `description`.
   */
  meta?: ReactNode
  /**
   * A sentence or two about the thing ("Weekly risk by campaign, with a map of
   * incidents"). Not drawn on the card: it shows in a tooltip when the card is
   * hovered or focused, and screen readers hear it as the card's description.
   */
  description?: string
  /** Short labels ("Weekly", "Map"). */
  tags?: string[]
  /** The record's marking ("OFFICIAL-SENSITIVE"), shown as a MarkingTag. */
  marking?: string
}

export type CardGridAspect = 'video' | 'photo' | 'square'

export type CardGridProps = {
  items: CardGridItem[]
  /** Accessible name of the grid ("Report examples"). */
  label: string
  /**
   * Open a card: a plain click (Ctrl/⌘-click and middle-click still follow
   * the href) or Enter. Without it the browser follows `href`.
   */
  onOpen?: (item: CardGridItem) => void
  /** Thumbnail shape: video 16:9 (default), photo 4:3, square 1:1. */
  aspect?: CardGridAspect
  /** Smallest card width: sm 11rem, md 14rem (default), lg 18rem. Columns fill the width. */
  size?: 'sm' | 'md' | 'lg'
  /** Shown instead of the grid when there are no items. */
  empty?: ReactNode
  className?: string
}

const ASPECT: Record<CardGridAspect, string> = { video: 'aspect-video', photo: 'aspect-[4/3]', square: 'aspect-square' }
const COLS: Record<NonNullable<CardGridProps['size']>, string> = {
  sm: 'grid-cols-[repeat(auto-fill,minmax(min(11rem,100%),1fr))]',
  md: 'grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))]',
  lg: 'grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))]',
}

/**
 * The thumbnail URL if the page may load it without leaving its own origin,
 * else null: relative paths, same-origin http(s), `blob:` URLs this origin
 * made, and raster `data:image` (png, jpeg, gif, webp). Never SVG data URLs,
 * other hosts or protocol-relative `//host` URLs.
 */
export function sameOriginImage(url: string | undefined, origin = typeof location === 'undefined' ? undefined : location.origin): string | null {
  if (!url) return null
  // eslint-disable-next-line no-control-regex
  const u = url.trim().replace(/[\u0000-\u001F\u007F\s]+/g, '')
  if (!u) return null
  if (/^data:image\/(png|jpe?g|gif|webp)[;,]/i.test(u)) return u
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(u)?.[1]?.toLowerCase()
  if (scheme === 'blob') {
    try { return origin && new URL(u.slice(5)).origin === origin ? u : null } catch { return null }
  }
  if (scheme === 'http' || scheme === 'https' || u.startsWith('//')) {
    if (!origin) return null
    try { return new URL(u, origin).origin === origin ? u : null } catch { return null }
  }
  if (scheme) return null
  return u
}

/** Whether a click should open the card in the page (not a new tab or window). */
const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

function Thumbnail({ item, aspect, id }: { item: CardGridItem; aspect: CardGridAspect; id: string }) {
  if (item.preview != null) {
    return (
      <span data-preview inert aria-hidden className={clsx('pointer-events-none relative block overflow-hidden rounded-t-md border-b border-line bg-surface-2 select-none', ASPECT[aspect])}>
        {item.preview}
      </span>
    )
  }
  const src = sameOriginImage(item.thumbnail)
  // Keyed by src where it's drawn, so a new picture gets a fresh try.
  const [failed, setFailed] = useState(false)
  const show = src && !failed
  const Icon = item.thumbnail && !show ? ImageOff : item.icon ?? ImageIcon
  return (
    <span className={clsx('relative block overflow-hidden rounded-t-md border-b border-line bg-surface-2', ASPECT[aspect])}>
      {show ? (
        <img
          id={id}
          src={src}
          alt={item.thumbnailAlt ?? ''}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <span data-placeholder className="flex size-full items-center justify-center text-fg-muted" aria-hidden>
          <Icon size={28} strokeWidth={1.5} />
        </span>
      )}
    </span>
  )
}

/** A card with a description shows it in a tooltip on hover and keyboard focus. */
function withDescription(item: CardGridItem, card: ReactElement<Record<string, unknown>>) {
  return item.description ? <Tooltip content={item.description}>{card}</Tooltip> : card
}

/**
 * Picture cards in a responsive grid: each card is one link with a lazy,
 * same-origin thumbnail, a title, a meta line, tags and a marking. For a
 * searchable, filterable catalogue of records use Collection's `gallery` view,
 * which draws this grid.
 */
export function CardGrid({ items, label, onOpen, aspect = 'video', size = 'md', empty, className }: CardGridProps) {
  const uid = useId()
  const refs = useRef(new Map<string, HTMLElement>())
  const [current, setCurrent] = useState<string | null>(null)
  const isLink = (i: CardGridItem) => !!(i.href || onOpen)
  // Roving focus: one Tab stop, the card last focused, else the first link.
  const tabStop = items.some((i) => i.id === current && isLink(i)) ? current : items.find(isLink)?.id

  if (!items.length) return <>{empty ?? null}</>

  const focusAt = (n: number) => {
    const it = items[Math.max(0, Math.min(items.length - 1, n))]
    const el = it && refs.current.get(it.id)
    if (!el) return
    setCurrent(it.id)
    el.focus()
  }
  /** Columns as laid out: how many cards share the first card's row. */
  const columns = () => {
    const tops = items.map((i) => refs.current.get(i.id)?.offsetTop ?? 0)
    const n = tops.findIndex((t) => t !== tops[0])
    return n === -1 ? items.length : n
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>, n: number, item: CardGridItem) => {
    switch (e.key) {
      case 'ArrowRight': e.preventDefault(); focusAt(n + 1); break
      case 'ArrowLeft': e.preventDefault(); focusAt(n - 1); break
      case 'ArrowDown': { e.preventDefault(); const c = columns(); if (n + c < items.length) focusAt(n + c); break }
      case 'ArrowUp': { e.preventDefault(); const c = columns(); if (n - c >= 0) focusAt(n - c); break }
      case 'Home': e.preventDefault(); focusAt(e.ctrlKey ? 0 : n - (n % columns())); break
      case 'End': e.preventDefault(); { const c = columns(); focusAt(e.ctrlKey ? items.length - 1 : Math.min(items.length - 1, n - (n % c) + c - 1)) } break
      case 'Enter':
        if (onOpen) { e.preventDefault(); onOpen(item) }
        break
    }
  }

  return (
    <ul aria-label={label} className={clsx('grid list-none gap-3 p-0', COLS[size], className)}>
      {items.map((item, n) => {
        const link = isLink(item)
        const body = (
          <>
            <Thumbnail key={sameOriginImage(item.thumbnail) ?? ''} item={item} aspect={aspect} id={`${uid}-${n}-i`} />
            <span className="flex min-w-0 flex-1 flex-col gap-1 p-2.5">
              <Truncated><span id={`${uid}-${n}-t`} className="line-clamp-2 text-sm font-semibold text-fg group-hover:underline">{item.title}</span></Truncated>
              {item.meta != null && <span id={`${uid}-${n}-m`} className="text-xs text-fg-muted">{item.meta}</span>}
              {item.description && <span id={`${uid}-${n}-d`} className="sr-only">{item.description}</span>}
              {(item.marking || item.tags?.length) && (
                <span id={`${uid}-${n}-g`} className="mt-auto flex flex-wrap gap-1 pt-1">
                  {item.marking && <MarkingTag marking={item.marking} />}
                  {item.tags?.map((t) => <Tag key={t}>{t}</Tag>)}
                </span>
              )}
            </span>
          </>
        )
        const cls = 'group flex h-full min-w-0 flex-col rounded-md border border-line bg-surface-1 text-left transition-colors duration-(--duration-fast)'
        return (
          <li key={item.id} className="min-w-0">
            {link ? (
              withDescription(item,
              <a
                ref={(el) => { if (el) refs.current.set(item.id, el); else refs.current.delete(item.id) }}
                href={item.href}
                // The title names the link; the meta line, marking and tags describe it.
                aria-labelledby={`${uid}-${n}-t`}
                aria-describedby={[item.description && `${uid}-${n}-d`, item.thumbnailAlt && `${uid}-${n}-i`, item.meta != null && `${uid}-${n}-m`, (item.marking || item.tags?.length) && `${uid}-${n}-g`].filter(Boolean).join(' ') || undefined}
                role={item.href ? undefined : 'link'}
                tabIndex={item.id === tabStop ? 0 : -1}
                onFocus={() => setCurrent(item.id)}
                onClick={(e) => { if (onOpen && plainClick(e)) { e.preventDefault(); onOpen(item) } }}
                onKeyDown={(e) => onKeyDown(e, n, item)}
                className={clsx(cls, 'cursor-pointer no-underline hover:border-line-strong hover:bg-surface-hover focus-visible:outline-offset-2')}
              >
                {body}
              </a>,
              )
            ) : (
              withDescription(item, <div tabIndex={item.description ? 0 : undefined} className={clsx(cls, item.description && 'focus-visible:outline-offset-2')}>{body}</div>)
            )}
          </li>
        )
      })}
    </ul>
  )
}
