import clsx from 'clsx'
import { formatDuration, formatMiles } from '../lib/fairness'
import { Button, Callout, Panel, PropertyList, Spinner, Stack, Text, textOn, useToast } from '../vendor/noodle'
import { logistics, type Plan, type Route, type Snapshot } from './engine'

const REASON = {
  road: 'No road there from any base',
  far: 'Too far for one vehicle’s day',
  full: 'No vehicle has time left',
}

/** One row per stop, to paste into a spreadsheet. */
const asTable = (plan: Plan) => [
  ['Vehicle', 'Base', 'Stop', 'Address', 'Minutes after leaving'],
  ...plan.routes.flatMap((r) => r.stops.map((s, i) => [r.number, r.base.text, i + 1, s.entry.text, Math.round(s.arrives / 60)])),
].map((row) => row.join('\t')).join('\n')

export function Routes({ state: { plan, status, selected } }: { state: Snapshot }) {
  const toast = useToast()
  if (!plan && status.kind === 'idle') return null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asTable(plan!))
      toast({ title: 'Routes copied', intent: 'success' })
    } catch {
      toast({ title: "Routes couldn't be copied", intent: 'danger' })
    }
  }
  const miles = plan?.routes.map((r) => r.metres) ?? []
  const driving = plan?.routes.reduce((a, r) => a + r.driveSeconds, 0) ?? 0
  return (
    <Panel
      fit title="Routes" status={status.kind === 'working' && <Spinner label="Planning" />}
      actions={!!plan?.routes.length && <Button size="sm" onClick={() => void copy()}>Copy</Button>}
    >
      {status.kind === 'error' && (
        <div className="p-3">
          <Callout intent="danger" action={<Button size="sm" onClick={() => logistics.retry()}>Try again</Button>}>{status.message}</Callout>
        </div>
      )}
      {!!plan?.unserved.length && (
        <div className="border-b border-line p-3">
          <Callout intent="warning" title={plan.unserved.length === 1 ? '1 address isn’t on a route' : `${plan.unserved.length} addresses aren’t on a route`}>
            <Stack gap={1}>
              {plan.unserved.map((u) => <Text key={u.entry.id}>{u.entry.text}: {REASON[u.reason]}</Text>)}
              {plan.unserved.some((u) => u.reason === 'full') && <Text>Add vehicles, or allow a longer day.</Text>}
            </Stack>
          </Callout>
        </div>
      )}
      {!!plan?.routes.length && (
        <>
          <div className="border-b border-line p-3" data-numeric>
            <PropertyList
              items={[
                ['Vehicles used', `${plan.routes.length} of ${plan.vehicles}`],
                ['Driving', formatDuration(driving)],
                ...(miles.every((m) => m != null) ? [['Distance', formatMiles(miles.reduce<number>((a, m) => a + m!, 0))] as const] : []),
                ['All done in', formatDuration(Math.max(...plan.routes.map((r) => r.totalSeconds)))],
              ]}
            />
          </div>
          <ul aria-label="Routes" className="divide-y divide-line">
            {plan.routes.map((r) => <RouteRow key={r.id} route={r} returns={plan.returnToBase} selected={selected === r.id} />)}
          </ul>
        </>
      )}
    </Panel>
  )
}

/** Press to bring this vehicle's route forward on the map; press again to put it back. */
function RouteRow({ route: r, returns, selected }: { route: Route; returns: boolean; selected: boolean }) {
  return (
    <li className={clsx(selected && 'bg-primary-soft')}>
      <button
        type="button" aria-pressed={selected} onClick={() => logistics.select(selected ? null : r.id)}
        className="flex w-full items-start gap-2 p-3 pb-1 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-focus"
      >
        <span aria-hidden className="mt-1 size-3 shrink-0 rounded-full border border-line-strong" style={{ background: r.color }} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline justify-between gap-2">
            <Text weight="semibold">Vehicle {r.number}</Text>
            <Text numeric>{formatDuration(r.totalSeconds)}</Text>
          </span>
          <Text kind="caption" tone="muted" numeric>
            From {r.base.text} · {formatDuration(r.driveSeconds)} driving{r.metres != null && ` · ${formatMiles(r.metres)}`}
          </Text>
        </span>
      </button>
      <ol aria-label={`Stops for vehicle ${r.number}`} className="flex flex-col gap-1 px-3 pb-3 pl-8">
        {r.stops.map((s, i) => (
          <li key={s.entry.id} className="flex items-start gap-2">
            <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full text-2xs font-semibold" style={{ background: r.color, color: textOn(r.color) }}>{i + 1}</span>
            <Text className="min-w-0 flex-1">{s.entry.text}</Text>
            <Text kind="caption" tone="muted" numeric className="shrink-0">{formatDuration(s.arrives)}</Text>
          </li>
        ))}
        {returns && (
          <li className="flex items-start justify-between gap-2 pl-7">
            <Text tone="muted">Back at base</Text>
            <Text kind="caption" tone="muted" numeric className="shrink-0">{formatDuration(r.totalSeconds)}</Text>
          </li>
        )}
      </ol>
    </li>
  )
}
