import { Truncated } from './Tooltip'
import { createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent, type MouseEvent, type ReactElement, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Menu as BaseMenu } from '@base-ui/react/menu'
import { Popover as BasePopover } from '@base-ui/react/popover'
import { Select as BaseSelect } from '@base-ui/react/select'
import { Combobox as BaseCombobox } from '@base-ui/react/combobox'
import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import { CSPProvider } from '@base-ui/react/csp-provider'
import { Check, ChevronDown, ChevronRight, X, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { usePortalContainer } from './portal'
import { TEXT, type ActionIntent } from './intent'
import { routeClick, useNavigateFn } from './navigate'
import { Button } from './Button'
import { SubmitFormContext } from './submitForm'
import { openFocus } from './fieldFocus'
import { useUnloadPrompt } from './unloadPrompt'
import { Field, TextArea, fieldBox, type ControlSize } from './Input'
import { Kbd } from './Tag'
import { RadioGroup } from './Toggles'

/** The shared overlay surface: popovers, menus, selects. */
const overlay = clsx(
  'rounded-md bg-surface-3 text-fg shadow-elevation-3 outline-none',
  'origin-[var(--transform-origin)] transition-[opacity,scale] duration-(--duration-base)',
  'data-starting-style:scale-[0.98] data-starting-style:opacity-0 data-ending-style:scale-[0.98] data-ending-style:opacity-0',
)

/** One row in a menu or select list. */
const item = clsx(
  'flex h-control cursor-default items-center gap-2 rounded-sm px-2 text-xs outline-none select-none',
  'data-highlighted:bg-primary data-highlighted:text-primary-fg',
  'data-disabled:pointer-events-none data-disabled:opacity-45',
)

type Side = 'top' | 'bottom' | 'left' | 'right'
type Align = 'start' | 'center' | 'end'

/* ---- Popover ----------------------------------------------------------- */

const POPOVER_WIDTH = { xs: 'w-xs', sm: 'w-sm', md: 'w-md', lg: 'w-lg' } as const

/** Rich, interactive content anchored to a trigger (filters, pickers, details). */
export function Popover({ trigger, children, side = 'bottom', align = 'start', label, width, className, ...rest }: Omit<ComponentProps<typeof BasePopover.Root>, 'children'> & {
  trigger: ReactElement<Record<string, unknown>>
  children: ReactNode
  /** Accessible name of the popup (a dialog): what it holds, e.g. "Apps". */
  label?: string
  side?: Side
  align?: Align
  /** Popup width: xs 20rem, sm 24rem, md 28rem, lg 32rem. Never wider than the room on screen. Default: its content. */
  width?: 'xs' | 'sm' | 'md' | 'lg'
  className?: string
}) {
  return (
    <BasePopover.Root {...rest}>
      <BasePopover.Trigger render={trigger} />
      <BasePopover.Portal container={usePortalContainer()}>
        <BasePopover.Positioner side={side} align={align} sideOffset={4} className="z-(--layer-popover)">
          <BasePopover.Popup aria-label={label} className={clsx(overlay, 'p-2', width && [POPOVER_WIDTH[width], 'max-w-(--available-width)'], className)}>{children}</BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  )
}

/* ---- Menu -------------------------------------------------------------- */

/**
 * Actions on something. Compose with MenuItem, MenuSeparator, MenuLabel,
 * MenuCheckboxItem and Submenu. `trigger` is usually a Button.
 */
export function Menu({ trigger, children, side = 'bottom', align = 'start', ...rest }: Omit<ComponentProps<typeof BaseMenu.Root>, 'children'> & {
  trigger: ReactElement<Record<string, unknown>>
  children: ReactNode
  side?: Side
  align?: Align
}) {
  return (
    <BaseMenu.Root {...rest}>
      <BaseMenu.Trigger render={trigger} />
      <MenuPopup side={side} align={align}>{children}</MenuPopup>
    </BaseMenu.Root>
  )
}

function MenuPopup({ children, side, align, sideOffset = 4 }: { children: ReactNode; side?: Side; align?: Align; sideOffset?: number }) {
  return (
    <BaseMenu.Portal container={usePortalContainer()}>
      <BaseMenu.Positioner side={side} align={align} sideOffset={sideOffset} className="z-(--layer-popover)">
        <BaseMenu.Popup className={clsx(overlay, 'min-w-44 max-h-(--available-height) overflow-y-auto p-1')}>{children}</BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  )
}

/**
 * A Menu opened at a point instead of from a trigger: right-click, or
 * Shift+F10 / the ContextMenu key for what has focus. You open it (with the
 * point) and say what is under it; items that don't apply are left out.
 */
export function ContextMenu({ open, onOpenChange, at, label, children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Viewport point (clientX, clientY) the menu opens at. */
  at: { x: number; y: number } | null
  /** Accessible name: what the actions are on ("Actions for Rectangle 3"). */
  label: string
  children: ReactNode
}) {
  const x = at?.x ?? 0, y = at?.y ?? 0
  const anchor = useMemo(() => ({ getBoundingClientRect: () => ({ x, y, left: x, top: y, right: x, bottom: y, width: 0, height: 0, toJSON: () => null }) as DOMRect }), [x, y])
  return (
    <BaseMenu.Root open={open && !!at} onOpenChange={(o) => onOpenChange(o)}>
      <BaseMenu.Portal container={usePortalContainer()}>
        <BaseMenu.Positioner anchor={anchor} side="bottom" align="start" sideOffset={2} collisionPadding={8} className="z-(--layer-popover)">
          <BaseMenu.Popup aria-label={label} className={clsx(overlay, 'min-w-52 max-h-(--available-height) overflow-y-auto p-1')}>{children}</BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  )
}

/**
 * One thing in a Menu. With `href` it is a real link to another page
 * ("Your account" in the user menu): it shows its address, opens in a new tab
 * with a modified click, and a plain click or Enter goes through the app's
 * router (NavigateProvider). Without `href` it runs onClick.
 */
export function MenuItem({ icon: Icon, shortcut, intent = 'none', href, children, onClick, disabled, nativeButton, ...rest }: Omit<ComponentProps<typeof BaseMenu.Item>, 'className'> & {
  icon?: LucideIcon
  shortcut?: string
  intent?: ActionIntent
  /** The page this item goes to: the item is then a link. A disabled item stays a plain item. */
  href?: string
}) {
  const navigate = useNavigateFn()
  const className = clsx(item, intent !== 'none' && TEXT[intent])
  const body = (
    <>
      <span className="flex w-3.5 shrink-0 justify-center">{Icon && <Icon size={14} aria-hidden />}</span>
      <Truncated><span className="flex-1 truncate">{children}</span></Truncated>
      {shortcut && <span className="font-mono text-2xs text-fg-muted in-data-highlighted:text-primary-fg">{shortcut}</span>}
    </>
  )
  if (href && !disabled) {
    return (
      <BaseMenu.LinkItem
        closeOnClick
        {...(rest as Omit<ComponentProps<typeof BaseMenu.LinkItem>, 'className'>)}
        className={className}
        href={href}
        onClick={routeClick(navigate, onClick as ((e: MouseEvent<HTMLAnchorElement>) => void) | undefined)}
      >
        {body}
      </BaseMenu.LinkItem>
    )
  }
  return <BaseMenu.Item className={className} onClick={onClick} disabled={disabled} nativeButton={nativeButton} {...rest}>{body}</BaseMenu.Item>
}

export function MenuCheckboxItem({ children, ...rest }: Omit<ComponentProps<typeof BaseMenu.CheckboxItem>, 'className'>) {
  return (
    <BaseMenu.CheckboxItem className={item} {...rest}>
      <span className="flex w-3.5 shrink-0 justify-center">
        <BaseMenu.CheckboxItemIndicator><Check size={13} /></BaseMenu.CheckboxItemIndicator>
      </span>
      <Truncated><span className="flex-1 truncate">{children}</span></Truncated>
    </BaseMenu.CheckboxItem>
  )
}

/** Pick one of a few options from a menu (a setting, a sort order). Shows a dot on the chosen one. */
export function MenuRadioGroup<V extends string>({ value, onValueChange, children }: {
  value: V
  onValueChange: (value: V) => void
  children: ReactNode
}) {
  return (
    <BaseMenu.RadioGroup value={value} onValueChange={(v) => onValueChange(v as V)}>
      {children}
    </BaseMenu.RadioGroup>
  )
}

export function MenuRadioItem({ children, ...rest }: Omit<ComponentProps<typeof BaseMenu.RadioItem>, 'className'>) {
  return (
    <BaseMenu.RadioItem className={item} {...rest}>
      <span className="flex w-3.5 shrink-0 justify-center">
        <BaseMenu.RadioItemIndicator><span className="block size-1.5 rounded-full bg-current" /></BaseMenu.RadioItemIndicator>
      </span>
      <Truncated><span className="flex-1 truncate">{children}</span></Truncated>
    </BaseMenu.RadioItem>
  )
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="mx-1 my-1 h-px bg-line" />
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2 pt-1.5 pb-1 text-2xs font-semibold tracking-wide text-fg-subtle uppercase">{children}</div>
}

export function Submenu({ label, icon: Icon, children }: { label: ReactNode; icon?: LucideIcon; children: ReactNode }) {
  return (
    <BaseMenu.SubmenuRoot>
      <BaseMenu.SubmenuTrigger className={clsx(item, 'data-popup-open:bg-surface-hover')}>
        <span className="flex w-3.5 shrink-0 justify-center">{Icon && <Icon size={14} aria-hidden />}</span>
        <Truncated><span className="flex-1 truncate">{label}</span></Truncated>
        <ChevronRight size={13} className="opacity-70" />
      </BaseMenu.SubmenuTrigger>
      <MenuPopup side="right" align="start" sideOffset={2}>{children}</MenuPopup>
    </BaseMenu.SubmenuRoot>
  )
}

/* ---- Select ------------------------------------------------------------ */

export type SelectItem<V> = { value: V; label: string; icon?: LucideIcon; disabled?: boolean }

/**
 * Rough width of a label in average characters: wide letters count more, thin ones less. Only
 * used to pick which label sizes a Select (see selectSizer), so it needs to rank, not measure.
 */
const labelWidth = (s: string) => {
  let w = 0
  for (const ch of s) w += /[MWmw@%]/.test(ch) ? 1.5 : /[A-Z0-9]/.test(ch) ? 1.2 : /[il.,:;'|!\s]/.test(ch) ? 0.5 : 1
  return w
}

/**
 * The text a Select is as wide as: its widest label or placeholder. A Select keeps one width
 * whatever is chosen, so the row, table column or dialog it sits in never jumps when the value
 * changes (CAT, 20 Dec 2026: a dialog grew when a long option was picked).
 */
const selectSizer = (labels: string[]) => labels.reduce((a, b) => (labelWidth(b) > labelWidth(a) ? b : a), '')

/**
 * Pick one value from a short list. For long or searchable lists, use a Combobox. It is as wide
 * as its widest option (or as its container makes it, with `className="w-full"`), never as wide
 * as the current value, so choosing doesn't move anything around it; a value wider than the room
 * it has is cut with an ellipsis.
 */
export function Select<V>({ items, value, onValueChange, placeholder = 'Select…', size = 'md', label, className, disabled }: {
  items: SelectItem<V>[]
  value: V | null
  onValueChange: (value: V) => void
  placeholder?: string
  size?: ControlSize
  /** Accessible name when there's no visible <Field> label. */
  label?: string
  className?: string
  disabled?: boolean
}) {
  const h = { sm: 'h-control-sm text-2xs', md: 'h-control text-xs', lg: 'h-control-lg text-sm' }[size]
  const sizer = useMemo(() => selectSizer([placeholder, ...items.map((it) => it.label)]), [items, placeholder])
  return (
    <BaseSelect.Root
      items={items}
      value={value}
      onValueChange={(v) => v !== null && onValueChange(v as V)}
      disabled={disabled}
    >
      <BaseSelect.Trigger
        aria-label={label}
        className={clsx('flex max-w-full min-w-32 items-center gap-2 px-2 text-left', h, fieldBox, openFocus, 'hover:bg-surface-hover data-disabled:pointer-events-none data-disabled:opacity-50', className)}
      >
        {/*
          The value and an invisible copy of the widest label share one grid cell, so the trigger
          is as wide as the widest label whatever is chosen. The copy is CSS generated content:
          it is not in the page's text or the accessibility tree.
        */}
        <span
          data-select-sizer={sizer}
          className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] after:invisible after:col-start-1 after:row-start-1 after:h-0 after:overflow-hidden after:whitespace-pre after:content-[attr(data-select-sizer)]"
        >
          <Truncated><BaseSelect.Value className="col-start-1 row-start-1 truncate data-placeholder:text-fg-subtle" placeholder={placeholder} /></Truncated>
        </span>
        <BaseSelect.Icon className="text-fg-subtle"><ChevronDown size={13} /></BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal container={usePortalContainer()}>
        {/*
          Strict CSP (FB-054): Base UI's popup renders a <style> (hiding the scrollbar when
          aligned to the trigger), which React hoists into <head> with no nonce, so a policy
          blocks it and logs a violation. We never align to the trigger, so that rule is never
          used: leave the element out.
        */}
        <CSPProvider disableStyleElements>
          <BaseSelect.Positioner sideOffset={4} alignItemWithTrigger={false} className="z-(--layer-popover)">
            <BaseSelect.Popup className={clsx(overlay, 'min-w-[var(--anchor-width)] max-h-(--available-height) overflow-y-auto p-1')}>
              <BaseSelect.List>
                {items.map((it) => (
                  <BaseSelect.Item key={String(it.value)} value={it.value} label={it.label} disabled={it.disabled} className={item}>
                    <span className="flex w-3.5 shrink-0 justify-center">
                      <BaseSelect.ItemIndicator><Check size={13} /></BaseSelect.ItemIndicator>
                    </span>
                    {it.icon && <it.icon size={14} aria-hidden />}
                    <Truncated><BaseSelect.ItemText className="flex-1 truncate">{it.label}</BaseSelect.ItemText></Truncated>
                  </BaseSelect.Item>
                ))}
              </BaseSelect.List>
            </BaseSelect.Popup>
          </BaseSelect.Positioner>
        </CSPProvider>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  )
}

/* ---- Combobox ------------------------------------------------------------ */

export type ComboboxItem = {
  value: string
  label: string
  /** Short words at the right of the row (a code, a place). Matched by the filter. */
  description?: string
  /** A second line under the label: what tells two similar items apart (a role, a team). */
  detail?: string
  icon?: LucideIcon
  /** Kept in the list but can't be picked. Say why in disabledReason. */
  disabled?: boolean
  /** Why it can't be picked ("Already on the project"). Shown as its second line. */
  disabledReason?: string
}

/**
 * Pick one value from a long list by typing: references to assets, pages,
 * people. Matches the label, description and detail; shows the first `limit`
 * matches. Clearable unless `required`.
 *
 * For a list too long to send to the browser, pass `onSearch`: it gets each
 * query, the app fetches the matches and passes them back as `items`
 * (Noodle then doesn't filter them again), with `loading` while it waits.
 */
export function Combobox({ items, value, onValueChange, placeholder = 'Search…', label, required, limit = 50, className, invalid, disabled, onSearch, loading, emptyText }: {
  items: ComboboxItem[]
  value: string | null
  onValueChange: (value: string | null) => void
  placeholder?: string
  /** Accessible name when there's no visible <Field> label. */
  label?: string
  required?: boolean
  limit?: number
  className?: string
  invalid?: boolean
  disabled?: boolean
  /** Search on the server: called with each query; pass the matches back as items. */
  onSearch?: (query: string) => void
  /** The matches for the current query are on their way. */
  loading?: boolean
  /** What the list says when nothing matches. Default "No matches." */
  emptyText?: string
}) {
  // Keep the chosen item while a server search replaces items with matches that leave it out.
  const [chosen, setChosen] = useState<ComboboxItem | null>(null)
  const selected = items.find((it) => it.value === value) ?? (chosen?.value === value ? chosen : null)
  return (
    <BaseCombobox.Root
      items={items}
      value={selected}
      onValueChange={(it) => {
        if (!it && required) return
        if (it?.disabled) return
        setChosen(it)
        onValueChange(it ? it.value : null)
      }}
      onInputValueChange={onSearch ? (q) => onSearch(q) : undefined}
      itemToStringLabel={(it) => it.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      filter={onSearch ? null : (it, q) => !q || comboboxText(it).includes(q.toLowerCase())}
      limit={limit}
      disabled={disabled}
      autoHighlight
    >
      <div className={clsx('flex h-control items-center gap-1 pr-1 pl-2 text-xs', fieldBox, className)}>
        <BaseCombobox.Input aria-label={label} aria-invalid={invalid || undefined} aria-busy={loading || undefined} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle disabled:cursor-not-allowed" />
        {!required && !disabled && selected && (
          <BaseCombobox.Clear aria-label={`Clear${label ? ` ${label.toLowerCase()}` : ''}`} className="flex size-5 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus">
            <X size={12} aria-hidden />
          </BaseCombobox.Clear>
        )}
        {!disabled && (
          <BaseCombobox.Trigger aria-label="Show options" className="flex size-5 items-center justify-center rounded-sm text-fg-subtle hover:bg-surface-hover">
            <ChevronDown size={13} aria-hidden />
          </BaseCombobox.Trigger>
        )}
      </div>
      <ComboboxPopup loading={loading} emptyText={emptyText} />
    </BaseCombobox.Root>
  )
}

/** The list under a Combobox or a MultiSelect: one row per item, or why there are none. Inside Noodle only. */
export function ComboboxPopup({ loading, emptyText }: { loading?: boolean; emptyText?: string }) {
  return (
    <BaseCombobox.Portal container={usePortalContainer()}>
      <BaseCombobox.Positioner sideOffset={4} className="z-(--layer-popover)">
        <BaseCombobox.Popup aria-busy={loading || undefined} className={clsx(overlay, 'max-h-80 w-[var(--anchor-width)] min-w-64 overflow-y-auto p-1')}>
          {loading
            ? <div role="status" className="px-2 py-1.5 text-xs text-fg-muted">Searching…</div>
            : <BaseCombobox.Empty className="px-2 py-1.5 text-xs text-fg-muted empty:hidden">{emptyText ?? 'No matches.'}</BaseCombobox.Empty>}
          <BaseCombobox.List>
            {(it: ComboboxItem) => {
              const second = it.disabled && it.disabledReason ? it.disabledReason : it.detail
              return (
                <BaseCombobox.Item key={it.value} value={it} disabled={it.disabled} className={clsx(second ? item.replace('h-control', 'min-h-control') : item, second && 'items-start py-1', it.disabled && 'text-fg-muted data-disabled:opacity-100 data-highlighted:bg-surface-hover data-highlighted:text-fg-muted')}>
                  <span className={clsx('flex w-3.5 shrink-0 justify-center', second && 'pt-0.5')}>
                    <BaseCombobox.ItemIndicator><Check size={13} /></BaseCombobox.ItemIndicator>
                  </span>
                  {it.icon && <it.icon size={14} aria-hidden className={clsx('shrink-0', second && 'mt-0.5')} />}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <Truncated><span className="truncate">{it.label}</span></Truncated>
                    {second && <Truncated><span data-combobox-detail className={clsx('truncate text-2xs text-fg-muted', !it.disabled && 'in-data-highlighted:text-primary-fg')}>{second}</span></Truncated>}
                  </span>
                  {it.description && <Truncated><span className="shrink-0 truncate text-2xs text-fg-muted in-data-highlighted:text-primary-fg">{it.description}</span></Truncated>}
                </BaseCombobox.Item>
              )
            }}
          </BaseCombobox.List>
        </BaseCombobox.Popup>
      </BaseCombobox.Positioner>
    </BaseCombobox.Portal>
  )
}

/** The words a query is matched against. */
export const comboboxText = (it: ComboboxItem) => `${it.label} ${it.description ?? ''} ${it.detail ?? ''}`.toLowerCase()

/* ---- Dialog ------------------------------------------------------------ */

const backdrop = 'fixed inset-0 z-(--layer-backdrop) bg-backdrop transition-opacity duration-(--duration-base) data-starting-style:opacity-0 data-ending-style:opacity-0'
const dialogPopup = clsx(
  // Pinned by its top edge, not centred: when what it holds grows (a field shown, an error, a
  // longer answer) it grows downwards and nothing the person is looking at moves. Its width is
  // fixed (`width`), never sized to its content.
  'fixed top-[max(2rem,10vh)] left-1/2 z-(--layer-modal) flex max-h-[calc(100vh-max(2rem,10vh)-2rem)] w-[min(calc(100vw-2rem),var(--dialog-width))] -translate-x-1/2 flex-col rounded-md bg-surface-3 text-fg shadow-elevation-3 outline-none',
  'transition-[opacity,scale] duration-(--duration-base) data-starting-style:scale-[0.98] data-starting-style:opacity-0 data-ending-style:scale-[0.98] data-ending-style:opacity-0',
)

/** The footer of the Dialog around this content; undefined outside a Dialog, null until it is drawn. */
const DialogFooterContext = createContext<HTMLElement | null | undefined>(undefined)

/**
 * A dialog's buttons, written inside the body and drawn in the footer: for a
 * form that loads its choices first, or one step of several, where the state
 * the buttons need lives in the body. A submit Button in it submits the form
 * it was written in. Outside a Dialog it is a right-aligned row, so the same
 * form works on a page.
 */
export function DialogActions({ children }: {
  /** Cancel first, the primary action last, as in `footer`. */
  children: ReactNode
}) {
  const footer = useContext(DialogFooterContext)
  const here = useRef<HTMLSpanElement>(null)
  const uid = useId()
  const [form, setForm] = useState<string>()
  useLayoutEffect(() => {
    const el = here.current?.closest('form')
    // getAttribute: a field named "id" hides the form's own id property.
    if (el && !el.getAttribute('id')) el.setAttribute('id', `${uid}-form`)
    setForm(el?.getAttribute('id') ?? undefined)
  }, [uid])
  if (footer === undefined) return <div className="flex items-center justify-end gap-2">{children}</div>
  return (
    <>
      <span ref={here} hidden />
      {footer && createPortal(<SubmitFormContext.Provider value={form}>{children}</SubmitFormContext.Provider>, footer)}
    </>
  )
}

/**
 * Where focus goes when a dialog closes: back to what had it when the dialog opened. Read while
 * rendering, before a field inside with autoFocus takes it, which would leave the focus nowhere.
 * True (Base UI's own choice) when that element has gone, such as an item of a closed menu.
 */
function useFocusBack(open: boolean | undefined): () => HTMLElement | true {
  const opener = useRef<Element | null>(null)
  const was = useRef(false)
  if (open && !was.current && typeof document !== 'undefined') opener.current = document.activeElement
  was.current = !!open
  return () => (opener.current instanceof HTMLElement && opener.current.isConnected && opener.current !== document.body ? opener.current : true)
}

/** Fields whose text is an answer: not a search, and not a tick, a file or a list's own box. */
const holdsAnswer = (el: EventTarget) =>
  (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !/^(search|checkbox|radio|file|hidden|range|submit|button)$/.test(el.type)))
  && !el.closest('[role="combobox"],[role="search"]')

/**
 * Modal for a focused task: a form, a review. Title and footer are fixed;
 * the body scrolls. Escape, the backdrop and the close button dismiss it.
 *
 * Once something is typed in it, those three ask first ("Leave without
 * saving?"), and so does the browser on reload: a slip of the hand never loses
 * an answer. The dialog's own buttons (Cancel, Save) close it at once, through
 * the app setting `open`.
 */
export function Dialog({ open: openProp, onOpenChange, trigger, title, icon: Icon, children, footer, width = 480, closeAnyway = false }: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: ReactElement<Record<string, unknown>>
  title: ReactNode
  icon?: LucideIcon
  children: ReactNode
  /** The buttons. When their state lives in the body, leave this out and use DialogActions there. */
  footer?: ReactNode
  width?: number
  /** Close without asking even when something was typed: for text that isn't kept, such as a filter or a try-out. */
  closeAnyway?: boolean
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [own, setOwn] = useState(false)
  const open = openProp ?? own
  const setOpen = (o: boolean) => { setOwn(o); onOpenChange?.(o) }
  const back = useFocusBack(open)
  // typed: an answer would be lost. leaving: a footer button was pressed since, so a page change is the save's own.
  const [typed, setTyped] = useState(false)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => { if (!open) { setTyped(false); setLeaving(false) } }, [open])
  useUnloadPrompt(open && typed && !closeAnyway && !leaving)
  const [asking, setAsking] = useState(false)
  const onType = (e: FormEvent<HTMLElement>) => {
    // Typing in another dialog opened from this one reaches here through React; it isn't in this body.
    if (!e.currentTarget.contains(e.target as Node) || !holdsAnswer(e.target)) return
    setTyped(true)
    setLeaving(false)
  }
  return (
    <BaseDialog.Root open={open} onOpenChange={(o) => { if (!o && typed && !closeAnyway) setAsking(true); else setOpen(o) }}>
      {trigger && <BaseDialog.Trigger render={trigger} />}
      <BaseDialog.Portal container={usePortalContainer()}>
        <BaseDialog.Backdrop className={backdrop} />
        <BaseDialog.Popup
          finalFocus={back}
          className={dialogPopup}
          style={{ ['--dialog-width' as string]: `${width}px` }}
          onClickCapture={(e) => { if (slot?.contains(e.target as Node)) setLeaving(true) }}
        >
          <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3">
            {Icon && <Icon size={15} aria-hidden className="text-fg-muted" />}
            <Truncated><BaseDialog.Title className="flex-1 truncate text-sm font-semibold">{title}</BaseDialog.Title></Truncated>
            <BaseDialog.Close render={<Button variant="minimal" size="sm" icon={X} aria-label="Close" />} />
          </div>
          {/*
            Long unbroken text (a URL, a host, an id, a key) wraps instead of pushing the dialog
            wider than its width; tables and code blocks scroll sideways inside themselves (Table
            and CodeBlock do).
          */}
          <div onChange={onType} className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3 [overflow-wrap:anywhere]"><DialogFooterContext.Provider value={slot}>{children}</DialogFooterContext.Provider></div>
          {/* Always there for DialogActions to draw into; takes no room while it holds nothing. */}
          <div ref={setSlot} className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-3 py-2 empty:hidden">{footer}</div>
          <ConfirmDialog
            open={asking}
            onOpenChange={setAsking}
            title="Leave without saving?"
            description="You haven't saved what you typed. If you leave now, it will be lost."
            confirmLabel="Leave without saving"
            intent="danger"
            onConfirm={() => { setAsking(false); setOpen(false) }}
          />
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}

/**
 * A panel that slides in from the edge: navigation on small screens, or a
 * side task that shouldn't hide the page. Focus is trapped inside; Escape or
 * the backdrop closes it.
 */
export function Drawer({ open, onOpenChange, side = 'left', title, children, width = 288, modal = true }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  side?: 'left' | 'right'
  /** Accessible name; shown in the drawer's header. */
  title: ReactNode
  children: ReactNode
  width?: number
  /**
   * false: no backdrop and no focus trap; the page stays usable beside it and
   * clicking the page does not close it (Escape and Close do). For help or
   * reference read while working.
   */
  modal?: boolean
}) {
  const back = useFocusBack(open)
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange} modal={modal} disablePointerDismissal={!modal}>
      <BaseDialog.Portal container={usePortalContainer()}>
        {modal && <BaseDialog.Backdrop className={backdrop} />}
        <BaseDialog.Popup
          finalFocus={back}
          style={{ ['--drawer-width' as string]: `${width}px` }}
          className={clsx(
            'fixed inset-y-0 z-(--layer-modal) flex w-[min(calc(100vw-3rem),var(--drawer-width))] flex-col bg-surface-1 text-fg shadow-elevation-3 outline-none',
            'transition-transform duration-(--duration-slow) ease-(--ease-standard)',
            side === 'left'
              ? 'left-0 border-r border-line data-starting-style:-translate-x-full data-ending-style:-translate-x-full'
              : 'right-0 border-l border-line data-starting-style:translate-x-full data-ending-style:translate-x-full',
          )}
        >
          <div className="flex h-bar shrink-0 items-center gap-2 border-b border-line pr-1.5 pl-3">
            <Truncated><BaseDialog.Title className="flex-1 truncate text-sm font-semibold">{title}</BaseDialog.Title></Truncated>
            <BaseDialog.Close aria-label="Close" className="flex size-control items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg">
              <X size={14} />
            </BaseDialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}

