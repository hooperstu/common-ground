/**
 * Saved views (FB-027 4): a named set of a list's search, filters, sort and
 * columns, kept by the app through callbacks. Collection and SourceCollection
 * take them with `savedViews`; `SavedViews` is the control both use, for a
 * list of your own.
 *
 *   [View: Weekly loads (edited) ▾]  [Save view]
 *     All tables · Weekly loads · Stale marts (Shared, by Sam Ode)
 *     Save changes · Save as new view… · Rename… · Shared · Open by default · Delete view
 *
 * Noodle never stores a view. Saving, renaming, sharing and making a view the
 * default call `onSave` with the whole view; `onDelete` removes one (the toast
 * offers Undo, which saves it again). A view someone else saved (`owner`) can
 * be opened and copied, never changed.
 */
import { Truncated } from '../Tooltip'
import { useState } from 'react'
import { Bookmark, BookmarkPlus, ChevronDown, Pencil, Save, Star, Trash2, Users } from 'lucide-react'
import { Button } from '../Button'
import { Field, TextInput } from '../Input'
import { Dialog, Menu, MenuCheckboxItem, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator } from '../Overlays'
import { Checkbox } from '../Toggles'
import { useToast } from '../Toast'
import type { SourceSort } from '../data/source'

/** What a view holds: the parts of a list's state it restores. Left out means the list's own default. */
export type ViewState = {
  /** Search text. */
  search?: string
  /** Field key → chosen values. */
  filters?: Record<string, string[]>
  /** Active quick filters, by id (Collection). */
  quick?: string[]
  /** Compartments ticked (SourceCollection). Empty: every compartment the person may open. */
  compartments?: string[]
  sort?: SourceSort | null
  /** The columns shown, in order, by field key. Left out: the list's default columns. */
  columns?: string[]
}

/** A named view, as the app stores it. */
export type SavedView = ViewState & {
  id: string
  name: string
  /** Shared with everyone who can open this list. */
  shared?: boolean
  /** Opened when the list opens. At most one view is the default. */
  default?: boolean
  /** Who saved it, when it isn't this person: it can be opened and copied, not changed. */
  owner?: string
}

/** The views a list offers and how it stores them. */
export type SavedViewsConfig = {
  views: SavedView[]
  /** Store a new view or a changed one (same id): save, rename, share. */
  onSave: (view: SavedView) => void
  /** Remove a view. The toast's Undo calls onSave with it again. */
  onDelete: (id: string) => void
  /** Make a view the one the list opens with (null: none). Without it, "Open by default" isn't offered. */
  onDefault?: (id: string | null) => void
  /** Controlled: the open view's id (null: none). Without it the list keeps it, starting with the default view. */
  active?: string | null
  onActiveChange?: (id: string | null) => void
}

export type SavedViewsProps = {
  /** The records' plural, lower case ("tables"): the no-view choice reads "All tables". */
  plural: string
  views: SavedView[]
  /** The open view's id; null, or an id no longer in views, for none. */
  active: string | null
  /** The list's state now: what "Save" stores, and how "edited" is told. */
  current: ViewState
  /** Open a view (apply its state), or none (null: the list's defaults). */
  onSelect: (view: SavedView | null) => void
  onSave: (view: SavedView) => void
  onDelete: (id: string) => void
  onDefault?: (id: string | null) => void
  className?: string
}

const sortedList = (xs: string[] | undefined) => [...(xs ?? [])].sort()
/** A view's state in one canonical shape: empty parts dropped, sets sorted, so two states compare as text. */
function canonical(s: ViewState) {
  return JSON.stringify({
    search: s.search?.trim() || '',
    filters: Object.entries(s.filters ?? {}).filter(([, v]) => v.length).map(([k, v]) => [k, sortedList(v)]).sort(([a], [b]) => String(a).localeCompare(String(b))),
    quick: sortedList(s.quick),
    compartments: sortedList(s.compartments),
    sort: s.sort ? { key: s.sort.key, desc: !!s.sort.desc } : null,
    columns: s.columns ?? null,
  })
}

