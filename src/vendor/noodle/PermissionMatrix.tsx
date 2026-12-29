import { useId, type ReactNode } from 'react'
import { Bot, Check, Globe, Lock, Minus, User, Users, type LucideIcon } from 'lucide-react'
import clsx from 'clsx'
import { Checkbox } from './Toggles'
import { Link } from './Link'
import { Tooltip } from './Tooltip'

/** Who permissions are granted to: a row of the matrix. */
export type PermissionSubject = {
  id: string
  /** Plain text: "Analysts", "A. Patel", "dbt service account". */
  label: string
  description?: string
  /** Picks the row icon. Default 'group'. */
  kind?: 'group' | 'person' | 'everyone' | 'service'
  /** The subject's own page ("/admin/people/42"): the row's name becomes a Link to it. */
  href?: string
}

/** What can be granted: a column of the matrix. */
export type PermissionDef = {
  id: string
  /** Plain text: "View", "Edit". */
  label: string
  description?: string
  /** Ids this permission includes: edit implies ['comment']. Followed transitively. */
  implies?: string[]
}

/** Subject id → the permission ids granted to it. */
export type PermissionValue = Record<string, string[]>

export type PermissionMatrixProps = {
  subjects: PermissionSubject[]
  permissions: PermissionDef[]
  value: PermissionValue
  /** Called with the next, already-normalised value. Leave out for a read-only view. */
  onChange?: (next: PermissionValue) => void
  /** Why a cell can't change, or undefined if it can. Shown as a tooltip and to screen readers. */
  locked?: (subjectId: string, permissionId: string) => string | undefined
  /**
   * Whether a cell differs from what is saved, while changes are collected for
   * one save (UnsavedChangesBar). A changed cell is marked and its name says
   * "not saved". Leave out when every change applies at once.
   */
  changed?: (subjectId: string, permissionId: string) => boolean
  /** Names the table ("Who can do what in Data platform"). Shown above it. */
  caption: string
  /** The row's one-line summary. Default: "Can edit", "Can view and comment", "No access". */
  summary?: (granted: PermissionDef[], subject: PermissionSubject) => ReactNode
  className?: string
}

const KIND_ICON: Record<NonNullable<PermissionSubject['kind']>, LucideIcon> = {
  group: Users,
  person: User,
  everyone: Globe,
  service: Bot,
}

/** Every permission id that `id` includes, transitively (not `id` itself). Cycles are safe. */
function closureOf(id: string, byId: Map<string, PermissionDef>) {
  const out = new Set<string>()
  const stack = [...(byId.get(id)?.implies ?? [])]
  while (stack.length) {
    const next = stack.pop()!
    if (next === id || out.has(next)) continue
    out.add(next)
    stack.push(...(byId.get(next)?.implies ?? []))
  }
  return out
}

function closures(permissions: PermissionDef[]) {
  const byId = new Map(permissions.map((p) => [p.id, p]))
  return new Map(permissions.map((p) => [p.id, closureOf(p.id, byId)]))
}

/**
 * Close a permission value under `implies`: every subject that holds a
 * permission also holds everything it includes. Ids not in `permissions` are
 * dropped, and each subject's ids come back in `permissions` order. Pure.
 */
export function normalizePermissions(value: PermissionValue, permissions: PermissionDef[]): PermissionValue {
  const inc = closures(permissions)
  const out: PermissionValue = {}
  for (const [subject, ids] of Object.entries(value)) {
    const held = new Set<string>()
    for (const id of ids) {
      if (!inc.has(id)) continue
      held.add(id)
      for (const implied of inc.get(id)!) held.add(implied)
    }
    out[subject] = permissions.filter((p) => held.has(p.id)).map((p) => p.id)
  }
  return out
}

/** The granted permissions not already included in another granted one: what the row "can" do at most. */
function topmost(held: Set<string>, permissions: PermissionDef[], inc: Map<string, Set<string>>) {
  return permissions.filter((p) => held.has(p.id) && ![...held].some((q) => q !== p.id && inc.get(q)?.has(p.id) && !inc.get(p.id)?.has(q)))
}

