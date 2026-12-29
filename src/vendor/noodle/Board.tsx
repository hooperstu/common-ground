import { Truncated } from './Tooltip'
import type { ReactNode } from 'react'
import clsx from 'clsx'
import { Tag } from './Tag'
import type { Intent } from './intent'

export type BoardCard = {
  id: string
  title: ReactNode
  /** One quiet line: owner, date, size. */
  meta?: ReactNode
  /** Short tags, each with its word. */
  tags?: { label: string; intent?: Intent }[]
  /** Body text or anything else under the title. */
  children?: ReactNode
}

export type BoardColumn = {
  id: string
  /** The column's heading ("To do", "Red", "Week 12"). */
  title: string
  /** A meaning for the column's count tag. Words carry it; colour only repeats it. */
  intent?: Intent
  cards: BoardCard[]
  /** Shown in an empty column. Default "Nothing here". */
  empty?: ReactNode
}

/**
 * A read-only board: columns of cards side by side, scrolling sideways when
 * they don't fit (a report's RAG board, items by stage). Nothing moves: for a
 * board people drag cards on, use Collection's board view.
 */
export function Board({ columns, label, headingLevel = 3, columnWidth = 'md', className }: {
  columns: BoardColumn[]
  /** Names the board ("Projects by RAG status"). */
  label: string
  /** The level of the column headings in the page's outline. Default 3. */
  headingLevel?: 2 | 3 | 4 | 5
  /** Each column's width: sm 14rem, md 18rem, lg 22rem. */
  columnWidth?: 'sm' | 'md' | 'lg'
  /** Layout only. */
  className?: string
}) {
  const H = `h${headingLevel}` as const
  const width = { sm: 'w-56', md: 'w-72', lg: 'w-88' }[columnWidth]
  return (
    <section aria-label={label} className={clsx('flex min-w-0 gap-3 overflow-x-auto pb-1', className)}>
      {columns.map((col) => (
        <div key={col.id} className={clsx('flex shrink-0 flex-col gap-2 rounded-md border border-line bg-surface-2 p-2', width)}>
          <div className="flex items-center gap-2">
            <Truncated><H className="m-0 min-w-0 flex-1 truncate text-xs font-semibold text-fg">{col.title}</H></Truncated>
            <Tag intent={col.intent}>
              {col.cards.length}
              <span className="sr-only"> {col.cards.length === 1 ? 'item' : 'items'}</span>
            </Tag>
          </div>
          {col.cards.length ? (
            <ul role="list" className="m-0 flex list-none flex-col gap-2 p-0">
              {col.cards.map((card) => (
                <li key={card.id} className="flex min-w-0 flex-col gap-1 rounded-sm border border-line bg-surface-1 p-2 text-xs">
                  <span className="font-medium text-fg">{card.title}</span>
                  {card.meta && <span className="text-2xs text-fg-muted">{card.meta}</span>}
                  {card.children && <div className="min-w-0 text-fg">{card.children}</div>}
                  {card.tags?.length ? (
                    <span className="flex flex-wrap gap-1">{card.tags.map((t) => <Tag key={t.label} intent={t.intent}>{t.label}</Tag>)}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 px-1 py-2 text-2xs text-fg-muted">{col.empty ?? 'Nothing here'}</p>
          )}
        </div>
      ))}
    </section>
  )
}
