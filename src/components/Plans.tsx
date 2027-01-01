import clsx from 'clsx'
import { engine, type Result, type Snapshot } from '../engine'
import { formatDuration, formatMiles } from '../lib/fairness'
import { GOALS, type Goal } from '../lib/options'
import { Panel, Text } from '../vendor/noodle'

const NAME: Record<Goal, string> = { time: 'Time', distance: 'Distance', balance: 'Time and distance', economy: 'Economy', environment: 'Environment' }

/** What the goals are judged on: the hardest journey for time and distance, the whole group's for cost and emissions. */
const FIGURES: { goals: Goal[]; label: string; of: (r: Result) => string }[] = [
  { goals: ['time', 'balance'], label: 'Longest', of: (r) => formatDuration(r.longest) },
  { goals: ['distance', 'balance'], label: 'Furthest', of: (r) => formatMiles(r.furthest) },
  { goals: ['economy'], label: 'Cost', of: (r) => `£${Math.round(r.cost)}` },
  { goals: ['environment'], label: 'CO₂', of: (r) => `${Math.round(r.carbon)} kg` },
]

/** A complete plan for each goal, side by side. Pressing one shows it on the map and in detail below. */
export function Plans({ state: { people, plans, goal } }: { state: Snapshot }) {
  if (people.length < 2 || !GOALS.some((g) => plans[g])) return null
  return (
    <Panel fit title="Best plan for">
      <ul aria-label="Plans" className="divide-y divide-line">
        {GOALS.map((g) => {
          const plan = plans[g]
          return (
            <li key={g}>
              <button
                type="button" aria-pressed={g === goal} disabled={!plan} onClick={() => engine.setGoal(g)}
                className={clsx('flex w-full flex-col gap-1.5 p-3 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-focus', g === goal && 'bg-primary-soft')}
              >
                <span className="flex w-full items-baseline justify-between gap-2">
                  <Text weight="semibold">{NAME[g]}</Text>
                  <Text tone="muted">{plan ? plan.town || 'Meeting point' : 'No plan found'}</Text>
                </span>
                {plan && (
                  <span className="grid w-full grid-cols-4 gap-2">
                    {FIGURES.map((f) => (
                      <span key={f.label} className="flex flex-col">
                        <Text kind="caption" tone="muted">{f.label}</Text>
                        <Text numeric weight={f.goals.includes(g) ? 'semibold' : undefined}>{f.of(plan)}</Text>
                      </span>
                    ))}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
      <Text as="p" kind="caption" tone="muted" className="border-t border-line p-3">Longest and furthest are one person’s journey. Cost and CO₂ are estimates for the whole group, one way.</Text>
    </Panel>
  )
}
