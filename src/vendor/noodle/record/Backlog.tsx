/**
 * Backlog: records in ranked sections (sprints and the backlog, releases,
 * this week / next week). Drag a row to rank it or move it to another
 * section; or tick rows and move them together; or use a row's Move menu
 * from the keyboard. Every move goes through `onMove`, which returns an undo
 * (offered in a toast) or `{ error }`, like any record change.
 */
import { Truncated } from '../Tooltip'
import { useState, type DragEvent, type ReactNode } from 'react'
import { ArrowDownToLine, ArrowRightLeft, ArrowUpToLine, ChevronRight, GripVertical } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from '../Button'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../Overlays'
import { Checkbox } from '../Toggles'
import { useToast } from '../Toast'
import { FieldIcon, FieldValue, isEmpty } from './fields'
import type { ChangeResult, FieldDef, RecordSchema } from './types'

export type BacklogSection<R> = {
  /** Passed to onMove: a sprint id, 'backlog'. */
  id: string
  title: ReactNode
  /** Plain name for menus and messages ("Sprint 25"). Default: title when it is text. */
  name?: string
  /** A tag after the title: Active. */
  badge?: ReactNode
  /** Under the title: dates, goal. */
  meta?: ReactNode
  /** Right of the title: points, capacity. */
  summary?: ReactNode
  /** Buttons on the header: Start sprint, Complete sprint. */
  actions?: ReactNode
  /** In rank order. */
  records: R[]
  /** Shown when empty. Default "Drag issues here to plan them." */
  empty?: string
  /** Start collapsed. */
  collapsed?: boolean
  /** False: rows can't be moved in (a closed sprint). Default true. */
  accepts?: boolean
}

export type BacklogProps<R> = {
  schema: RecordSchema<R>
  sections: BacklogSection<R>[]
  /**
   * Move records (ids) into a section, above `before` (a record id) or at its
   * end (null). Return an undo or { error }.
   */
  onMove: (ids: string[], section: string, before: string | null) => ChangeResult
  /** Accessible name for the whole backlog. */
  label: string
  className?: string
}

const textOf = (n: ReactNode) => (typeof n === 'string' || typeof n === 'number' ? String(n) : '')

/** Fields shown on a row: the schema's card fields that read in a word or two. */
const rowFields = <R,>(schema: RecordSchema<R>) => schema.fields.filter((f) => f.card && f.card !== 'icon' && ['option', 'person', 'number', 'date'].includes(f.kind))

