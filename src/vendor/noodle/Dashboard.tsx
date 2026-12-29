/**
 * Dashboard tiles on a grid (FB-166). A fixed dashboard is a DashboardGrid of
 * DashboardTiles in the order the team chose. A user-arranged one passes each
 * tile `arrange`, which adds Move earlier, Move later, Size and Remove to the
 * tile's menu: the keyboard and screen-reader route, with no drag to learn.
 *
 * The grid is 1 column in a narrow container, 2 from 384px and 4 from 672px,
 * by the container's width, not the window's. Tiles flow in source order (no
 * dense packing), so reading order and Tab order match what people see.
 *
 * A tile keeps its own failures: anything that throws while drawing shows
 * "This tile couldn't be drawn" with Try again, and the rest of the dashboard
 * carries on. Loading, empty and error states of the data go inside the tile
 * with ResourceState.
 */
import { Component, createContext, useCallback, useContext, useId, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Ellipsis, Maximize2, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from './Button'
import { Callout } from './Callout'
import { Link } from './Link'
import { Menu, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, Submenu } from './Overlays'
import { Spinner } from './Spinner'
import { Truncated } from './Tooltip'

/** Columns a tile takes at full width: sm 1, md 2, lg 3, full 4 (of 4). Narrower grids clamp it. */
export type DashboardTileSize = 'sm' | 'md' | 'lg' | 'full'

/** One tile in a saved layout. `hidden` marks a tile the person removed, so a new default tile can still be told apart. */
export type DashboardLayoutItem = { id: string; size: DashboardTileSize; hidden?: boolean }

/** What a user-arranged tile needs: where it is, and what to do when the person moves, resizes or removes it. */
export type DashboardArrange = {
  /** 0-based position among the shown tiles. */
  position: number
  /** How many tiles are shown. */
  count: number
  onMove: (to: number) => void
  /** Without it, the menu has no Size. */
  onResize?: (size: DashboardTileSize) => void
  /** Without it, the menu has no Remove. Show a toast with Undo after. */
  onRemove?: () => void
}

const SIZES: { value: DashboardTileSize; label: string }[] = [
  { value: 'sm', label: 'Small (1 column)' },
  { value: 'md', label: 'Medium (2 columns)' },
  { value: 'lg', label: 'Large (3 columns)' },
  { value: 'full', label: 'Full width' },
]

const SPAN: Record<DashboardTileSize, string> = {
  sm: '',
  md: '@sm:col-span-2',
  lg: '@sm:col-span-2 @2xl:col-span-3',
  full: 'col-span-full',
}

const isSize = (v: unknown): v is DashboardTileSize => v === 'sm' || v === 'md' || v === 'lg' || v === 'full'

/**
 * A saved layout made safe to draw: tiles the app no longer has are dropped,
 * duplicates and bad sizes are fixed, and default tiles the saved layout has
 * never seen are added at the end. Tiles the person removed stay removed.
 */
export function dashboardLayout(saved: unknown, defaults: DashboardLayoutItem[]): DashboardLayoutItem[] {
  const known = new Map(defaults.map((d) => [d.id, d]))
  const seen = new Set<string>()
  const out: DashboardLayoutItem[] = []
  for (const raw of Array.isArray(saved) ? saved : []) {
    const id = raw && typeof raw === 'object' ? (raw as { id?: unknown }).id : undefined
    if (typeof id !== 'string' || seen.has(id) || !known.has(id)) continue
    seen.add(id)
    const { size, hidden } = raw as { size?: unknown; hidden?: unknown }
    out.push({ id, size: isSize(size) ? size : known.get(id)!.size, ...(hidden === true && { hidden: true }) })
  }
  for (const d of defaults) if (!seen.has(d.id)) out.push(d)
  return out
}

/** The layout with one tile moved to `to`, counted among the shown tiles. Hidden tiles keep their place. */
export function moveTile(layout: DashboardLayoutItem[], id: string, to: number): DashboardLayoutItem[] {
  const shown = layout.filter((t) => !t.hidden)
  const from = shown.findIndex((t) => t.id === id)
  if (from < 0) return layout
  const target = Math.max(0, Math.min(shown.length - 1, to))
  if (target === from) return layout
  const order = [...shown]
  order.splice(target, 0, order.splice(from, 1)[0]!)
  let i = 0
  return layout.map((t) => (t.hidden ? t : order[i++]!))
}

/* ---- Grid ------------------------------------------------------------------ */

const Announce = createContext<((text: string) => void) | null>(null)

/** Focus something after a menu has closed and React has drawn the change. */
const focusSoon = (find: () => HTMLElement | null | undefined) => requestAnimationFrame(() => requestAnimationFrame(() => find()?.focus()))

/**
 * The dashboard's grid: a list of DashboardTiles. Announces moves and
 * removals made from a tile's menu to screen readers.
 */
export function DashboardGrid({ label, children, className }: {
  /** Accessible name of the list ("Pipeline health tiles"). */
  label: string
  /** DashboardTiles, in reading order. */
  children: ReactNode
  className?: string
}) {
  const [message, setMessage] = useState('')
  // A new string each time, so the same words twice are read twice.
  const announce = useCallback((text: string) => setMessage((m) => (m === text ? `${text}\u00a0` : text)), [])
  return (
    <div className={clsx('@container min-w-0', className)}>
      <ul aria-label={label} tabIndex={-1} data-dashboard-grid className="grid grid-cols-1 gap-3 outline-none @sm:grid-cols-2 @2xl:grid-cols-4">
        <Announce.Provider value={announce}>{children}</Announce.Provider>
      </ul>
      <div role="status" className="sr-only">{message}</div>
    </div>
  )
}

/* ---- Tile ------------------------------------------------------------------ */

class TileBoundary extends Component<{ children: ReactNode; onRetry?: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Dashboard tile failed', error, info.componentStack)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Callout
        intent="danger"
        title="This tile couldn't be drawn"
        action={<Button size="sm" variant="secondary" onClick={() => { this.props.onRetry?.(); this.setState({ failed: false }) }}>Try again</Button>}
      >
        The rest of the dashboard is unaffected.
      </Callout>
    )
  }
}

