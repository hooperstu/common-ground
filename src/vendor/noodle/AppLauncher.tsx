/**
 * Moving between apps, and between the containers inside one (a project, a
 * space). Two parts of the suite shell:
 *
 * - AppLauncher: the 9-dot button in the app bar. A grid of apps, then the
 *   things you opened recently in any of them, then links (admin, help).
 * - ContainerSwitcher: the top of an app's sidebar. Which project or space the
 *   sidebar is about, and a menu to pick another or create one.
 *
 * Together with AppShell they give every app its own navigation: the sidebar
 * belongs to the app you are in, never to a neighbour.
 */
import { Truncated } from './Tooltip'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronsUpDown, Grip, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { IconButton } from './Button'
import { CountBadge } from './CountBadge'
import { Menu, MenuItem, MenuLabel, MenuSeparator, Popover } from './Overlays'
import { routeClick, useNavigateFn, type NavigateFn } from './navigate'

/** An app in the launcher. */
export type LauncherApp = {
  /** Stable key; defaults to the label. */
  id?: string
  label: string
  /** One line: what the app is for. */
  description?: string
  /** Without one, the tile shows the label's first letter. */
  icon?: LucideIcon
  href?: string
  onSelect?: () => void
  /** The app you are in. */
  current?: boolean
  /** A count badge on the tile: things waiting for you in that app. Hidden at 0. */
  count?: number
  /** What the count means, for screen readers: "3 jobs waiting". Default "<n> waiting". */
  countLabel?: string
}

/** A row under the grid: something recently opened, or a link. */
export type LauncherLink = {
  id?: string
  label: string
  /** Second line, e.g. the app or space it lives in. */
  description?: string
  icon?: LucideIcon
  href?: string
  onSelect?: () => void
}

/** Runs onSelect, else follows href through the host's router (NavigateProvider) when there is one. */
const go = (l: { href?: string; onSelect?: () => void }, navigate?: NavigateFn) => {
  if (l.onSelect) l.onSelect()
  else if (l.href) (navigate ?? location.assign.bind(location))(l.href)
}

/** Arrow keys move through a grid of `cols` columns; Home and End jump to the ends. */
function gridKeys(e: KeyboardEvent<HTMLElement>, cols: number) {
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-launcher-item]'))
  const i = items.indexOf(document.activeElement as HTMLElement)
  if (i < 0) return
  const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }
  let next = i
  if (e.key in step) next = Math.min(items.length - 1, Math.max(0, i + step[e.key]))
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = items.length - 1
  else return
  e.preventDefault()
  items[next].focus()
}

/**
 * One choice: a link when it has an href, otherwise a button, never an <a>
 * without href (not focusable, no role). It is declared out here, not inside
 * AppLauncher, so a tile stays the same element when the page redraws and a
 * click or the focus on it is not lost (FB-384).
 */
function Item({ to, close, className, children, current }: { to: { href?: string; onSelect?: () => void }; close: () => void; className: string; children: ReactNode; current?: boolean }) {
  const navigate = useNavigateFn()
  return to.href ? (
    <a
      href={to.href}
      aria-current={current ? 'page' : undefined}
      // The link is followed once: by onSelect, the host's router, or the browser (which also has Ctrl+click).
      onClick={routeClick(to.onSelect ?? navigate, close)}
      data-launcher-item=""
      className={className}
    >
      {children}
    </a>
  ) : (
    <button type="button" aria-current={current ? 'page' : undefined} onClick={() => { close(); to.onSelect?.() }} data-launcher-item="" className={clsx('w-full', className)}>
      {children}
    </button>
  )
}

/**
 * The 9-dot app launcher. Put it in AppBar (`apps`), or anywhere a product
 * needs to reach its neighbours. Choosing an app, a recent item or a link
 * closes it.
 */
