import { useState } from 'react'
import { X } from 'lucide-react'
import clsx from 'clsx'
import { engine, type Person } from '../engine'
import { weightLabel } from '../lib/fairness'
import { shareUrl } from '../lib/saved'
import { Button, ConfirmDialog, EditableValue, IconButton, Panel, SegmentedControl, Select, Slider, Text, TextInput, useToast } from '../vendor/noodle'
import { PersonPin } from './PersonPin'

export function People({ people, selected }: { people: Person[]; selected: number | null }) {
  const toast = useToast()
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
      <ul aria-label="People" className="divide-y divide-line">
        {people.map((p) => <PersonRow key={p.id} person={p} people={people} selected={selected === p.id} />)}
      </ul>
    </Panel>
  )
}

const OWN_CAR = 0

function PersonRow({ person: p, people, selected }: { person: Person; people: Person[]; selected: boolean }) {
  const [renaming, setRenaming] = useState(false)
  const hasPassengers = people.some((q) => q.ride === p.id)
  const riding = p.ride != null
  const cars = hasPassengers
    ? [{ value: OWN_CAR, label: 'Driving' }]
    : [{ value: OWN_CAR, label: 'Own way' }, ...people.filter((q) => q.id !== p.id && q.ride == null).map((q) => ({ value: q.id, label: `In ${q.name}’s car` }))]
  return (
    <li className={clsx('flex flex-col gap-2 p-3', selected && 'bg-primary-soft')}>
      <div className="flex items-start gap-2">
        <PersonPin person={p} />
        <div className="flex min-w-0 flex-1 flex-col">
          {renaming
            ? <NameBox name={p.name} onDone={(name) => { engine.rename(p.id, name); setRenaming(false) }} />
            : <Text weight="semibold"><EditableValue quiet label={`name, ${p.name}`} onEdit={() => setRenaming(true)}>{p.name}</EditableValue></Text>}
          <Text kind="caption" tone="muted">{p.label}</Text>
        </div>
        <IconButton size="sm" label={`Remove ${p.name}`} icon={X} onClick={() => engine.removePerson(p.id)} />
      </div>
      <Slider
        label="Travel" min={-100} max={100} value={p.w} format={weightLabel}
        // Collected from home, a passenger has no journey of their own to shorten.
        disabled={riding && p.carMode === 'home'}
        onValueChange={(w) => engine.setWeight(p.id, w)} onValueCommitted={() => engine.settle()}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select
          size="sm" className="flex-1" label={`Car for ${p.name}`} items={cars} value={p.ride ?? OWN_CAR} disabled={hasPassengers}
          onValueChange={(id) => engine.setRide(p.id, id === OWN_CAR ? null : id)}
        />
        {riding && (
          <SegmentedControl
            label={`Collect ${p.name}`} value={p.carMode} onValueChange={(m) => engine.setCarMode(p.id, m)}
            options={[{ value: 'home', label: 'From home' }, { value: 'meet', label: 'On the way' }]}
          />
        )}
        {!riding && !hasPassengers && (
          <Select
            size="sm" label={`How ${p.name} travels`} value={p.travel} onValueChange={(t) => engine.setTravel(p.id, t)}
            items={[{ value: 'any' as const, label: 'Automatic' }, { value: 'drive' as const, label: 'Drive' }, { value: 'transit' as const, label: 'Public transport' }, { value: 'fly' as const, label: 'Fly' }]}
          />
        )}
      </div>
    </li>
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
