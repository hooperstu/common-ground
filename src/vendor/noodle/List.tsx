import { Truncated } from './Tooltip'
import type { ReactNode } from 'react'
import clsx from 'clsx'

/** A label and its value: one row of a key/value list. */
export type ListPair = readonly [label: ReactNode, value: ReactNode]

export type ListProps = {
  /**
   * The rows, in display order. Pairs (`[label, value]`) make a key/value list;
   * anything else makes a plain list. Don't mix the two. A plain item that is
   * itself a two-item array must be wrapped in a fragment.
   */
  items: readonly ListPair[] | readonly ReactNode[]
  /** Plain lists only: numbered (`<ol>`) instead of bulleted (`<ul>`). */
  ordered?: boolean
  /** Plain lists only: no bullets or numbers, for rows that carry their own icon or tag. */
  bare?: boolean
  /** Plain lists only: space between items, a spacing step. Default 1.5 (6px). */
  gap?: 0 | 0.5 | 1 | 1.5 | 2 | 3 | 4
  /** Plain lists only: items side by side, wrapping (tags, chips, inline facts). Implies bare. */
  horizontal?: boolean
  /** Accessible name of the list, when the page has more than one or its heading is far away ("Jobs waiting for you"). */
  label?: string
  /** Plain lists only: a hairline between items (rows of a list in a panel). */
  divided?: boolean
  /**
   * Key/value lists only: a long value wraps, instead of being cut off with its full text on hover.
   * For an inspector or a record of what happened, where every value must be read.
   */
  wrap?: boolean
  /** Layout only (padding, text size). */
  className?: string
}

const LIST_GAP = { 0: 'gap-0', 0.5: 'gap-0.5', 1: 'gap-1', 1.5: 'gap-1.5', 2: 'gap-2', 3: 'gap-3', 4: 'gap-4' } as const

const isPair = (item: unknown): item is ListPair => Array.isArray(item) && item.length === 2

/**
 * A list. Give it pairs and it is a two-column key/value list (an entity's
 * details in an inspector, the summary in a confirm dialog); give it anything
 * else and it is a bulleted, numbered or bare list: in a column (default) or
 * side by side and wrapping (`horizontal`), with an optional rule between items.
 */
export function List({ items, ordered, bare: bareProp, gap = 1.5, horizontal, divided, label, wrap, className }: ListProps) {
  const bare = bareProp || horizontal
  if (items.length > 0 && items.every(isPair)) {
    return (
      <dl data-numeric aria-label={label} className={clsx('grid grid-cols-[minmax(5rem,auto)_1fr] gap-x-4 gap-y-1.5', className)}>
        {(items as readonly ListPair[]).map(([k, v], i) => (
          <div key={i} className="contents">
            <dt className="text-fg-subtle">{k}</dt>
            {wrap ? <dd className="min-w-0 break-words text-fg">{v}</dd> : <Truncated><dd className="min-w-0 truncate text-fg">{v}</dd></Truncated>}
          </div>
        ))}
      </dl>
    )
  }
  const Tag = ordered ? 'ol' : 'ul'
  return (
    <Tag
      // Safari drops list semantics when the markers go; role="list" puts them back.
      role={bare ? 'list' : undefined}
      aria-label={label}
      data-numeric={ordered || undefined}
      className={clsx(
        'flex text-fg', horizontal ? 'flex-row flex-wrap items-center' : 'flex-col', LIST_GAP[gap],
        divided && (horizontal ? 'divide-x divide-line' : 'divide-y divide-line'),
        bare ? 'list-none' : ['pl-5 marker:text-fg-subtle', ordered ? 'list-decimal' : 'list-disc'],
        className,
      )}
    >
      {(items as readonly ReactNode[]).map((item, i) => <li key={i} className={clsx('min-w-0', divided && (horizontal ? 'px-2 first:pl-0' : 'py-1.5 first:pt-0 last:pb-0'))}>{item}</li>)}
    </Tag>
  )
}

/** @deprecated Use List: the same pairs render the same key/value list. */
export function PropertyList({ items, className }: { items: readonly ListPair[]; className?: string }) {
  return <List items={items} className={className} />
}