function list(words: string[]) {
  if (words.length <= 1) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

const defaultSummary = (top: PermissionDef[]) => (top.length ? `Can ${list(top.map((p) => p.label.toLowerCase()))}` : 'No access')

/**
 * Who can do what: subjects as rows, permissions as columns, a checkbox in
 * each cell. Permissions can include others (`implies`): granting Edit grants
 * View, revoking View revokes Edit, and an included permission shows ticked
 * and fixed with "Included in Edit". Without `onChange` it's a read-only view
 * of ticks and dashes. Scrolls sideways inside its own box when narrow.
 */
export function PermissionMatrix({ subjects, permissions, value, onChange, locked, changed, caption, summary, className }: PermissionMatrixProps) {
  const uid = useId()
  const inc = closures(permissions)
  const normal = normalizePermissions(value, permissions)
  const readOnly = !onChange
  const label = (id: string) => permissions.find((p) => p.id === id)?.label ?? id

  const set = (subjectId: string, permissionId: string, on: boolean) => {
    if (!onChange) return
    const held = new Set(normal[subjectId] ?? [])
    if (on) {
      held.add(permissionId)
    } else {
      held.delete(permissionId)
      // Anything that includes this permission goes too, so the value stays consistent.
      for (const [id, implied] of inc) if (implied.has(permissionId)) held.delete(id)
    }
    onChange(normalizePermissions({ ...normal, [subjectId]: [...held] }, permissions))
  }

  return (
    <div className={clsx('flex min-w-0 flex-col gap-1.5', className)}>
      <div id={`${uid}-caption`} className="text-xs font-semibold text-fg">{caption}</div>
      <div
        role="region"
        aria-labelledby={`${uid}-caption`}
        tabIndex={0}
        // A focused cell scrolls clear of the names, which stay on the left (2.4.11).
        className="max-w-full scroll-pl-72 overflow-x-auto overscroll-x-contain rounded-md border border-line bg-surface-1 focus-visible:outline-offset-1"
      >
        <table aria-labelledby={`${uid}-caption`} className="w-full border-collapse text-left text-xs">
          <thead className="bg-surface-2 text-2xs text-fg-muted">
            <tr>
              <th scope="col" className="sticky left-0 z-(--layer-sticky) bg-surface-2 px-3 py-2 font-medium">
                Who
              </th>
              {permissions.map((p) => (
                <th key={p.id} scope="col" className="min-w-20 px-3 py-2 text-center align-bottom font-medium">
                  <span className="block text-xs text-fg">{p.label}</span>
                  {p.description && <span className="mx-auto mt-0.5 block max-w-36 font-normal text-fg-muted">{p.description}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => {
              const held = new Set(normal[s.id] ?? [])
              const top = topmost(held, permissions, inc)
              const Icon = KIND_ICON[s.kind ?? 'group']
              return (
                <tr key={s.id} className="border-t border-line">
                  <th scope="row" className="sticky left-0 z-(--layer-sticky) bg-surface-1 px-3 py-2 text-left align-middle font-normal">
                    <span className="flex min-w-36 max-w-64 items-start gap-2">
                      <Icon size={14} aria-hidden className="mt-0.5 shrink-0 text-fg-muted" />
                      <span className="min-w-0">
                        {s.href ? (
                          <Link href={s.href} className="block font-medium">{s.label}</Link>
                        ) : (
                          <span className="block font-medium text-fg">{s.label}</span>
                        )}
                        {s.description && <span className="block text-2xs text-fg-muted">{s.description}</span>}
                        <span className="block text-2xs text-fg-muted">{(summary ?? defaultSummary)(top, s)}</span>
                      </span>
                    </span>
                  </th>
                  {permissions.map((p) => {
                    const on = held.has(p.id)
                    // Included: held because a held permission includes it. Name the broadest one.
                    const by = on ? top.find((q) => q.id !== p.id && inc.get(q.id)?.has(p.id)) : undefined
                    const lockedReason = locked?.(s.id, p.id)
                    const reason = lockedReason ?? (by ? `Included in ${by.label}` : undefined)
                    const dirty = changed?.(s.id, p.id) ?? false
                    const name = `${p.label} for ${s.label}${dirty ? ', not saved' : ''}`
                    const noteId = `${uid}-${s.id}-${p.id}-note`
                    return (
                      <td key={p.id} data-changed={dirty || undefined} className={clsx('px-3 py-2 text-center align-middle', dirty && 'bg-warning-soft')}>
                        <span className="inline-flex items-center justify-center gap-1">
                          {readOnly ? (
                            <ReadOnlyCell on={on} name={name} reason={reason} by={by ? label(by.id) : undefined} />
                          ) : reason ? (
                            <Tooltip content={reason}>
                              <Checkbox
                                aria-label={name}
                                aria-describedby={noteId}
                                checked={on}
                                readOnly
                                className="has-[[data-readonly]]:opacity-50"
                              />
                            </Tooltip>
                          ) : (
                            <Checkbox aria-label={name} checked={on} onCheckedChange={(next) => set(s.id, p.id, next)} />
                          )}
                          {!readOnly && reason && <span id={noteId} className="sr-only">{reason}</span>}
                          {lockedReason && <Lock size={11} aria-hidden className="text-fg-muted" />}
                          {dirty && <span aria-hidden className="size-2 shrink-0 rounded-full bg-warning" />}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ReadOnlyCell({ on, name, reason, by }: { on: boolean; name: string; reason?: string; by?: string }) {
  const text = on ? (by ? `${name}: included in ${by}` : `${name}: granted`) : `${name}: not granted`
  const icon = on
    ? <Check size={14} strokeWidth={2.5} aria-hidden className="text-fg" />
    : <Minus size={14} aria-hidden className="text-fg-muted" />
  return (
    <>
      {reason && reason !== `Included in ${by}` ? (
        <Tooltip content={reason}>
          <span tabIndex={0} className="inline-flex rounded-sm focus-visible:outline-offset-1">
            {icon}
            <span className="sr-only">{text}. {reason}</span>
          </span>
        </Tooltip>
      ) : (
        <span className="inline-flex">
          {icon}
          <span className="sr-only">{text}</span>
        </span>
      )}
    </>
  )
}