/**
 * One tile: a heading (a link to the detail when `href` is given), a menu,
 * the content and a footer saying how fresh it is. Put it straight inside a
 * DashboardGrid.
 */
export function DashboardTile({ title, size = 'md', href, level = 2, refreshing, updated, actions, arrange, onRetry, children, className }: {
  /** Plain words: what the tile shows ("Failed runs today"). */
  title: string
  /** Columns at full width. Default md (2 of 4). */
  size?: DashboardTileSize
  /** The detail behind the tile. The heading becomes a link to it. */
  href?: string
  /** Heading level: 2 (default) under the page's h1, 3 under a section heading. */
  level?: 2 | 3
  /** New data is loading while the old stays on screen. Shows a small spinner in the header. */
  refreshing?: boolean
  /**
   * The footer: how fresh the data is. A compact Freshness when the source
   * has an SLA (it says Late and Stale), LiveStatus for a feed, or plain
   * words ("Updated 14:02").
   */
  updated?: ReactNode
  /** Menu items of your own (MenuItem), above the arrange items. */
  actions?: ReactNode
  /** Make the tile movable, resizable and removable from its menu. */
  arrange?: DashboardArrange
  /** Called by Try again after the tile failed to draw, before it draws again. */
  onRetry?: () => void
  children: ReactNode
  className?: string
}) {
  const announce = useContext(Announce)
  const headingId = useId()
  const ref = useRef<HTMLLIElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const H = level === 2 ? 'h2' : 'h3'
  const hasMenu = Boolean(actions || arrange)

  const move = (to: number) => {
    if (!arrange) return
    arrange.onMove(to)
    announce?.(`Moved ${title} to position ${to + 1} of ${arrange.count}`)
    focusSoon(() => trigger.current)
  }
  const remove = () => {
    if (!arrange?.onRemove) return
    const li = ref.current
    const next = (li?.nextElementSibling ?? li?.previousElementSibling) as HTMLElement | null | undefined
    const grid = li?.closest<HTMLElement>('[data-dashboard-grid]')
    arrange.onRemove()
    announce?.(`Removed ${title}`)
    // The tile is gone: keep focus on the dashboard, at its neighbour or the grid.
    focusSoon(() => next?.querySelector<HTMLElement>('[data-dashboard-tile]') ?? grid)
  }

  return (
    <li ref={ref} className={clsx('min-w-0', SPAN[size], className)}>
      <article
        data-dashboard-tile
        tabIndex={-1}
        aria-labelledby={headingId}
        aria-busy={refreshing || undefined}
        className="@container flex h-full min-w-0 flex-col rounded-md border border-line bg-surface-1 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus print:break-inside-avoid"
      >
        <div className={clsx('flex min-h-header items-center gap-2 border-b border-line py-1 pl-3', hasMenu ? 'pr-1' : 'pr-3')}>
          <Truncated content={title}>
            <H id={headingId} className="min-w-0 flex-1 truncate text-xs font-semibold text-fg">
              {href ? <Link href={href}>{title}</Link> : title}
            </H>
          </Truncated>
          {refreshing && <Spinner size={14} label={`Refreshing ${title}`} />}
          {hasMenu && (
            <Menu align="end" trigger={<IconButton ref={trigger} size="sm" icon={Ellipsis} label={`${title} actions`} />}>
              {actions}
              {actions && arrange && <MenuSeparator />}
              {arrange && (
                <>
                  <MenuItem icon={ArrowLeft} disabled={arrange.position === 0} onClick={() => move(arrange.position - 1)}>Move earlier</MenuItem>
                  <MenuItem icon={ArrowRight} disabled={arrange.position >= arrange.count - 1} onClick={() => move(arrange.position + 1)}>Move later</MenuItem>
                  {arrange.onResize && (
                    <Submenu label="Size" icon={Maximize2}>
                      <MenuRadioGroup value={size} onValueChange={(s: DashboardTileSize) => { arrange.onResize!(s); focusSoon(() => trigger.current) }}>
                        {SIZES.map((s) => <MenuRadioItem key={s.value} value={s.value}>{s.label}</MenuRadioItem>)}
                      </MenuRadioGroup>
                    </Submenu>
                  )}
                  {arrange.onRemove && (
                    <>
                      <MenuSeparator />
                      <MenuItem icon={Trash2} intent="danger" onClick={remove}>Remove</MenuItem>
                    </>
                  )}
                </>
              )}
            </Menu>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
          <TileBoundary onRetry={onRetry}>{children}</TileBoundary>
        </div>
        {updated && <div className="flex min-w-0 items-center gap-2 border-t border-line px-3 py-1.5 text-2xs text-fg-muted">{updated}</div>}
      </article>
    </li>
  )
}