export function Backlog<R>({ schema, sections, onMove, label, className }: BacklogProps<R>) {
  const toast = useToast()
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [dragging, setDragging] = useState<string[] | null>(null)
  const [over, setOver] = useState<{ section: string; before: string | null } | null>(null)
  const [closed, setClosed] = useState<Set<string>>(() => new Set(sections.filter((s) => s.collapsed).map((s) => s.id)))
  const fields = rowFields(schema)
  const icons = schema.fields.filter((f) => f.card === 'icon')
  const nameOf = (s: BacklogSection<R>) => s.name ?? textOf(s.title)
  const word = (n: number) => (n === 1 ? schema.name.toLowerCase() : schema.plural.toLowerCase())

  const move = (ids: string[], section: BacklogSection<R>, before: string | null) => {
    const res = onMove(ids, section.id, before)
    if (res && typeof res === 'object' && 'error' in res) {
      toast({ title: 'Not moved', description: res.error, intent: 'danger' })
      return
    }
    setTicked(new Set())
    const where = sections.find((s) => s.records.some((r) => schema.id(r) === ids[0]))
    const same = where?.id === section.id
    toast({
      title: same ? `Ranked ${ids.length} ${word(ids.length)}` : `Moved ${ids.length} ${word(ids.length)} to ${nameOf(section)}`,
      intent: 'success',
      action: typeof res === 'function' ? { label: 'Undo', onClick: res } : undefined,
    })
  }

  const drop = (section: BacklogSection<R>, before: string | null) => (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setOver(null)
    if (!dragging || section.accepts === false) return
    if (before && dragging.includes(before)) return setDragging(null)
    move(dragging, section, before)
    setDragging(null)
  }
  const dragOver = (section: BacklogSection<R>, before: string | null) => (e: DragEvent) => {
    if (!dragging || section.accepts === false) return
    e.preventDefault()
    e.stopPropagation()
    if (over?.section !== section.id || over.before !== before) setOver({ section: section.id, before })
  }

  const all = sections.flatMap((s) => s.records.map((r) => schema.id(r)))
  const tickedIds = all.filter((id) => ticked.has(id))
  const targets = sections.filter((s) => s.accepts !== false)

  return (
    <div role="region" aria-label={label} className={clsx('flex flex-col gap-3', className)}>
      {tickedIds.length > 0 && (
        <div role="toolbar" aria-label="Selected" className="sticky top-0 z-(--layer-sticky) flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-2 px-3 py-2 text-xs">
          <span data-numeric className="font-medium text-fg">{tickedIds.length} selected</span>
          <Menu trigger={<Button size="sm" variant="secondary" icon={ArrowRightLeft}>Move to…</Button>}>
            <MenuLabel>Move {tickedIds.length} {word(tickedIds.length)} to</MenuLabel>
            {targets.map((s) => <MenuItem key={s.id} onClick={() => move(tickedIds, s, null)}>{nameOf(s)}</MenuItem>)}
          </Menu>
          <Button size="sm" variant="minimal" onClick={() => setTicked(new Set())}>Clear</Button>
        </div>
      )}
      {sections.map((section) => {
        const open = !closed.has(section.id)
        const headingId = `backlog-${section.id}`
        const count = section.records.length
        return (
          <section
            key={section.id}
            aria-labelledby={headingId}
            onDragOver={dragOver(section, null)}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o?.section === section.id ? null : o))
            }}
            onDrop={drop(section, null)}
            className={clsx('rounded-md border bg-surface-1', over?.section === section.id && over.before === null ? 'border-primary' : 'border-line')}
          >
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-2 py-2">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`${headingId}-rows`}
                onClick={() => setClosed((c) => {
                  const n = new Set(c)
                  if (open) n.add(section.id)
                  else n.delete(section.id)
                  return n
                })}
                className="flex min-w-0 items-center gap-1.5 rounded-sm px-1 py-0.5 text-left hover:bg-surface-hover"
              >
                <ChevronRight size={14} aria-hidden className={clsx('shrink-0 text-fg-muted transition-transform duration-(--duration-fast) motion-reduce:transition-none', open && 'rotate-90')} />
                <Truncated><h2 id={headingId} className="truncate text-sm font-semibold text-fg">{section.title}</h2></Truncated>
              </button>
              {section.badge}
              <span data-numeric className="text-2xs text-fg-muted">{count} {word(count)}</span>
              {section.summary && <span className="text-2xs text-fg-muted">{section.summary}</span>}
              <span className="flex-1" />
              {section.actions && <span className="flex flex-wrap items-center gap-1.5">{section.actions}</span>}
              {section.meta && <div className="w-full pl-7 text-2xs text-fg-muted">{section.meta}</div>}
            </header>
            {open && (
              <ol id={`${headingId}-rows`} aria-label={nameOf(section) || undefined} className="border-t border-line">
                {section.records.map((r, i) => {
                  const id = schema.id(r)
                  const code = schema.code?.(r) ?? id
                  const others = targets.filter((t) => t.id !== section.id)
                  return (
                    <li
                      key={id}
                      data-row=""
                      onDragOver={dragOver(section, id)}
                      onDrop={drop(section, id)}
                      onClick={(e) => {
                        // The whole row opens the record; its controls keep their own jobs.
                        const href = schema.href?.(r)
                        if (!href || (e.target as HTMLElement).closest('a, button, input, label, [role="checkbox"], [role="menuitem"], [draggable="true"]')) return
                        location.hash = href.replace(/^#/, '')
                      }}
                      className={clsx(
                        'relative flex cursor-default items-center gap-2 border-b border-line px-2 py-1.5 text-xs last:border-b-0 hover:bg-surface-hover',
                        dragging?.includes(id) && 'opacity-50',
                        over?.section === section.id && over.before === id && 'before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-primary',
                        ticked.has(id) && 'bg-surface-active',
                      )}
                    >
                      <span
                        draggable
                        title="Drag to move"
                        onDragStart={(e) => {
                          setDragging(ticked.has(id) ? tickedIds : [id])
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', code)
                          const row = e.currentTarget.closest('li')
                          if (row) e.dataTransfer.setDragImage(row, 16, 16)
                        }}
                        onDragEnd={() => {
                          setDragging(null)
                          setOver(null)
                        }}
                        className="flex shrink-0 cursor-grab self-stretch items-center text-fg-subtle hover:text-fg active:cursor-grabbing"
                      >
                        <GripVertical size={13} aria-hidden />
                      </span>
                      <Checkbox
                        aria-label={`Select ${code}`}
                        checked={ticked.has(id)}
                        onCheckedChange={(c) => setTicked((t) => {
                          const n = new Set(t)
                          if (c) n.add(id)
                          else n.delete(id)
                          return n
                        })}
                      />
                      <a href={schema.href?.(r)} className="flex min-w-0 flex-1 items-baseline gap-2 text-fg hover:underline">
                        {icons.filter((f) => !isEmpty(f as FieldDef<never>, f.value(r))).map((f) => <span key={f.key} className="inline-flex shrink-0 self-center"><FieldIcon field={f as FieldDef<never>} value={f.value(r)} /></span>)}
                        {schema.code && <span className="shrink-0 font-mono text-2xs text-primary-text">{code}</span>}
                        <Truncated><span className="truncate">{String(schema.title.value(r))}</span></Truncated>
                      </a>
                      <span className="hidden shrink-0 items-center gap-3 text-2xs text-fg-muted sm:flex">
                        {fields.filter((f) => !isEmpty(f as FieldDef<never>, f.value(r))).map((f) => (
                          <span key={f.key} className="inline-flex items-center"><span className="sr-only">{f.label}: </span><FieldValue field={f as FieldDef<never>} value={f.value(r)} compact /></span>
                        ))}
                      </span>
                      <Menu align="end" trigger={<IconButton size="sm" icon={ArrowRightLeft} label={`Move ${code}`} />}>
                        <MenuItem icon={ArrowUpToLine} disabled={i === 0} onClick={() => move([id], section, section.records[0] ? schema.id(section.records[0]) : null)}>Top of {nameOf(section)}</MenuItem>
                        <MenuItem icon={ArrowDownToLine} disabled={i === section.records.length - 1} onClick={() => move([id], section, null)}>Bottom of {nameOf(section)}</MenuItem>
                        {others.length > 0 && <MenuSeparator />}
                        {others.length > 0 && <MenuLabel>Move to</MenuLabel>}
                        {others.map((t) => <MenuItem key={t.id} onClick={() => move([id], t, null)}>{nameOf(t)}</MenuItem>)}
                      </Menu>
                    </li>
                  )
                })}
                {section.records.length === 0 && <li className="px-3 py-4 text-center text-2xs text-fg-subtle">{section.empty ?? `Drag ${schema.plural.toLowerCase()} here to plan them.`}</li>}
              </ol>
            )}
          </section>
        )
      })}
    </div>
  )
}
