import { useState } from 'react'
import { X } from 'lucide-react'
import clsx from 'clsx'
import { engine, type Person, type PersonResult, type Snapshot, type TravelChoice } from '../engine'
import { weightLabel } from '../lib/fairness'
import { shareUrl } from '../lib/saved'
import { Button, ConfirmDialog, EditableValue, IconButton, Panel, Select, Slider, Switch, Text, TextInput, useToast } from '../vendor/noodle'
import { PersonPin } from './PersonPin'

/** Who is coming. The plans settle how each person travels; the advanced view opens every one of those choices. */
export function People({ state: { people, selected, result } }: { state: Snapshot }) {
  const toast = useToast()
  const [advanced, setAdvanced] = useState(false)
  const share = async () => {
    const url = shareUrl(engine.saved())
    try {
      await navigator.clipboard.writeText(url)
      toast({ title: 'Link copied', intent: 'success' })
    } catch {
      toast({ title: "Link couldn't be copied", description: url, intent: 'danger' })
    }
  }
  if (!people.length) return null
  return (
    <Panel
      fit title="People"
      actions={
        <>
          <Button size="sm" onClick={() => void share()}>Share</Button>
          <ConfirmDialog
            trigger={<Button size="sm">Clear</Button>}
            title="Remove everyone?" description="The list and its settings are deleted from this browser."
            confirmLabel="Remove everyone" intent="danger" onConfirm={() => engine.clear()}
          />
        </>
      }
    >
      <div className="flex min-h-10 items-center justify-between gap-2 border-b border-line px-3 py-2">
        <Switch checked={advanced} onCheckedChange={setAdvanced}>Advanced</Switch>
        {engine.changed && <Button size="sm" onClick={() => engine.reset()}>Back to automatic</Button>}
      </div>
      <ul aria-label="People" className="divide-y divide-line">
        {people.map((p) => <PersonRow key={p.id} person={p} people={people} planned={result?.people.find((r) => r.person.id === p.id)} selected={selected === p.id} advanced={advanced} />)}
      </ul>
    </Panel>
  )
}

const TRAVEL: Record<TravelChoice, string> = { any: 'Automatic', drive: 'Drive', transit: 'Public transport', fly: 'Fly' }
const MODE = { drive: 'drive', transit: 'public transport', fly: 'fly' }
const JOIN = { home: 'From home', meet: 'On the way' }

/** What was set by hand for this person, in a few words. */
function changes(p: Person, people: Person[]): string {
  const out: string[] = []
  if (p.w) out.push(`Travel: ${weightLabel(p.w).toLowerCase()}`)
  if (p.ride === null) out.push('Shares with nobody')
  else if (p.ride !== 'auto') out.push(`In ${people.find((q) => q.id === p.ride)?.name ?? 'another'}’s car`)
  if (p.carMode !== 'auto') out.push(`Collected ${JOIN[p.carMode].toLowerCase()}`)
  if (p.travel !== 'any') out.push(TRAVEL[p.travel])
  return out.join(' · ')
}

function PersonRow({ person: p, people, planned, selected, advanced }: { person: Person; people: Person[]; planned?: PersonResult; selected: boolean; advanced: boolean }) {
  const [renaming, setRenaming] = useState(false)
  const byHand = changes(p, people)
  return (
    <li className={clsx('flex flex-col gap-2 p-3', selected && 'bg-primary-soft')}>
      <div className="flex items-start gap-2">
        <PersonPin person={p} />
        <div className="flex min-w-0 flex-1 flex-col">
          {renaming
            ? <NameBox name={p.name} onDone={(name) => { engine.rename(p.id, name); setRenaming(false) }} />
            : <Text weight="semibold"><EditableValue quiet label={`name, ${p.name}`} onEdit={() => setRenaming(true)}>{p.name}</EditableValue></Text>}
          <Text kind="caption" tone="muted">{p.label}</Text>
          {!advanced && byHand && <Text kind="caption">{byHand}</Text>}
        </div>
        <IconButton size="sm" label={`Remove ${p.name}`} icon={X} onClick={() => engine.removePerson(p.id)} />
      </div>
      {advanced && <Choices person={p} people={people} planned={planned} />}
    </li>
  )
}

/** Every choice the plans make for someone, to set by hand. "Automatic" says what the plan on show does. */
function Choices({ person: p, people, planned }: { person: Person; people: Person[]; planned?: PersonResult }) {
  const hasPassengers = people.some((q) => q.ride === p.id)
  const byHand = typeof p.ride === 'number'
  const driver = people.find((q) => q.id === planned?.person.ride)
  const auto = (now?: string) => (now ? `Automatic: ${now}` : 'Automatic')
  const cars: { value: string; label: string }[] = [
    { value: 'auto', label: hasPassengers ? 'Driving' : auto(driver ? `in ${driver.name}’s car` : planned?.car?.driving ? 'driving others' : planned && 'own way') },
    ...(hasPassengers ? [] : [
      { value: 'own', label: 'Shares with nobody' },
      ...people.filter((q) => q.id !== p.id && typeof q.ride !== 'number').map((q) => ({ value: String(q.id), label: `In ${q.name}’s car` })),
    ]),
  ]
  return (
    <>
      <Slider
        label="Travel" min={-100} max={100} value={p.w} format={weightLabel}
        onValueChange={(w) => engine.setWeight(p.id, w)} onValueCommitted={() => engine.settle()}
      />
      <div className="flex flex-col gap-2">
        <Select
          size="sm" label={`Car for ${p.name}`} items={cars} value={hasPassengers || p.ride === 'auto' ? 'auto' : p.ride === null ? 'own' : String(p.ride)} disabled={hasPassengers}
          onValueChange={(v) => engine.setRide(p.id, v === 'auto' ? 'auto' : v === 'own' ? null : Number(v))}
        />
        {(byHand || driver || p.carMode !== 'auto') && (
          <Select
            size="sm" label={`Where ${p.name} is collected`} value={p.carMode} onValueChange={(m) => engine.setCarMode(p.id, m)}
            items={[
              { value: 'auto' as const, label: auto(driver && planned && JOIN[planned.person.carMode].toLowerCase()) },
              { value: 'home' as const, label: JOIN.home }, { value: 'meet' as const, label: JOIN.meet },
            ]}
          />
        )}
        {!byHand && (
          <Select
            size="sm" label={`How ${p.name} travels`} value={p.travel} onValueChange={(t) => engine.setTravel(p.id, t)}
            items={(['any', 'drive', 'transit', 'fly'] as const).map((value) => ({ value, label: value === 'any' ? auto(planned && MODE[planned.mode]) : TRAVEL[value] }))}
          />
        )}
      </div>
    </>
  )
}

/** Enter or leaving the box keeps the name; Escape puts the old one back. */
function NameBox({ name, onDone }: { name: string; onDone: (name: string) => void }) {
  const [value, setValue] = useState(name)
  return (
    <TextInput
      size="sm" aria-label="Name" autoFocus maxLength={40} value={value} onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.target.select()} onBlur={() => onDone(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone(value)
        if (e.key === 'Escape') onDone(name)
      }}
    />
  )
}
