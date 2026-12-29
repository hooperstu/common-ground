import { useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { ChartColumn, Database, RotateCcw } from 'lucide-react'
import clsx from 'clsx'
import { Button } from './Button'
import { Callout, NonIdealState } from './Callout'
import { CodeEditor, type CodeLanguage, type CodeTokenizer } from './CodeEditor'
import { Field } from './Input'
import { Combobox, ConfirmDialog, Select } from './Overlays'
import { Tag } from './Tag'
import { SegmentedControl } from './ToggleGroup'

/** One choice a kind of visual asks for: its categories, its values, what to colour by. */
export type VisualPart = {
  /** The key in the value's `fields` ("x"). */
  key: string
  /** The words on the control ("Categories"). */
  label: string
  /** `field` and `measure` take one column, `fields` and `measures` several. */
  kind: 'field' | 'fields' | 'measure' | 'measures'
  /** Which columns fit. */
  types: 'number' | 'category' | 'any'
  required?: boolean
}

/** A kind of visual on offer, with the parts it needs. */
export type VisualKind = {
  /** A report kit node type, or your own id. */
  id: string
  label: string
  parts: VisualPart[]
}

export type VisualColumn = {
  name: string
  /** What people read. Default: the name. */
  label?: string
  /** `integer`, `number` and `decimal` count as numbers, `date` and `datetime` as dates; anything else is text. */
  type: string
}

/** A table people can chart: a mart, a saved query. */
export type VisualDataset = {
  id: string
  label: string
  /** What tells it apart: the lake or schema it is in. Searched too. */
  group?: string
  /** A second line: how fresh it is, who looks after it. */
  detail?: string
  columns: VisualColumn[]
}

export type VisualValue = {
  /** The chosen kind's id. */
  visual: string
  /** The chosen table's id, or null before there is one. */
  dataset: string | null
  /** Column names by part key: one name, or a list for `fields` and `measures`. */
  fields: Record<string, string | string[]>
  /** The code, once somebody has edited it by hand. Absent while the choices write it. */
  code?: string
}

export type VisualBuilderProps = {
  /** Names the whole control ("Cell 3, visual"). */
  label: string
  visuals: VisualKind[]
  datasets: VisualDataset[]
  value: VisualValue
  onChange: (value: VisualValue) => void
  /** The code the choices stand for. Called only with a table and every required part chosen. */
  code: (value: VisualValue) => string
  language?: CodeLanguage
  tokenize?: CodeTokenizer
  /** The visual itself, beside the choices. Not shown until there is something to draw. */
  children?: ReactNode
  /** What your people call a table here ("Mart"). Default "Data". */
  datasetWord?: string
  /** The drag type of a table (a Palette's `dragType`): dropping one here changes the data. */
  dataDrag?: string
  /** The choices and the code can be read, not changed. */
  readOnly?: boolean
  className?: string
}

const NUMBER = new Set(['integer', 'number', 'decimal', 'float', 'double', 'bigint'])
const DATE = new Set(['date', 'datetime', 'timestamp', 'time'])
const isNumber = (c: VisualColumn) => NUMBER.has(c.type)
const isDate = (c: VisualColumn) => DATE.has(c.type)
/** Numbers that name things (ids, codes, years, places) say little when they are added up. */
const isName = (c: VisualColumn) => /(^|_)(id|code|key|no|year|lat|lon|latitude|longitude)$/i.test(c.name)
const OVER_TIME = /^(line_chart|area_chart|sparkline|burn_down|control_chart)$/
const many = (p: VisualPart) => p.kind === 'fields' || p.kind === 'measures'
const fits = (p: VisualPart, c: VisualColumn) => p.types !== 'number' || isNumber(c)
const NONE = ''

/**
 * The fields for a kind of visual on a table: choices the table has are kept, the rest are dropped, and
 * each required part gets the column that suits it best, so a visual draws as soon as it has data.
 */
export function fitFields(visual: VisualKind, columns: VisualColumn[], fields: VisualValue['fields'] = {}): VisualValue['fields'] {
  const out: VisualValue['fields'] = {}
  const taken = new Set<string>()
  for (const p of visual.parts) {
    const kept = [fields[p.key] ?? []].flat().filter((n) => columns.some((c) => c.name === n && fits(p, c)))
    if (!kept.length) continue
    out[p.key] = many(p) ? kept : kept[0]
    kept.slice(0, many(p) ? undefined : 1).forEach((n) => taken.add(n))
  }
  for (const p of visual.parts) {
    if (!p.required || out[p.key]) continue
    const score = (c: VisualColumn) =>
      (c.name === p.key ? 16 : 0) + (taken.has(c.name) ? -32 : 0) + (isName(c) ? -2 : 0)
      + (p.types === 'number' ? 0 : isNumber(c) ? -8 : isDate(c) === OVER_TIME.test(visual.id) ? 4 : 0)
    const best = columns.filter((c) => fits(p, c)).reduce<VisualColumn | undefined>((a, c) => (!a || score(c) > score(a) ? c : a), undefined)
    if (!best) continue
    out[p.key] = many(p) ? [best.name] : best.name
    taken.add(best.name)
  }
  return out
}

/** One part's control: a Select, and for several columns the chosen ones as tags above it. */
function Part({ part, columns, value, onChange, disabled }: {
  part: VisualPart
  columns: VisualColumn[]
  value: string | string[] | undefined
  onChange: (v: string | string[] | undefined) => void
  disabled?: boolean
}) {
  const name = (n: string) => columns.find((c) => c.name === n)?.label ?? n
  const options = columns.filter((c) => fits(part, c)).map((c) => ({ value: c.name, label: c.label ?? c.name }))
  if (!many(part)) {
    return (
      <Field label={part.label}>
        <Select
          className="w-full" disabled={disabled} placeholder={options.length ? 'Choose a column' : 'No column fits'}
          items={part.required ? options : [{ value: NONE, label: 'None' }, ...options]}
          value={typeof value === 'string' ? value : part.required ? null : NONE}
          onValueChange={(v) => onChange(v || undefined)}
        />
      </Field>
    )
  }
  const chosen = [value ?? []].flat()
  const rest = options.filter((o) => !chosen.includes(o.value))
  const last = part.required && chosen.length === 1
  return (
    <Field label={part.label}>
      {chosen.length > 0 && (
        <span className="flex flex-wrap gap-1 pb-0.5">
          {chosen.map((n) => (
            <Tag key={n} onRemove={disabled || last ? undefined : () => onChange(chosen.filter((x) => x !== n))} removeLabel={`Remove ${name(n)}`}>{name(n)}</Tag>
          ))}
        </span>
      )}
      {!disabled && rest.length > 0 && (
        <Select className="w-full" items={rest} value={null} placeholder="Add a column" onValueChange={(v) => onChange([...chosen, v])} />
      )}
    </Field>
  )
}

/**
 * Make a visual without writing code: pick a table, and the chart draws with columns that suit it; change
 * any of them from a list. The same visual is always there as code, and editing the code by hand is the
 * next step up, not a different tool. For a Notebook cell (a cell type's `render`) or a report editor.
 */
export function VisualBuilder({ label, visuals, datasets, value, onChange, code, language = 'python', tokenize, children, datasetWord = 'Data', dataDrag, readOnly, className }: VisualBuilderProps) {
  const [view, setView] = useState<'choices' | 'code'>('choices')
  const [asking, setAsking] = useState(false)
  const [over, setOver] = useState(false)
  const visual = visuals.find((v) => v.id === value.visual)
  const dataset = datasets.find((d) => d.id === value.dataset)
  const custom = value.code !== undefined
  const ready = !!visual && !!dataset && visual.parts.every((p) => !p.required || [value.fields[p.key] ?? []].flat().length > 0)
  const items = useMemo(() => datasets.map((d) => ({ value: d.id, label: d.label, description: d.group, detail: d.detail })), [datasets])
  const drag = dataDrag?.toLowerCase()
  // Written by hand: a dropped table would throw that code away, so it takes none.
  const takesData = !!drag && !readOnly && !custom

  const setDataset = (id: string | null) => {
    const next = datasets.find((d) => d.id === id)
    onChange({ ...value, dataset: next?.id ?? null, fields: next && visual ? fitFields(visual, next.columns, value.fields) : value.fields })
  }
  const setVisual = (id: string) => {
    const next = visuals.find((v) => v.id === id)
    if (next) onChange({ ...value, visual: id, fields: dataset ? fitFields(next, dataset.columns, value.fields) : {} })
  }
  const setField = (key: string, v: string | string[] | undefined) => {
    const { [key]: _, ...rest } = value.fields
    onChange({ ...value, fields: v === undefined ? rest : { ...rest, [key]: v } })
  }
  const setCode = (text: string) => {
    const { code: _, ...choices } = value
    onChange(ready && text === code(choices) ? choices : { ...value, code: text })
  }
  const carries = (e: DragEvent) => takesData && Array.from(e.dataTransfer.types).includes(drag)

  return (
    <div
      role="group"
      aria-label={label}
      data-takes-drop={takesData ? drag : undefined}
      onDragOver={(e) => { if (carries(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
      onDrop={(e) => { if (carries(e)) { e.preventDefault(); setOver(false); setDataset(e.dataTransfer.getData(drag!)) } }}
      className={clsx('@container min-w-0 rounded-md border bg-surface-1', over ? 'border-primary outline-2 -outline-offset-2 outline-primary' : 'border-line', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <SegmentedControl label="Edit as" value={view} onValueChange={setView} options={[{ value: 'choices', label: 'Choices' }, { value: 'code', label: 'Code' }]} />
        {custom && (
          <span className="flex items-center gap-2">
            <Tag>Edited by hand</Tag>
            {!readOnly && <Button size="sm" icon={RotateCcw} onClick={() => setAsking(true)}>Use choices</Button>}
          </span>
        )}
      </div>
      <div className={clsx('grid gap-4 p-3', view === 'choices' ? '@xl:grid-cols-[15rem_minmax(0,1fr)]' : '@3xl:grid-cols-2')}>
        {view === 'code' ? (
          custom || ready
            ? <CodeEditor aria-label={`${label}, code`} language={language} tokenize={tokenize} value={value.code ?? code(value)} onChange={setCode} readOnly={readOnly} minHeight={160} />
            : <NonIdealState icon={Database} title={`Choose ${datasetWord.toLowerCase()} first`} />
        ) : (
          <div className="grid min-w-0 content-start gap-3 @sm:grid-cols-2 @xl:grid-cols-1">
            {custom && <Callout className="col-span-full">The code has been edited by hand, so these choices no longer change the visual.</Callout>}
            <Field label={datasetWord}>
              {readOnly || custom
                ? <span className="text-xs text-fg">{dataset?.label ?? 'None'}</span>
                : <Combobox items={items} value={value.dataset} onValueChange={setDataset} required placeholder="Search" />}
            </Field>
            <Field label="Visual">
              <Select className="w-full" disabled={readOnly || custom} items={visuals.map((v) => ({ value: v.id, label: v.label }))} value={visual?.id ?? null} onValueChange={setVisual} />
            </Field>
            {dataset && visual?.parts.map((p) => (
              <Part key={p.key} part={p} columns={dataset.columns} value={value.fields[p.key]} onChange={(v) => setField(p.key, v)} disabled={readOnly || custom} />
            ))}
          </div>
        )}
        <div className="flex min-w-0 flex-col justify-center">
          {custom || ready ? children : <NonIdealState icon={dataset ? ChartColumn : Database} title={dataset ? 'Choose the columns to draw' : `Choose ${datasetWord.toLowerCase()} to draw`} />}
        </div>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Go back to the choices?"
        description="The code written by hand is replaced by the code the choices make."
        confirmLabel="Replace the code"
        intent="warning"
        onConfirm={() => { const { code: _, ...choices } = value; onChange(choices); setAsking(false) }}
      />
    </div>
  )
}
