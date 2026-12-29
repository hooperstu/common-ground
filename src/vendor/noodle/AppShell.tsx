import { Truncated } from './Tooltip'
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react'
import { ChevronRight, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { CountBadge } from './CountBadge'
import { IconButton } from './Button'
import { AppLauncher, type LauncherApp, type LauncherLink } from './AppLauncher'
import { Drawer } from './Overlays'
import { Background, type BackgroundSpec } from './Background'
import { NavigateProvider, routeClick, useNavigateFn, type NavigateFn } from './navigate'

/* ---- Shell context -------------------------------------------------------- */

type ShellCtx = {
  hasNav: boolean; openNav: () => void; closeNav: () => void; navOpen: boolean; embedded: boolean
  /** From lg: the sidebar is hidden. */
  navCollapsed: boolean; setNavCollapsed: (collapsed: boolean) => void
  /** The viewport is lg or wider (sidebar), not narrower (drawer). */
  wide: boolean
  /** Things waiting in the navigation (navCount), shown on the drawer and Show navigation buttons. */
  navCount?: number; navCountLabel?: string
}
const Shell = createContext<ShellCtx | null>(null)

/** Inside an AppShell: open or close the navigation drawer (phones and tablets), or hide and show the sidebar (lg and up). */
export function useAppShell() {
  return useContext(Shell)
}

const LG = '(min-width: 64rem)'
/** localStorage key that remembers a hidden sidebar between visits. */
export const NAV_COLLAPSED_KEY = 'noodle-nav-collapsed'

const matchesLg = () => typeof window !== 'undefined' && !!window.matchMedia?.(LG).matches

/**
 * The frame of a product: an optional banner (a protective marking), the app
 * bar, side navigation and the main content.
 *
 * From the lg breakpoint (1024px) the navigation is a sidebar; below it, a
 * Drawer opened by the menu button AppBar adds by itself at its far right
 * (the far left is the app launcher's, always). From lg a button at the foot
 * of the sidebar hides it, remembered between visits (NAV_COLLAPSED_KEY); a
 * hidden sidebar leaves a slim strip with Show navigation in the same place. The drawer
 * closes when a NavList item is chosen and whenever `navKey` changes (pass
 * your route), so it always closes on navigation. Includes a "Skip to main
 * content" link and the landmarks: header (from AppBar), nav and main.
 *
 * `navFooter` is the person's own place, the same in every app of the suite:
 * Notifications, one item with one count for everything waiting for them. It
 * sits at the foot of the sidebar and the drawer, outside the scrolling list,
 * so it never moves. `navCount` repeats that count on the buttons that show a
 * hidden sidebar or open the drawer, so it stays in sight. Notifications have
 * no button in the app bar and no count on the app launcher.
 *
 * `navTop` heads the sidebar and the drawer in both layouts: a
 * ContainerSwitcher, and a search box under it if the app has one. It has its
 * own padding and rule and stays put while the list scrolls, so an app passes
 * the parts alone, with no wrapper.
 *
 * Two layouts: `header` (default) runs the app bar across the top with the
 * sidebar below it; `sidebar` runs the sidebar full height, topped by
 * `navHeader` (your brand), with the app bar over the content only.
 */
export function AppShell({
  banner, appBar, nav, navTop, navFooter, navCount, navCountLabel, navHeader, navTitle, navLabel = 'Main', navWidth = 240, layout = 'header',
  navOpen: navOpenProp, onNavOpenChange, navCollapsed: navCollapsedProp, onNavCollapsedChange, navKey, background, mainRef, mainLabel, embedded = false, children, className,
}: {
  /** Above everything, full width: a MarkingBanner, a system notice. */
  banner?: ReactNode
  /** Usually an <AppBar>. In layout "sidebar", hide it from lg with className="lg:hidden" if the sidebar carries the brand. */
  appBar?: ReactNode
  /** Sidebar content: a NavList, plus anything else (a search field, a footer). Wrapped in a <nav>. */
  nav?: ReactNode
  /**
   * Head of the sidebar and the drawer, in both layouts: a ContainerSwitcher,
   * then a search box if there is one. Padded, ruled off from the list and
   * outside its scroll. In layout "sidebar" it sits under navHeader.
   */
  navTop?: ReactNode
  /**
   * Foot of the sidebar and the drawer, outside the scrolling list: the
   * person's own items, the same in every app (a NavList with Notifications).
   * Shows even when `nav` is empty, so every app has it.
   */
  navFooter?: ReactNode
  /** Things waiting in the navigation (the Notifications count): drawn on Open navigation and Show navigation. Hidden at 0. */
  navCount?: number
  /** What navCount means, for screen readers: "3 waiting". Default "<n> waiting". */
  navCountLabel?: string
  /** Top of the sidebar in layout "sidebar" (the brand). */
  navHeader?: ReactNode
  /** The drawer's title. Defaults to navHeader, then navLabel. */
  navTitle?: ReactNode
  /** Accessible name of the nav landmark. */
  navLabel?: string
  /** Sidebar width in px. */
  navWidth?: number
  layout?: 'header' | 'sidebar'
  /** Drawer open state (controlled). */
  navOpen?: boolean
  onNavOpenChange?: (open: boolean) => void
  /**
   * A background behind the sidebar and the page body: brand identity or the
   * person's own choice (usePersonalBackground). The sidebar turns to glass
   * (surface-glass, blurred) and main is clear, so it shows; pages keep their
   * text on cards and bands, never on it. A page may draw its own over it.
   */
  background?: BackgroundSpec | null
  /** Sidebar hidden, from lg (controlled). Uncontrolled, it is remembered in localStorage. */
  navCollapsed?: boolean
  onNavCollapsedChange?: (collapsed: boolean) => void
  /** Anything that changes on navigation (the route). When it changes the drawer closes and main scrolls to the top. */
  navKey?: unknown
  /** The scrolling <main>, for your own scroll handling. */
  mainRef?: Ref<HTMLElement>
  /** Accessible name for main, when the page has no h1. */
  mainLabel?: string
  /**
   * A preview inside another page (docs, a design review): renders no
   * landmarks (header, nav, main) and no skip link, so the host page keeps
   * one of each. Never in a real app.
   */
  embedded?: boolean
  children: ReactNode
  className?: string
}) {
  const [ownOpen, setOwnOpen] = useState(false)
  const open = navOpenProp ?? ownOpen
  const setOpen = (o: boolean) => {
    if (navOpenProp === undefined) setOwnOpen(o)
    onNavOpenChange?.(o)
  }
  const [ownCollapsed, setOwnCollapsed] = useState(() => {
    try { return localStorage.getItem(NAV_COLLAPSED_KEY) === '1' } catch { return false }
  })
  const collapsed = navCollapsedProp ?? ownCollapsed
  const setCollapsed = (c: boolean) => {
    if (navCollapsedProp === undefined) {
      setOwnCollapsed(c)
      try { localStorage.setItem(NAV_COLLAPSED_KEY, c ? '1' : '0') } catch { /* private mode: not remembered */ }
    }
    onNavCollapsedChange?.(c)
  }
  const [wide, setWide] = useState(matchesLg)
  const setOpenRef = useRef(setOpen)
  setOpenRef.current = setOpen
  const main = useRef<HTMLElement | null>(null)
  const mainId = useId()

  // New page: close the drawer and start at the top.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    setOpenRef.current(false)
    main.current?.scrollTo({ top: 0 })
  }, [navKey])

  // Growing past lg turns the drawer into the sidebar: close it.
  useEffect(() => {
    const mq = window.matchMedia(LG)
    const onChange = () => {
      setWide(mq.matches)
      if (mq.matches) setOpenRef.current(false)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const hasNav = !!nav || !!navTop || !!navFooter
  const waiting = navCount && navCount > 0 ? navCount : undefined
  const waitingLabel = waiting ? navCountLabel ?? `${waiting} waiting` : undefined
  const ctx: ShellCtx = { hasNav, navCount: waiting, navCountLabel: waitingLabel, navOpen: open, openNav: () => setOpen(true), closeNav: () => setOpen(false), embedded, navCollapsed: collapsed, setNavCollapsed: setCollapsed, wide }
  const setMain = (el: HTMLElement | null) => {
    main.current = el
    if (typeof mainRef === 'function') mainRef(el)
    else if (mainRef) mainRef.current = el
  }

  const Nav = embedded ? 'div' : 'nav'
  const sidebar = hasNav && (
    <Nav aria-label={embedded ? undefined : navLabel} className="flex min-h-0 flex-1 flex-col">
      {navTop && <div data-nav-top="" className="flex shrink-0 flex-col gap-2 border-b border-line p-2">{navTop}</div>}
      <div className="min-h-0 flex-1 overflow-y-auto">{nav}</div>
      {navFooter && <div data-nav-footer="" className="shrink-0 border-t border-line">{navFooter}</div>}
    </Nav>
  )

  const skip = (
    <a
      href={`#${mainId}`}
      onClick={(e) => {
        // Hash routers own location.hash: move focus without touching it.
        e.preventDefault()
        main.current?.focus()
      }}
      className="sr-only z-(--layer-toast) rounded-sm bg-surface-3 px-3 py-2 text-xs font-medium text-fg shadow-elevation-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
    >
      Skip to main content
    </a>
  )

  const Main = embedded ? 'div' : 'main'
  const mainEl = (
    <Main
      ref={setMain}
      id={mainId}
      tabIndex={-1}
      aria-label={mainLabel}
      data-print="flow"
      data-app-background={background ? '' : undefined}
      className={clsx('min-h-0 min-w-0 flex-1 overflow-y-auto outline-none', !background && 'bg-surface-0')}
    >
      {children}
    </Main>
  )

  // Over a background the sidebar is glass: translucent enough to show it, opaque enough that its text passes over any image.
  const panel = background ? 'bg-surface-glass backdrop-blur-md' : 'bg-surface-nav'
  const behind = background ? <Background value={background} fade="top-right" /> : null

  // The sidebar's own control, at its foot: the app bar's left corner belongs
  // to the app launcher. Hidden, it leaves a slim strip with Show in the same place.
  const aside = (withHeader: boolean) =>
    hasNav && (collapsed ? (
      <div data-print="hide" className={clsx('hidden w-10 shrink-0 flex-col items-center justify-end border-r border-line pb-1.5 lg:flex', panel)}>
        <IconButton label={waitingLabel ? `Show navigation, ${waitingLabel}` : 'Show navigation'} icon={PanelLeftOpen} count={waiting} aria-expanded={false} onClick={() => setCollapsed(false)} />
      </div>
    ) : (
      <div
        style={{ width: navWidth }}
        data-print="hide"
        className={clsx('hidden shrink-0 flex-col border-r border-line lg:flex', panel)}
      >
        {withHeader && navHeader && <div className="flex h-bar shrink-0 items-center gap-2 border-b border-line px-3">{navHeader}</div>}
        {sidebar}
        <div className="flex shrink-0 justify-end border-t border-line px-1.5 py-1.5">
          <IconButton label="Hide navigation" icon={PanelLeftClose} aria-expanded onClick={() => setCollapsed(true)} />
        </div>
      </div>
    ))

  return (
    <Shell.Provider value={ctx}>
      <div data-print="flow" className={clsx('flex h-full min-h-0 flex-col', className)}>
        {!embedded && skip}
        {banner}
        {layout === 'header' ? (
          <>
            {appBar}
            <div data-print="flow" data-background-host={background ? '' : undefined} className="relative isolate flex min-h-0 flex-1 overflow-hidden">
              {behind}
              {aside(false)}
              {mainEl}
            </div>
          </>
        ) : (
          <div data-print="flow" data-background-host={background ? '' : undefined} className="relative isolate flex min-h-0 flex-1 overflow-hidden">
            {behind}
            {aside(true)}
            <div className="flex min-w-0 flex-1 flex-col">
              {appBar}
              {mainEl}
            </div>
          </div>
        )}
        {hasNav && (
          <Drawer open={open} onOpenChange={setOpen} title={navTitle ?? navHeader ?? navLabel} width={Math.max(256, navWidth)}>
            <div className="flex min-h-full flex-col">{sidebar}</div>
          </Drawer>
        )}
      </div>
    </Shell.Provider>
  )
}

/* ---- AppBar --------------------------------------------------------------- */

/** @deprecated Use LauncherApp: AppBar's switcher is the AppLauncher now. Same shape. */
export type AppSwitcherItem = LauncherApp

/** Room for a count on the last button (Button `count`), which hangs past it: at the bar's end it would push the page sideways. */
const COUNT_ROOM = 'has-[[data-count-badge]]:mr-2'

/**
 * The bar across the top of a product: menu button (below lg, inside an
 * AppShell with nav), logo and product name, an app switcher, your own
 * content (section links, search) and actions on the right (theme, user menu).
 * Renders a <header>.
 */
export function AppBar({ logo, product, productHref, apps, recent, links, children, actions, user, className }: {
  /** A mark before the name: <LogoMark />. */
  logo?: ReactNode
  /** Product name. */
  product: ReactNode
  /** Makes logo and name a home link. */
  productHref?: string
  /** The suite's apps: shows the 9-dot AppLauncher before the logo. */
  apps?: LauncherApp[]
  /** In the launcher, under the apps: recently opened things. */
  recent?: LauncherLink[]
  /** In the launcher, at the bottom: admin, help. */
  links?: LauncherLink[]
  /** Middle: section links, a search field. Hide what doesn't fit on phones. */
  children?: ReactNode
  /** Right side, before the user menu: icon buttons (theme, help). */
  actions?: ReactNode
  /** Right-most: the user menu (a Menu with theme, density, sign out). */
  user?: ReactNode
  className?: string
}) {
  const shell = useAppShell()
  const Header = shell?.embedded ? 'div' : 'header'
  const brand = (
    <>
      {logo}
      <Truncated><span className="truncate text-sm font-semibold tracking-tight text-fg">{product}</span></Truncated>
    </>
  )
  return (
    <Header data-print="hide" className={clsx('flex h-bar shrink-0 items-center gap-2 border-b border-line bg-surface-bar px-1.5 sm:px-2', className)}>
      {/* The app launcher is global: always the far left. */}
      {apps && apps.length > 0 && <AppLauncher apps={apps} recent={recent} links={links} />}
      {productHref ? (
        <a href={productHref} className="flex min-w-0 items-center gap-2 rounded-sm px-1">{brand}</a>
      ) : (
        <span className="flex min-w-0 items-center gap-2 px-1">{brand}</span>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-1">{children}</div>
      {actions && <div className={clsx('flex shrink-0 items-center gap-0.5', COUNT_ROOM)}>{actions}</div>}
      {user && <div className={clsx('flex shrink-0 items-center', COUNT_ROOM)}>{user}</div>}
      {/* Below lg the navigation is a drawer: its button is at the far right, away from the launcher. */}
      {shell?.hasNav && (
        <span className={clsx('lg:hidden', COUNT_ROOM)}>
          <IconButton label={shell.navCountLabel ? `Open navigation, ${shell.navCountLabel}` : 'Open navigation'} icon={MenuIcon} count={shell.navCount} onClick={shell.openNav} aria-expanded={shell.navOpen} />
        </span>
      )}
    </Header>
  )
}

/* ---- NavList -------------------------------------------------------------- */

export type NavItem = {
  label: ReactNode
  /** Stable key; defaults to the label when it's a string. */
  id?: string
  icon?: LucideIcon
  href?: string
  onSelect?: () => void
  /** The current page: highlighted and aria-current="page". */
  active?: boolean
  /** A count badge (things waiting). */
  count?: number
  /** What the count means, for screen readers: "3 awaiting approval". Default "<n> items". */
  countLabel?: string
  disabled?: boolean
  /** Nested items: makes this a group. */
  items?: NavItem[]
  /** Groups only. 'collapsible' (default) has a toggle; 'heading' is a fixed label over its items. */
  group?: 'collapsible' | 'heading'
  /** Collapsible groups: open at first. Default: open when an item inside is active. */
  defaultOpen?: boolean
}

const hasActive = (it: NavItem): boolean => !!it.active || !!it.items?.some(hasActive)
const keyOf = (it: NavItem, i: number) => it.id ?? (typeof it.label === 'string' ? it.label : String(i))

// At least a control high: a long label wraps, so a menu never cuts off where it leads.
const rowClass = 'flex min-h-control w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-xs'

/**
 * Side navigation: links (or actions) with icons, an active item, count
 * badges and nested groups. Put it in AppShell's `nav`; choosing an item
 * closes the drawer on small screens.
 */
export function NavList({ items, navigate, className }: {
  items: NavItem[]
  /**
   * The app's router. A plain left click on an item with an href calls
   * navigate(href) instead of loading the page; modified clicks still open
   * normally. Default: the NavigateProvider's, if any.
   */
  navigate?: NavigateFn
  className?: string
}) {
  const list = (
    <ul className={clsx('flex flex-col gap-0.5 p-2', className)}>
      {items.map((it, i) => <NavEntry key={keyOf(it, i)} item={it} depth={0} />)}
    </ul>
  )
  return navigate ? <NavigateProvider navigate={navigate}>{list}</NavigateProvider> : list
}

function NavEntry({ item, depth }: { item: NavItem; depth: number }) {
  const shell = useAppShell()
  const navigate = useNavigateFn()
  const id = useId()
  const [open, setOpen] = useState(item.defaultOpen ?? hasActive(item))
  const pad = depth > 0 ? { paddingLeft: `calc(0.5rem + ${depth * 1.25}rem)` } : undefined

  if (item.items) {
    const list = (
      <ul id={id} aria-labelledby={`${id}-label`} className="flex flex-col gap-0.5">
        {item.items.map((c, i) => <NavEntry key={keyOf(c, i)} item={c} depth={item.group === 'heading' ? depth : depth + 1} />)}
      </ul>
    )
    if (item.group === 'heading') {
      return (
        <li className="mt-2 first:mt-0">
          <div id={`${id}-label`} className="px-2 pb-0.5 text-2xs font-semibold tracking-wide text-fg-subtle uppercase" style={pad}>{item.label}</div>
          {list}
        </li>
      )
    }
    return (
      <li>
        <button
          type="button"
          id={`${id}-label`}
          aria-expanded={open}
          aria-controls={id}
          disabled={item.disabled}
          onClick={() => setOpen(!open)}
          style={pad}
          className={clsx(rowClass, 'text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-45')}
        >
          {item.icon && <item.icon size={14} aria-hidden />}
          <span className="min-w-0 flex-1 break-words">{item.label}</span>
          <ChevronRight size={12} aria-hidden className={clsx('shrink-0 text-fg-subtle transition-transform duration-(--duration-fast) motion-reduce:transition-none', open && 'rotate-90')} />
        </button>
        {open && <div className="mt-0.5">{list}</div>}
      </li>
    )
  }

  const content = (
    <>
      {item.icon && <item.icon size={14} aria-hidden className={item.active ? 'text-primary-text' : undefined} />}
      <span className="min-w-0 flex-1 break-words">{item.label}</span>
      {item.count !== undefined && item.count > 0 && (
        <>
          {/* On the selected row the tint would stack on surface-active and lose contrast: use the panel surface there (a checked pair). */}
          <CountBadge count={item.count} tone={item.active ? 'panel' : 'soft'} />
          <span className="sr-only">, {item.countLabel ?? `${item.count} items`}</span>
        </>
      )}
    </>
  )
  const cls = clsx(
    rowClass,
    item.active ? 'bg-surface-active font-medium text-fg' : 'text-fg-muted hover:bg-surface-hover hover:text-fg',
    item.disabled && 'pointer-events-none opacity-45',
  )
  const choose = () => {
    item.onSelect?.()
    shell?.closeNav()
  }
  return (
    <li>
      {item.href && !item.disabled ? (
        <a href={item.href} aria-current={item.active ? 'page' : undefined} onClick={routeClick(navigate, choose)} className={cls} style={pad}>{content}</a>
      ) : (
        <button type="button" aria-current={item.active ? 'page' : undefined} disabled={item.disabled} onClick={choose} className={cls} style={pad}>{content}</button>
      )}
    </li>
  )
}
