import clsx from 'clsx'
import { engine, type PersonResult, type Snapshot } from '../engine'
import { formatDuration, formatMiles } from '../lib/fairness'
import type { JourneyPart } from '../lib/travel'
import { Button, Callout, Heading, Link, Panel, PropertyList, Spinner, Text } from '../vendor/noodle'
import { PersonPin } from './PersonPin'

export function MeetingPoint({ state: { people, result, status, selected } }: { state: Snapshot }) {
  if (people.length < 2) return null
  const costs = result?.people.map((r) => r.cost) ?? []
  return (
    <Panel fit title="Meeting point" status={status.kind === 'working' && <Spinner label="Calculating" />}>
      {status.kind === 'error' && (
        <div className="p-3">
          <Callout intent="danger" action={<Button size="sm" onClick={() => engine.retry()}>Try again</Button>}>{status.message}</Callout>
        </div>
      )}
      {result && (
        <>
          <div className="flex items-start justify-between gap-3 border-b border-line p-3">
            <div className="flex min-w-0 flex-col">
              <Heading level={3} size="lg">{result.town || `${result.point.lat.toFixed(4)}, ${result.point.lng.toFixed(4)}`}</Heading>
              {result.area && <Text kind="caption" tone="muted">{result.area}</Text>}
            </div>
            <Text><Link external href={`https://www.google.com/maps/search/?api=1&query=${result.point.lat},${result.point.lng}`}>Map</Link></Text>
          </div>
          <div className="border-b border-line p-3" data-numeric>
            <PropertyList
              items={[
                ['Average', formatDuration(result.average)],
                ['Longest', formatDuration(result.longest)],
                ['Shortest', formatDuration(result.shortest)],
                ['Gap', formatDuration(result.longest - result.shortest)],
                ...(costs.every((c) => c != null) ? [['Total cost', pounds(costs.reduce<number>((a, c) => a + c!, 0))] as const] : []),
                ...(result.cars != null ? [['Cars', result.cars] as const] : []),
              ]}
            />
            {costs.some((c) => c != null) && <Text as="p" kind="caption" tone="muted" className="mt-2">Costs are estimates per person, one way, for a trip with one night away.</Text>}
          </div>
          <ul aria-label="Routes" className="divide-y divide-line">
            {result.people.map((r) => <Route key={r.person.id} route={r} longest={result.longest} selected={selected === r.person.id} />)}
          </ul>
        </>
      )}
    </Panel>
  )
}

const pounds = (n: number) => `about £${Math.round(n)}`

const UNMET = { any: '', drive: 'No drive found', transit: 'No public transport found', fly: 'No flight found' }

function partName({ mode, from, to, hire }: JourneyPart): string {
  const verb = { drive: hire ? 'Hire car' : 'Drive', transit: 'Public transport', fly: 'Fly' }[mode]
  return from && to ? `${verb}, ${from} to ${to}` : verb
}

function details(r: PersonResult): string {
  const out = [formatMiles(r.metres)]
  if (r.cost != null) out.push(pounds(r.cost))
  if (r.leftCar) out.push('Makes their own way to the airport')
  if (r.car?.direct) out.push('Drives straight there, as no stop on the way would help')
  else if (r.car?.with.length) {
    const { driving, with: names, stop, stops, ownSeconds } = r.car
    out.push(`${driving ? 'Driving' : 'With'} ${names.join(', ')}`)
    if (driving) out.push(stops === 1 ? '1 stop' : `${stops} stops`)
    else if (stop) out.push(ownSeconds > 0 ? `Drives ${formatDuration(ownSeconds)} to stop ${stop}` : `Collected at stop ${stop}`)
  }
  if (r.via) out.push(`via ${r.via}`)
  return out.join(' · ')
}

/** Press to bring this person's route to the front of the map; press again to put it back. */
function Route({ route: r, longest, selected }: { route: PersonResult; longest: number; selected: boolean }) {
  const { person } = r
  return (
    <li>
      <button
        type="button" aria-pressed={selected} onClick={() => engine.select(selected ? null : person.id)}
        className={clsx('flex w-full items-start gap-2 p-3 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-focus', selected && 'bg-primary-soft')}
      >
        <PersonPin person={person} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline justify-between gap-2">
            <Text weight="semibold">{person.name}</Text>
            <Text numeric>{formatDuration(r.seconds)}</Text>
          </span>
          <span aria-hidden className="h-1 overflow-hidden rounded-sm bg-surface-active">
            <span className="block h-full rounded-sm" style={{ width: `${longest ? (r.seconds / longest) * 100 : 0}%`, background: person.color }} />
          </span>
          {r.parts?.map((part, i) => (
            <Text key={i} kind="caption" tone="muted" numeric>
              {part.label ?? partName(part)} · {formatDuration(part.seconds)}
            </Text>
          ))}
          {r.unmet && <Text kind="caption" tone="warning">{UNMET[r.unmet]}</Text>}
          <Text kind="caption" tone="muted" numeric>{details(r)}</Text>
        </span>
      </button>
    </li>
  )
}