/** Does the list's state match this view? (Search is trimmed; order of chosen values doesn't count; column order does.) */
export function viewMatches(view: ViewState, state: ViewState): boolean {
  return canonical(view) === canonical(state)
}

/** The view a list opens with: the one marked default, if any. */
export const defaultView = (views: SavedView[] | undefined): SavedView | undefined => views?.find((v) => v.default)

/** Just the state parts of a view. */
export const viewState = (v: ViewState): ViewState => ({ search: v.search, filters: v.filters, quick: v.quick, compartments: v.compartments, sort: v.sort, columns: v.columns })

let made = 0
const newId = () => `view-${Date.now().toString(36)}-${(made += 1)}`

/**
 * The saved-views control: a menu of views with save, save as new, rename,
 * share, open by default and delete. Shows "(edited)" and a Save view button
 * when the list has moved away from the open view.
 */
export function SavedViews({ plural, views, active, current, onSelect, onSave, onDelete, onDefault, className }: SavedViewsProps) {
  const toast = useToast()
  const open = views.find((v) => v.id === active) ?? null
  const edited = open ? !viewMatches(open, current) : false
  const mine = !!open && !open.owner
  const [naming, setNaming] = useState<null | { mode: 'new' | 'rename'; name: string; shared: boolean; makeDefault: boolean; error?: string }>(null)

  const saveChanges = () => {
    if (!open) return
    onSave({ ...open, ...viewState(current) })
    toast({ title: `View “${open.name}” saved`, intent: 'success' })
  }
  const submitName = () => {
    if (!naming) return
    const name = naming.name.trim()
    if (!name) return setNaming({ ...naming, error: 'Give the view a name.' })
    const clash = views.find((v) => v.name.trim().toLowerCase() === name.toLowerCase() && !(naming.mode === 'rename' && v.id === open?.id))
    if (clash) return setNaming({ ...naming, error: `There is already a view called “${clash.name}”.` })
    if (naming.mode === 'rename' && open) {
      onSave({ ...open, name })
      toast({ title: `View renamed to “${name}”`, intent: 'success' })
    } else {
      const view: SavedView = { id: newId(), name, ...viewState(current), shared: naming.shared || undefined }
      onSave(view)
      if (naming.makeDefault) onDefault?.(view.id)
      onSelect(view)
      toast({ title: `View “${name}” saved`, intent: 'success' })
    }
    setNaming(null)
  }
  const remove = () => {
    if (!open) return
    const gone = open
    onDelete(gone.id)
    toast({ title: `View “${gone.name}” deleted`, action: { label: 'Undo', onClick: () => onSave(gone) } })
  }

  const label = open ? `View: ${open.name}${edited ? ' (edited)' : ''}` : `View: All ${plural}`
  return (
    <div className={className ?? 'flex items-center gap-1'} data-print="hide">
      <Menu
        trigger={
          <Button size="sm" variant="secondary" icon={Bookmark} rightIcon={ChevronDown} active={!!open} aria-label={`Saved views. ${label}`}>
            <Truncated><span className="max-w-48 truncate">{open ? open.name : `All ${plural}`}</span></Truncated>
            {edited && <span className="font-normal text-fg-muted">(edited)</span>}
          </Button>
        }
      >
        <MenuLabel>Saved views</MenuLabel>
        <MenuRadioGroup value={open?.id ?? '__all__'} onValueChange={(id) => onSelect(id === '__all__' ? null : views.find((v) => v.id === id) ?? null)}>
          <MenuRadioItem value="__all__" closeOnClick>All {plural}</MenuRadioItem>
          {views.map((v) => (
            <MenuRadioItem key={v.id} value={v.id} closeOnClick>
              <span className="flex w-full items-center gap-2">
                <Truncated><span className="truncate">{v.name}</span></Truncated>
                {v.default && <span className="inline-flex items-center gap-0.5 text-fg-muted"><Star size={11} aria-hidden />Default</span>}
                {v.shared && <span className="inline-flex items-center gap-0.5 text-fg-muted"><Users size={11} aria-hidden />Shared</span>}
                {v.owner && <span className="text-fg-muted">by {v.owner}</span>}
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        {open && mine && edited && <MenuItem icon={Save} onClick={saveChanges}>Save changes to “{open.name}”</MenuItem>}
        <MenuItem icon={BookmarkPlus} onClick={() => setNaming({ mode: 'new', name: '', shared: false, makeDefault: false })}>Save as new view…</MenuItem>
        {open && mine && (
          <>
            <MenuItem icon={Pencil} onClick={() => setNaming({ mode: 'rename', name: open.name, shared: !!open.shared, makeDefault: !!open.default })}>Rename…</MenuItem>
            <MenuCheckboxItem closeOnClick checked={!!open.shared} onCheckedChange={(on) => { onSave({ ...open, shared: on || undefined }); toast({ title: on ? `“${open.name}” is shared` : `“${open.name}” is no longer shared`, intent: 'success' }) }}>Shared with everyone who can open this list</MenuCheckboxItem>
          </>
        )}
        {open && onDefault && (
          <MenuCheckboxItem closeOnClick checked={!!open.default} onCheckedChange={(on) => onDefault(on ? open.id : null)}>Open by default</MenuCheckboxItem>
        )}
        {open && mine && (
          <>
            <MenuSeparator />
            <MenuItem icon={Trash2} intent="danger" onClick={remove}>Delete view</MenuItem>
          </>
        )}
      </Menu>
      {open && mine && edited && <Button size="sm" variant="secondary" icon={Save} onClick={saveChanges}>Save view</Button>}
      <Dialog
        open={!!naming}
        onOpenChange={(o) => !o && setNaming(null)}
        title={naming?.mode === 'rename' ? 'Rename view' : 'Save as new view'}
        icon={naming?.mode === 'rename' ? Pencil : BookmarkPlus}
        width={400}
        footer={
          <>
            <Button variant="secondary" onClick={() => setNaming(null)}>Cancel</Button>
            <Button intent="primary" onClick={submitName}>{naming?.mode === 'rename' ? 'Rename view' : 'Save view'}</Button>
          </>
        }
      >
        {naming && (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); submitName() }}>
            <Field label="Name" error={naming.error} description={naming.mode === 'new' ? 'Saves the search, filters, sort and columns as they are now.' : undefined}>
              <TextInput autoFocus value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value, error: undefined })} />
            </Field>
            {naming.mode === 'new' && (
              <>
                <Checkbox checked={naming.shared} onCheckedChange={(c) => setNaming({ ...naming, shared: !!c })}>Share with everyone who can open this list</Checkbox>
                {onDefault && <Checkbox checked={naming.makeDefault} onCheckedChange={(c) => setNaming({ ...naming, makeDefault: !!c })}>Open this view by default</Checkbox>}
              </>
            )}
            <button type="submit" hidden />
          </form>
        )}
      </Dialog>
    </div>
  )
}

/**
 * A list's saved-view state: which view is open (controlled by the config's
 * `active`, else kept here, starting with the default view), and the
 * SavedViews element's props.
 */
export function useSavedViews(config: SavedViewsConfig | undefined) {
  const [own, setOwn] = useState<string | null>(() => defaultView(config?.views)?.id ?? null)
  const active = config?.active !== undefined ? config.active : own
  const setActive = (id: string | null) => (config?.onActiveChange ? config.onActiveChange(id) : setOwn(id))
  /** The view the list should open with (to seed its own state). */
  const initial = config ? (config.views.find((v) => v.id === active) ?? undefined) : undefined
  return { active, setActive, initial }
}
