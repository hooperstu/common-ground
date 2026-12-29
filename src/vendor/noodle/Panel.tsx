import { Truncated } from './Tooltip'
import type { ReactNode } from 'react'
import {
  Group, Panel as Pane, Separator, useDefaultLayout, usePanelRef,
  type GroupProps, type PanelProps, type PanelImperativeHandle,
} from 'react-resizable-panels'
import clsx from 'clsx'
import { InfoLink } from './InfoLink'
import { useNamedHeader } from './headerTitle'
import { headingText, type RecordHeading } from './recordHeading'
import { safeStorage, storageAvailable } from './storage'

const SURFACE = { 0: 'bg-surface-0', 1: 'bg-surface-1', 2: 'bg-surface-2', 3: 'bg-surface-3' }

/**
 * A region of the workspace: a fixed-height header strip and a body that fills
 * the rest. Every view (grid, map, timeline, inspector) is a Panel, so their
 * headers line up across the screen.
 *
 * `fit` makes it a block on a scrolling page instead: as tall as its content,
 * with a border and rounded corners, the same header strip on top. Use it for
 * the tables, lists and forms stacked down a Page.
 *
 * `padded` insets the body, for content with no inset of its own (a List, text,
 * fields).
 *
 * A panel that holds one record (a table, a file) says so: `kind`, then the
 * readable name as `title`, its id as `code` and its state as `status`.
 */
export function Panel({ title, info, kind, code, status, actions, children, className, bodyClassName, surface = 1, fit = false, padded = false }: RecordHeading & {
  /** Names the view, with a Legend for a chart. Never a count of its rows (README rule 14). */
  title?: ReactNode
  /** A help topic (HelpProvider) that explains this: an Info link after the name. */
  info?: string
  /** Right side of the header: view toggles, icon buttons. Never a row count. Never a search box or filter: those go in the list's strip (Table search/toolbar, ListToolbar). */
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  /**
   * How light or dark it sits on the page: 1 a step lighter (the default), 3 lightest, for the one
   * thing to look at; 0 level with the page; 2 a step darker, for what supports the rest.
   */
  surface?: 0 | 1 | 2 | 3
  /** Size to the content (a block on a scrolling page), with a border, instead of filling the parent. */
  fit?: boolean
  /**
   * 12px round the body: for a List, text or fields. Leave it off for what draws its own inset or
   * goes edge to edge: a Table, a Collection, a chart, a map.
   */
  padded?: boolean
}) {
  return (
    <section
      className={clsx(
        '@container flex flex-col overflow-hidden',
        fit ? 'shrink-0 rounded-md border border-line' : 'h-full min-h-0',
        SURFACE[surface],
        className,
      )}
    >
      {(title || actions) && <PanelHeader title={title} info={info} kind={kind} code={code} status={status} actions={actions} wrap={fit} />}
      <div className={clsx('relative', !fit && 'min-h-0 flex-1', padded && 'p-3', bodyClassName)}>{children}</div>
    </section>
  )
}

export function PanelHeader({ title, info, kind, code, status, actions, wrap = false, className }: RecordHeading & {
  title?: ReactNode
  info?: string
  actions?: ReactNode
  /** In a narrow panel, actions that do not fit go on lines under the title, never out of reach. A `fit` Panel sets it. */
  wrap?: boolean
  className?: string
}) {
  const ref = useNamedHeader<HTMLElement>('PanelHeader')
  return (
    <header ref={ref} className={clsx('flex h-header shrink-0 items-center gap-3 overflow-hidden border-b border-line bg-surface-1 px-2 whitespace-nowrap',
      wrap && '@max-md:h-auto @max-md:min-h-header @max-md:flex-wrap @max-md:gap-y-1 @max-md:py-1', className)}>
      {title && <Truncated><h2 className={clsx('min-w-0 truncate text-xs font-semibold text-fg', !kind && !code && 'flex items-center gap-3')}>{headingText(title, { kind, code })}</h2></Truncated>}
      {info && <InfoLink topic={info} className="shrink-0" />}
      {status && <div className="flex shrink-0 items-center gap-1">{status}</div>}
      <div className="flex-1" />
      {actions && <div data-page-commands={typeof title === 'string' ? title : ''} className={clsx('flex shrink-0 items-center gap-1', wrap && '@max-md:max-w-full @max-md:flex-wrap')}>{actions}</div>}
    </header>
  )
}

/**
 * Drag handle between resizable panels: a 1px line with a wider hit area.
 * Focusable (role="separator" with aria-valuenow/min/max from
 * react-resizable-panels): arrow keys resize, Home/End go to the limits,
 * Enter collapses or restores a collapsible pane.
 */
