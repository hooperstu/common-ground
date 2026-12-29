import { useId, useState } from 'react'
import { X } from 'lucide-react'
import clsx from 'clsx'
import { Button, Callout, ConfirmDialog, EditableValue, Field, Form, IconButton, Inline, NumberInput, Panel, Select, Spinner, Stack, Text, TextArea, TextInput } from '../vendor/noodle'
import { logistics, MAX_BASES, MAX_STOPS, MAX_VEHICLES, type Entry, type Kind } from './engine'
import { commaParts, runTogether } from './parse'

const WORDS = {
  bases: { title: 'Bases', label: 'Base addresses, separated by commas', max: `${MAX_BASES} bases is the most`, rows: 2 },
  stops: { title: 'Addresses', label: 'Addresses, separated by commas', max: `${MAX_STOPS} addresses is the most`, rows: 5 },
}

/** Paste addresses in, then put right any that weren't found. */
export function Places({ kind, entries }: { kind: Kind; entries: Entry[] }) {
  const words = WORDS[kind]
  const max = kind === 'bases' ? MAX_BASES : MAX_STOPS
  const [text, setText] = useState('')
  const [notes, setNotes] = useState<string[]>([])
  const wrong = entries.filter((e) => e.found.state === 'missing')
  const finding = entries.filter((e) => e.found.state === 'finding')

  const add = () => {
    const { repeated, left } = logistics.add(kind, text)
    // What there was no room for stays in the box.
    setText(left.join('\n'))
    setNotes([
      ...(repeated.length ? [`Already listed: ${repeated.join('; ')}`] : []),
      ...(left.length ? [`${words.max}. The rest are still in the box.`] : []),
    ])
  }

  return (
    <Panel
      fit title={words.title} status={finding.length > 0 && <Spinner label="Finding addresses" />}
      actions={kind === 'stops' && entries.length > 0 && (
        <ConfirmDialog
          trigger={<Button size="sm">Clear</Button>}
          title="Remove every address?" description="The addresses are deleted from this browser. The bases stay."
          confirmLabel="Remove every address" intent="danger" onConfirm={() => logistics.clearStops()}
        />
      )}
    >
      <div className="p-3">
        <Form onSubmit={add}>
          <Field label={words.label}>
            <TextArea rows={words.rows} value={text} onChange={(e) => { setText(e.target.value); setNotes([]) }} />
          </Field>
          <Inline justify="end">
            <Button type="submit" intent={kind === 'stops' ? 'primary' : undefined}>Add</Button>
          </Inline>
          {notes.length > 0 && <Callout intent="warning"><Stack gap={1}>{notes.map((n) => <Text key={n}>{n}</Text>)}</Stack></Callout>}
          {wrong.length > 0 && (
            <Callout intent="danger">
              {wrong.length === 1 ? '1 address needs fixing.' : `${wrong.length} addresses need fixing.`}
            </Callout>
          )}
        </Form>
      </div>
      {entries.length > 0 && (
        <ul aria-label={words.title} className={clsx('divide-y divide-line border-t border-line', kind === 'stops' && 'max-h-96 overflow-y-auto')}>
          {/* What needs fixing comes first. */}
          {[...wrong, ...entries.filter((e) => e.found.state !== 'missing')].map((e) => <Row key={`${e.id} ${e.found.state === 'missing'}`} kind={kind} entry={e} room={max - entries.length} />)}
        </ul>
      )}
    </Panel>
  )
}

function Row({ kind, entry: e, room }: { kind: Kind; entry: Entry; room: number }) {
  const [editing, setEditing] = useState(false)
  const { found } = e
  const missing = found.state === 'missing'
  const parts = commaParts(e.text).length
  const splits = found.state !== 'finding' && !editing && (missing ? parts > 1 : runTogether(e.text))
  return (
    <li className={clsx('flex flex-col gap-2 p-3', missing && 'bg-danger-soft')}>
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {missing || editing
            ? <Correct entry={e} error={missing ? found.why : undefined} onDone={() => setEditing(false)} autoFocus={editing} />
            : <Text weight="semibold"><EditableValue quiet label={`address, ${e.text}`} onEdit={() => setEditing(true)}>{e.text}</EditableValue></Text>}
          {found.state === 'finding' && <Text kind="caption" tone="muted">Finding…</Text>}
          {found.state === 'found' && !editing && <Text kind="caption" tone="muted">{found.place.label}</Text>}
        </div>
        <IconButton size="sm" label={`Remove ${e.text}`} icon={X} onClick={() => logistics.remove(e.id)} />
      </div>
      {splits && (
        <Inline justify="between">
          <Text kind="caption" tone="muted">Read as one address</Text>
          <Button size="sm" disabledReason={parts - 1 > room ? WORDS[kind].max : undefined} onClick={() => logistics.split(kind, e.id)}>Split into {parts}</Button>
        </Inline>
      )}
      {found.state === 'unsure' && !editing && (
        <Field label="Several places match. Which one?">
          <Select className="w-full" items={found.options.map((o, i) => ({ value: i, label: o.label }))} value={null} placeholder={`Using ${found.place.label}`} onValueChange={(i) => logistics.choose(e.id, found.options[i])} />
        </Field>
      )}
      {kind === 'bases' && (
        <Field label="Vehicles" inline>
          <NumberInput size="sm" className="w-28" min={1} max={MAX_VEHICLES} value={e.vehicles} onValueChange={(v) => { if (v != null) logistics.setVehicles(e.id, v) }} />
        </Field>
      )}
    </li>
  )
}

/** An address being put right. Escape leaves it as it was. */
function Correct({ entry, error, autoFocus, onDone }: { entry: Entry; error?: string; autoFocus: boolean; onDone: () => void }) {
  const [text, setText] = useState(entry.text)
  const why = useId()
  return (
    <Form gap={1} onSubmit={() => { logistics.correct(entry.id, text); onDone() }}>
      <Field label="Address">
        <Inline gap={2} wrap={false}>
          <TextInput className="flex-1" value={text} autoFocus={autoFocus} aria-describedby={error ? why : undefined} autoComplete="off" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setText(entry.text); onDone() } }} />
          <Button type="submit">Find</Button>
        </Inline>
      </Field>
      {/* Not the Field's own error: a form with one won't submit, and "Lookup failed" is put right by pressing Find again. */}
      {error && <Text kind="caption" tone="danger" id={why}>{error}</Text>}
    </Form>
  )
}
