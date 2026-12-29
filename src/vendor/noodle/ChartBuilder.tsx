import { useId, useMemo } from 'react'
import clsx from 'clsx'
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group'
import { Radio as BaseRadio } from '@base-ui/react/radio'
import { ChartArea, ChartColumn, ChartLine, ChartNoAxesColumn, ChartPie, ChartScatter, Grid3x3, type LucideIcon } from 'lucide-react'
import type { EChartsOption } from 'echarts'
import { Chart, useChartColors } from './Chart'
import { Callout } from './Callout'
import { Field, NumberInput, TextInput } from './Input'
import { Select, type SelectItem } from './Overlays'
import { Checkbox, Switch } from './Toggles'
import { chartOption, describeChart, type ChartAggregate, type ChartField, type ChartKind, type ChartSpec } from './chartSpec'

const KINDS: { value: ChartKind; label: string; icon: LucideIcon }[] = [
  { value: 'bar', label: 'Bar', icon: ChartColumn },
  { value: 'line', label: 'Line', icon: ChartLine },
  { value: 'area', label: 'Area', icon: ChartArea },
  { value: 'scatter', label: 'Scatter', icon: ChartScatter },
  { value: 'pie', label: 'Pie', icon: ChartPie },
  { value: 'histogram', label: 'Histogram', icon: ChartNoAxesColumn },
  { value: 'heatmap', label: 'Heatmap', icon: Grid3x3 },
]

const AGGREGATES: SelectItem<ChartAggregate>[] = [
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'count', label: 'Count of rows' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'none', label: 'None (as given)' },
]

const SORTS: SelectItem<NonNullable<ChartSpec['sort']>>[] = [
  { value: 'none', label: 'As given' },
  { value: 'x', label: 'By X' },
  { value: 'value-desc', label: 'Largest first' },
  { value: 'value-asc', label: 'Smallest first' },
]

const NONE = '__none__'

/** Which controls a chart type uses. */
const USES: Partial<Record<ChartKind, { aggregate: boolean; multiY: boolean; singleY: boolean; series: boolean; sort: boolean; limit: boolean; stacked: boolean; horizontal: boolean; bins: boolean }>> = {
  bar: { aggregate: true, multiY: true, singleY: false, series: true, sort: true, limit: true, stacked: true, horizontal: true, bins: false },
  line: { aggregate: true, multiY: true, singleY: false, series: true, sort: false, limit: false, stacked: true, horizontal: false, bins: false },
  area: { aggregate: true, multiY: true, singleY: false, series: true, sort: false, limit: false, stacked: true, horizontal: false, bins: false },
  scatter: { aggregate: false, multiY: true, singleY: false, series: true, sort: false, limit: false, stacked: false, horizontal: false, bins: false },
  pie: { aggregate: true, multiY: false, singleY: true, series: false, sort: false, limit: true, stacked: false, horizontal: false, bins: false },
  histogram: { aggregate: false, multiY: false, singleY: false, series: true, sort: false, limit: false, stacked: true, horizontal: false, bins: true },
  heatmap: { aggregate: true, multiY: false, singleY: true, series: true, sort: false, limit: false, stacked: false, horizontal: false, bins: false },
}

/** A spec moved to a new chart type, with the fields that type needs filled in. */
function retype(spec: ChartSpec, kind: ChartKind, fields: ChartField[]): ChartSpec {
  const nums = fields.filter((f) => f.type === 'number')
  const cats = fields.filter((f) => f.type !== 'number')
  const next: ChartSpec = { ...spec, kind }
  if (kind === 'histogram') {
    if (!nums.some((f) => f.name === next.x) && nums[0]) next.x = nums[0].name
    next.aggregate = 'count'
  } else if (kind === 'scatter') {
    next.aggregate = 'none'
    if (!next.y.length) next.y = nums.filter((f) => f.name !== next.x).slice(0, 1).map((f) => f.name)
  } else {
    if (spec.kind === 'histogram' || spec.kind === 'scatter') next.aggregate = next.y.length ? 'sum' : 'count'
    if (kind === 'pie' || kind === 'heatmap') next.y = next.y.slice(0, 1)
    if (next.aggregate !== 'count' && !next.y.length && nums[0]) next.y = [nums[0].name]
  }
  if (kind === 'heatmap' && !next.series) next.series = cats.find((f) => f.name !== next.x)?.name
  return next
}