export function PanelResizeHandle({ direction = 'horizontal', label, disabled }: {
  /** Orientation of the group it sits in: 'horizontal' draws a 1px-wide line. */
  direction?: 'horizontal' | 'vertical'
  /** Accessible name, e.g. "Resize sidebar". Default: "Resize panels". */
  label?: string
  disabled?: boolean
}) {
  return (
    <Separator
      aria-label={label ?? 'Resize panels'}
      disabled={disabled}
      className={clsx(
        'bg-line transition-colors duration-(--duration-fast) hover:bg-primary data-[separator=hover]:bg-primary data-[separator=active]:bg-primary',
        'focus-visible:bg-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus data-[separator=focus]:bg-primary',
        'motion-reduce:transition-none',
        direction === 'horizontal' ? 'w-px' : 'h-px',
      )}
    />
  )
}

/** The imperative handle of a ResizablePanel: collapse(), expand(), isCollapsed(), resize(), getSize(). */
export type ResizablePanelHandle = PanelImperativeHandle
/** A ref for ResizablePanel's `panelRef`, to collapse or expand it from a toolbar button or command. */
export { usePanelRef }

function SavedGroup({ autoSaveId, ...rest }: GroupProps & { autoSaveId: string }) {
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({ id: autoSaveId, storage: safeStorage })
  return <Group {...rest} defaultLayout={defaultLayout} onLayoutChanged={onLayoutChanged} />
}

/**
 * Lays out ResizablePanels side by side (horizontal) or stacked (vertical),
 * with a PanelResizeHandle between each pair. Give it `autoSaveId` to keep
 * people's sizes between visits (localStorage, per id); every
 * ResizablePanel inside then needs a stable `id`.
 */
export function PanelGroup({ orientation = 'horizontal', autoSaveId, className, ...rest }: Omit<GroupProps, 'orientation'> & {
  orientation?: 'horizontal' | 'vertical'
  /** Saves and restores the layout under this key. Unique per layout. */
  autoSaveId?: string
}) {
  const props = { ...rest, orientation, className: clsx('min-h-0 min-w-0', className) }
  return autoSaveId && storageAvailable() ? <SavedGroup {...props} autoSaveId={autoSaveId} /> : <Group {...props} />
}

/**
 * One pane of a PanelGroup. Sizes take pixels (numbers), percentages
 * ("30" or "30%") or other CSS units ("20rem"): `defaultSize`, `minSize`,
 * `maxSize`; `collapsible` with `collapsedSize` lets it fold away.
 * Put a Panel inside it for the header and body.
 */
export function ResizablePanel(props: PanelProps) {
  return <Pane {...props} />
}

/**
 * Two panes and a handle: the common case of PanelGroup. `first` is the
 * side or top pane (sidebar, list), `second` takes the rest.
 */
export function SplitPane({
  orientation = 'horizontal', first, second, defaultSize = '30', minSize, maxSize, secondMinSize, collapsible, firstRef,
  autoSaveId, handleLabel, className, id = 'split',
}: {
  orientation?: 'horizontal' | 'vertical'
  first: ReactNode
  second: ReactNode
  /** First pane's starting size: px number, or "30" / "30%" / "20rem". Default "30" (percent). */
  defaultSize?: number | string
  minSize?: number | string
  maxSize?: number | string
  /** Smallest size of the second pane. */
  secondMinSize?: number | string
  /** The first pane can be collapsed to 0 (drag past its minimum, or Enter on the handle). */
  collapsible?: boolean
  /** Imperative handle for the first pane (usePanelRef). */
  firstRef?: PanelProps['panelRef']
  autoSaveId?: string
  /** Accessible name of the handle. */
  handleLabel?: string
  className?: string
  /** Prefix for the two pane ids (needed to tell saved layouts apart). */
  id?: string
}) {
  return (
    <PanelGroup orientation={orientation} autoSaveId={autoSaveId} className={className}>
      <ResizablePanel id={`${id}-first`} panelRef={firstRef} defaultSize={defaultSize} minSize={minSize} maxSize={maxSize} collapsible={collapsible} collapsedSize={collapsible ? 0 : undefined}>
        {first}
      </ResizablePanel>
      <PanelResizeHandle direction={orientation} label={handleLabel} />
      <ResizablePanel id={`${id}-second`} minSize={secondMinSize}>
        {second}
      </ResizablePanel>
    </PanelGroup>
  )
}

/** App-level toolbar: one row of controls with fixed height. */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="toolbar" className={clsx('flex h-bar shrink-0 items-center gap-1 border-b border-line bg-surface-1 px-2', className)}>
      {children}
    </div>
  )
}

export function Divider({ vertical, className }: { vertical?: boolean; className?: string }) {
  return <div role="separator" aria-orientation={vertical ? 'vertical' : 'horizontal'} className={clsx('shrink-0 bg-line', vertical ? 'mx-1 h-4 w-px' : 'my-1 h-px w-full', className)} />
}