/** What ConfirmDialog asks for when the action needs a reason (an audited restart, a restore). */
export type ConfirmReason = {
  /** The field's label. Default "Reason". */
  label?: string
  /** Help under the field: where it goes ("Kept in the audit log"). */
  description?: string
  /** Default true. False adds "(optional)" to the label and lets it be left empty. */
  required?: boolean
  /** Fewest characters, spaces at the ends not counted. Default 1. Not used with `options`. */
  minLength?: number
  /** A fixed set to pick one from, as radio buttons, instead of typed words. `onConfirm` gets the value. */
  options?: readonly { value: string; label: string }[]
}

/**
 * Confirmation before an action that changes the real world (a write-back,
 * a dispatch, a delete). It can't be dismissed by clicking outside. Say
 * exactly what will happen in `description`, and name the action on the
 * confirm button ("Reroute 12 shipments", not "OK"). When the action is
 * audited, `reason` asks why and passes the words to `onConfirm`.
 */
export function ConfirmDialog({ open, onOpenChange, trigger, title, description, children, reason, confirmLabel, intent = 'primary', loading, onConfirm }: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: ReactElement<Record<string, unknown>>
  title: ReactNode
  description: ReactNode
  /** Extra detail below the description: a summary of what will change. */
  children?: ReactNode
  /**
   * Ask why, below the children: `true` for a required "Reason", or its label, help and shortest
   * length. The confirm button stays live; pressing it with no reason shows the error on the field.
   */
  reason?: true | ConfirmReason
  confirmLabel: string
  intent?: 'primary' | 'warning' | 'danger'
  loading?: boolean
  /** Runs the action, with the reason (trimmed; '' when none was asked for or given). It doesn't close the dialog. */
  onConfirm: (reason: string) => void
}) {
  const back = useFocusBack(open)
  return (
    // While the action runs, the dialog can't be dismissed: the user waits for the result.
    <AlertDialog.Root open={open} onOpenChange={(o) => { if (!loading || o) onOpenChange?.(o) }}>
      {trigger && <AlertDialog.Trigger render={trigger} />}
      <AlertDialog.Portal container={usePortalContainer()}>
        <AlertDialog.Backdrop className={backdrop} />
        <AlertDialog.Popup finalFocus={back} className={dialogPopup} style={{ ['--dialog-width' as string]: '420px' }}>
          <ConfirmBody {...{ title, description, children, reason, confirmLabel, intent, loading, onConfirm }} />
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

/** Mounted only while the dialog is open, so a reason typed and cancelled is gone next time. */
function ConfirmBody({ title, description, children, reason, confirmLabel, intent, loading, onConfirm }: Pick<
  ComponentProps<typeof ConfirmDialog>, 'title' | 'description' | 'children' | 'reason' | 'confirmLabel' | 'intent' | 'loading' | 'onConfirm'
>) {
  const box = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState('')
  // Errors show from the first press on, then follow the typing.
  const [tried, setTried] = useState(false)
  const radios = useRef<HTMLDivElement>(null)
  const errorId = useId()
  const { label = 'Reason', description: help, required = true, minLength = 1, options } = reason === true || !reason ? {} : reason
  const given = options ? text : text.trim()
  const problem = !reason || (options ? !!given : given.length >= minLength) || (!given && !required)
    ? undefined
    : given ? `Say a little more: at least ${minLength} characters.` : `${label} is required.`

  const confirm = () => {
    setTried(true)
    if (problem) (options ? radios.current?.querySelector<HTMLElement>('[role=radio]') : box.current)?.focus()
    else onConfirm(given)
  }
  return (
    <>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 [overflow-wrap:anywhere]">
        <AlertDialog.Title className="text-md font-semibold">{title}</AlertDialog.Title>
        <AlertDialog.Description className="mt-1.5 text-fg-muted">{description}</AlertDialog.Description>
        {children && <div className="mt-3">{children}</div>}
        {reason && options && (
          <div className="mt-3 flex flex-col gap-1.5">
            <RadioGroup
              ref={radios}
              label={required ? label : `${label} (optional)`}
              description={help}
              items={options}
              value={text}
              onValueChange={(v) => setText(String(v))}
              readOnly={loading}
              aria-required={required || undefined}
              aria-invalid={(tried && !!problem) || undefined}
              aria-describedby={tried && problem ? errorId : undefined}
            />
            {tried && problem && <p id={errorId} role="alert" className="m-0 text-2xs text-danger-text">{problem}</p>}
          </div>
        )}
        {reason && !options && (
          <Field className="mt-3" label={required ? label : `${label} (optional)`} description={help} error={tried ? problem : undefined}>
            <TextArea ref={box} value={text} onChange={(e) => setText(e.target.value)} readOnly={loading} aria-required={required || undefined} />
          </Field>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-4 py-2.5">
        <AlertDialog.Close render={<Button variant="secondary" disabled={loading}>Cancel</Button>} />
        <Button intent={intent} loading={loading} onClick={confirm}>{confirmLabel}</Button>
      </div>
    </>
  )
}

/* ---- Tabs -------------------------------------------------------------- */

/** Switch between views of the same thing. Tabs line up with the panel header height. */
/** Which ends of a sideways-scrolling row have more beyond them. */
function useMoreBeyond() {
  const [row, setRow] = useState<HTMLElement | null>(null)
  const [more, setMore] = useState({ left: false, right: false })
  useLayoutEffect(() => {
    if (!row) return
    const look = () => {
      const left = row.scrollLeft > 1
      const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 1
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }))
    }
    look()
    row.addEventListener('scroll', look, { passive: true })
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(look)
    sizes?.observe(row)
    return () => { row.removeEventListener('scroll', look); sizes?.disconnect() }
  }, [row])
  return [setRow, more] as const
}

export function Tabs<V extends string>({ tabs, value, onValueChange, children, className }: {
  tabs: { value: V; label: ReactNode; icon?: LucideIcon; count?: number }[]
  value: V
  onValueChange: (v: V) => void
  /** Tab panels: use <TabPanel value=…>. */
  children?: ReactNode
  className?: string
}) {
  const [row, more] = useMoreBeyond()
  // The row fades out where there are more tabs, so a tab cut by the edge reads as "scroll", not as a broken word.
  const fade = more.left || more.right
    ? `linear-gradient(to right, ${more.left ? 'transparent, black 3rem' : 'black'}, ${more.right ? 'black calc(100% - 3rem), transparent' : 'black'})`
    : undefined
  return (
    <BaseTabs.Root value={value} onValueChange={(v) => onValueChange(v as V)} className={clsx('flex min-h-0 flex-col', className)}>
      {/* The row scrolls sideways when the tabs don't fit, without a visible scrollbar. */}
      <BaseTabs.List ref={row} data-more={fade && [more.left && 'left', more.right && 'right'].filter(Boolean).join(' ')} style={fade ? { maskImage: fade, WebkitMaskImage: fade } : undefined} className="relative flex h-header shrink-0 items-stretch gap-3 overflow-x-auto overflow-y-hidden border-b border-line px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => (
          <BaseTabs.Tab
            key={t.value}
            value={t.value}
            className="flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap rounded-sm text-fg-muted select-none focus-visible:outline-offset-2 hover:text-fg focus-visible:text-fg data-active:text-fg aria-selected:text-fg"
          >
            {t.icon && <t.icon size={13} aria-hidden />}
            {t.label}
            {t.count !== undefined && <Kbd className="border-none">{t.count.toLocaleString()}</Kbd>}
          </BaseTabs.Tab>
        ))}
        <BaseTabs.Indicator className="absolute bottom-[-1px] left-[var(--active-tab-left)] h-0.5 w-[var(--active-tab-width)] bg-primary transition-[left,width] duration-(--duration-base)" />
      </BaseTabs.List>
      {children}
    </BaseTabs.Root>
  )
}

export function TabPanel({ value, children, className }: { value: string; children: ReactNode; className?: string }) {
  return <BaseTabs.Panel value={value} className={clsx('min-h-0 flex-1 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus', className)}>{children}</BaseTabs.Panel>
}