export function AppLauncher({ apps, recent, links, label = 'Switch app', columns = 3, countLabel }: {
  apps: LauncherApp[]
  /** Recently opened things across apps, newest first. Up to 5 are shown. */
  recent?: LauncherLink[]
  /** Below everything: administration, help, the design system. */
  links?: LauncherLink[]
  label?: string
  columns?: 2 | 3
  /**
   * When any app has a count, the 9-dot button carries their total as a badge
   * and its name says it: "Switch app, 5 waiting". countLabel words the total
   * (default "<n> waiting").
   */
  countLabel?: (total: number) => string
}) {
  const [open, setOpen] = useState(false)
  const total = apps.reduce((n, a) => n + (a.count && a.count > 0 ? a.count : 0), 0)
  const totalWords = total > 0 ? (countLabel ? countLabel(total) : `${total} waiting`) : ''
  const close = () => setOpen(false)
  const row = (l: LauncherLink) => (
    <li key={l.id ?? l.label}>
      <Item to={l} close={close} className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs text-fg hover:bg-surface-hover">
        {l.icon && <l.icon size={14} aria-hidden className="shrink-0 text-fg-muted" />}
        <span className="min-w-0 flex-1">
          <Truncated><span className="block truncate">{l.label}</span></Truncated>
          {l.description && <Truncated><span className="block truncate text-2xs text-fg-muted">{l.description}</span></Truncated>}
        </span>
      </Item>
    </li>
  )
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Apps"
      trigger={<IconButton label={total > 0 ? `${label}, ${totalWords}` : label} icon={Grip} count={total} aria-expanded={open} />}
      className="w-[22rem] max-w-[calc(100vw-1rem)]"
    >
      <h2 className="px-2 pt-1 pb-2 text-2xs font-semibold tracking-wide text-fg-muted uppercase">Apps</h2>
      <ul aria-label="Apps" onKeyDown={(e) => gridKeys(e, columns)} className={clsx('grid gap-1', columns === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
        {apps.map((a) => (
          <li key={a.id ?? a.label} className="min-w-0">
            <Item
              to={a}
              close={close}
              current={a.current}
              className={clsx(
                'flex h-full flex-col items-center gap-1.5 rounded-md p-2 text-center hover:bg-surface-hover',
                a.current && 'bg-surface-active',
              )}
            >
              <span
                className={clsx(
                  'relative flex size-10 items-center justify-center rounded-md',
                  a.current ? 'bg-primary text-primary-fg' : 'border border-line bg-surface-2 text-fg-muted',
                )}
              >
                {a.icon ? <a.icon size={18} aria-hidden /> : <span aria-hidden className="text-sm font-semibold">{a.label.slice(0, 1)}</span>}
                {a.count !== undefined && a.count > 0 && <CountBadge count={a.count} className="absolute -top-1.5 -right-1.5" />}
              </span>
              <Truncated><span className="w-full truncate text-xs font-medium text-fg">
                {a.label}
                {a.count !== undefined && a.count > 0 && <span className="sr-only">, {a.countLabel ?? `${a.count} waiting`}</span>}
              </span></Truncated>
              {a.description && <Truncated><span className="line-clamp-2 text-2xs text-fg-muted">{a.description}</span></Truncated>}
            </Item>
          </li>
        ))}
      </ul>
      {recent && recent.length > 0 && (
        <>
          <h2 className="mt-2 border-t border-line px-2 pt-3 pb-1 text-2xs font-semibold tracking-wide text-fg-muted uppercase">Recent</h2>
          <ul aria-label="Recent">{recent.slice(0, 5).map(row)}</ul>
        </>
      )}
      {links && links.length > 0 && <ul aria-label="More" className="mt-2 border-t border-line pt-2">{links.map(row)}</ul>}
    </Popover>
  )
}

/** A project, space or board the sidebar can be about. */
export type ContainerItem = {
  id: string
  label: string
  /** Second line in the menu: a key, a type. */
  description?: string
  icon?: LucideIcon
  href?: string
  onSelect?: () => void
}

/**
 * The top of an app's sidebar: which container (project, space) it shows,
 * and a menu to switch to another, see them all or create one. Pass it to
 * AppShell's `navTop`, which pads it and rules it off from the list. `current`
 * null shows `placeholder` (e.g. "All projects").
 */
export function ContainerSwitcher({ kind, current, items, actions, placeholder, icon: FallbackIcon }: {
  /** What a container is called here: "Project", "Space". */
  kind: string
  current: ContainerItem | null
  items: ContainerItem[]
  /** After the list: "View all projects", "Create project". */
  actions?: LauncherLink[]
  /** Shown when `current` is null. */
  placeholder?: string
  /** Icon when the container has none. */
  icon?: LucideIcon
}) {
  // An href goes through NavigateProvider, like Link and NavList (FB-129).
  const navigate = useNavigateFn()
  const Icon = current?.icon ?? FallbackIcon
  const name = current?.label ?? placeholder ?? `Choose a ${kind.toLowerCase()}`
  return (
    <Menu
      trigger={
        <button
          type="button"
          aria-label={`${kind}: ${name}. Switch ${kind.toLowerCase()}`}
          className="flex w-full items-center gap-2 rounded-md p-1.5 text-left hover:bg-surface-hover"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-text">
            {Icon ? <Icon size={16} aria-hidden /> : <span className="text-xs font-semibold">{name.slice(0, 1)}</span>}
          </span>
          <span className="min-w-0 flex-1">
            <Truncated><span className="block truncate text-xs font-semibold text-fg">{name}</span></Truncated>
            <Truncated><span className="block truncate text-2xs text-fg-muted">{current?.description ?? kind}</span></Truncated>
          </span>
          <ChevronsUpDown size={13} aria-hidden className="shrink-0 text-fg-subtle" />
        </button>
      }
    >
      <MenuLabel>{kind === 'Space' ? 'Spaces' : `${kind}s`}</MenuLabel>
      {items.map((c) => (
        <MenuItem key={c.id} icon={c.icon ?? FallbackIcon} aria-current={c.id === current?.id ? 'true' : undefined} onClick={() => go(c, navigate)}>
          <span className={clsx(c.id === current?.id && 'font-semibold')}>{c.label}</span>
          {c.description && <span className="ml-1.5 text-fg-subtle in-data-highlighted:text-primary-fg">{c.description}</span>}
        </MenuItem>
      ))}
      {actions && actions.length > 0 && (
        <>
          <MenuSeparator />
          {actions.map((a) => <MenuItem key={a.id ?? a.label} icon={a.icon} onClick={() => go(a, navigate)}>{a.label}</MenuItem>)}
        </>
      )}
    </Menu>
  )
}

/** A section heading inside a sidebar, between NavLists. */
export function NavHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-1 px-3 pt-3 pb-1">
      <h2 className="flex-1 text-2xs font-semibold tracking-wide text-fg-muted uppercase">{children}</h2>
      {action}
    </div>
  )
}