/** Measures first: number fields, or every field when there are none. */
const measureFields = (fields: ChartField[], x: string) => {
  const nums = fields.filter((f) => f.type === 'number' && f.name !== x)
  return nums.length ? nums : fields.filter((f) => f.name !== x)
}

/**
 * A form for a ChartSpec: chart type, X, Y, series (group by), aggregate,
 * sort, limit, stacking, bins and title. Controls a type doesn't use are
 * hidden. Give it `rows` and it draws a live preview with <Chart>, or the
 * reason the chart can't be drawn.
 */
export function ChartBuilder({ fields, value, onChange, rows, label = 'Chart builder', previewHeight = 280, className }: {
  fields: ChartField[]
  value: ChartSpec
  onChange: (spec: ChartSpec) => void
  /** When given, a live preview is drawn below the form (beside it in a wide container). */
  rows?: Record<string, unknown>[]
  /** Accessible name of the builder. */
  label?: string
  previewHeight?: number
  className?: string
}) {
  const id = useId()
  const colors = useChartColors()
  // Kinds the builder doesn't offer (report kinds) edit like a bar.
  const uses = USES[value.kind] ?? USES.bar!
  const set = (patch: Partial<ChartSpec>) => onChange({ ...value, ...patch })
  const xType = fields.find((f) => f.name === value.x)?.type

  const xItems: SelectItem<string>[] = (value.kind === 'histogram' ? fields.filter((f) => f.type === 'number') : fields).map((f) => ({ value: f.name, label: f.name }))
  const yFields = measureFields(fields, value.x)
  const seriesItems: SelectItem<string>[] = [
    ...(value.kind === 'heatmap' ? [] : [{ value: NONE, label: 'None' }]),
    ...fields.filter((f) => f.name !== value.x && (f.type !== 'number' || value.kind === 'heatmap')).map((f) => ({ value: f.name, label: f.name })),
  ]
  const counting = uses.aggregate && value.aggregate === 'count'
  const splits = !!value.series || value.y.length > 1
  const showSort = uses.sort && xType !== 'date'
  const xLabel = value.kind === 'pie' ? 'Slices (X)' : value.kind === 'histogram' ? 'Measure to bin (X)' : 'X'
  const seriesLabel = value.kind === 'heatmap' ? 'Rows' : 'Series (group by)'

  const preview = useMemo(() => {
    if (!rows) return null
    try {
      return { option: chartOption(rows, value, { sequential: colors.sequential }) as EChartsOption, label: describeChart(value, rows), error: null }
    } catch (e) {
      return { option: null, label: '', error: e instanceof Error ? e.message : String(e) }
    }
  }, [rows, value, colors])

  const toggleY = (name: string, on: boolean) => {
    const y = on ? [...value.y.filter((f) => f !== name), name] : value.y.filter((f) => f !== name)
    // Keep the field order, so series don't swap colours as fields are ticked.
    set({ y: yFields.map((f) => f.name).filter((n) => y.includes(n)) })
  }

  return (
    <section aria-label={label} className={clsx('@container min-w-0', className)}>
      <div className={clsx('grid gap-4', rows && '@4xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]')}>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span id={`${id}-kind`} className="text-2xs font-medium text-fg-muted">Chart type</span>
            <BaseRadioGroup
              aria-labelledby={`${id}-kind`}
              value={value.kind}
              onValueChange={(k) => onChange(retype(value, k as ChartKind, fields))}
              className="flex flex-wrap gap-1"
            >
              {KINDS.map(({ value: k, label: word, icon: Icon }) => (
                <BaseRadio.Root
                  key={k}
                  value={k}
                  className={clsx(
                    'inline-flex h-control-sm cursor-default items-center gap-1.5 rounded-sm border border-line px-2 text-2xs text-fg-muted select-none',
                    'hover:bg-surface-hover hover:text-fg focus-visible:outline-offset-1',
                    'data-checked:border-primary data-checked:bg-surface-active data-checked:font-medium data-checked:text-fg',
                  )}
                >
                  <Icon size={13} aria-hidden />
                  {word}
                </BaseRadio.Root>
              ))}
            </BaseRadioGroup>
          </div>

          <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
            <Field label={xLabel}>
              <Select label={xLabel} items={xItems} value={value.x || null} onValueChange={(x) => set({ x, y: value.y.filter((f) => f !== x), ...(value.series === x && { series: undefined }) })} className="w-full" />
            </Field>

            {uses.series && (
              <Field label={seriesLabel}>
                <Select
                  label={seriesLabel}
                  items={seriesItems}
                  value={value.series ?? (value.kind === 'heatmap' ? null : NONE)}
                  onValueChange={(s) => set({ series: s === NONE ? undefined : s })}
                  className="w-full"
                />
              </Field>
            )}

            {uses.aggregate && (
              <Field label="Aggregate">
                <Select label="Aggregate" items={AGGREGATES} value={value.aggregate} onValueChange={(aggregate) => set({ aggregate, ...(aggregate !== 'count' && !value.y.length && yFields[0] && { y: [yFields[0].name] }) })} className="w-full" />
              </Field>
            )}

            {uses.singleY && !counting && (
              <Field label="Value (Y)">
                <Select label="Value (Y)" items={yFields.map((f) => ({ value: f.name, label: f.name }))} value={value.y[0] ?? null} onValueChange={(y) => set({ y: [y] })} className="w-full" />
              </Field>
            )}

            {showSort && (
              <Field label="Sort">
                <Select label="Sort" items={SORTS} value={value.sort ?? (xType === 'number' ? 'x' : 'none')} onValueChange={(sort) => set({ sort })} className="w-full" />
              </Field>
            )}

            {uses.limit && (
              <Field label={value.kind === 'pie' ? 'Most slices' : 'Top N'} description={value.kind === 'pie' ? 'The rest join Other.' : xType === 'date' ? 'The latest periods.' : 'Empty for all.'}>
                <NumberInput
                  label={value.kind === 'pie' ? 'Most slices' : 'Top N'}
                  min={value.kind === 'pie' ? 2 : 1}
                  max={500}
                  value={value.limit ?? (value.kind === 'pie' ? 8 : null)}
                  onValueChange={(n) => set({ limit: n == null ? undefined : n })}
                />
              </Field>
            )}

            {uses.bins && (
              <Field label="Bins">
                <NumberInput label="Bins" min={1} max={100} value={value.bins ?? 10} onValueChange={(n) => set({ bins: n == null ? undefined : n })} />
              </Field>
            )}

            <Field label="Title" className="@md:col-span-2">
              <TextInput value={value.title ?? ''} placeholder="Say the finding" onChange={(e) => set({ title: e.target.value || undefined })} />
            </Field>
          </div>

          {uses.multiY && !counting && (
            <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
              <legend className="mb-1 p-0 text-2xs font-medium text-fg-muted">{value.kind === 'scatter' ? 'Y' : 'Measures (Y)'}</legend>
              {yFields.length ? (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {yFields.map((f) => (
                    <Checkbox key={f.name} checked={value.y.includes(f.name)} onCheckedChange={(on) => toggleY(f.name, on)}>
                      {f.name}
                    </Checkbox>
                  ))}
                </div>
              ) : (
                <span className="text-2xs text-fg-subtle">No other fields.</span>
              )}
            </fieldset>
          )}

          {(uses.stacked || uses.horizontal) && (
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {uses.stacked && (value.kind === 'histogram' ? !!value.series : splits) && (
                <Switch checked={!!value.stacked} onCheckedChange={(stacked) => set({ stacked })}>Stacked</Switch>
              )}
              {uses.horizontal && <Switch checked={!!value.horizontal} onCheckedChange={(horizontal) => set({ horizontal })}>Horizontal</Switch>}
            </div>
          )}
        </div>

        {preview && (
          <div className="min-w-0">
            {preview.error ? (
              <Callout intent="warning" title="Can't draw this chart">{preview.error}</Callout>
            ) : (
              <Chart option={preview.option!} label={preview.label} table="auto" height={previewHeight} />
            )}
          </div>
        )}
      </div>
    </section>
  )
}
