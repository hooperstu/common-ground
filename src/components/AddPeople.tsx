import { useRef, useState } from 'react'
import { CONFIG } from '../config'
import { engine } from '../engine'
import { lookup, lookupMany, type Place } from '../lib/geocode'
import { parseList } from '../lib/list'
import { Button, Callout, Disclosure, Field, Form, Inline, Panel, Stack, Text, TextArea, TextInput } from '../vendor/noodle'

export function AddPeople({ full }: { full: boolean }) {
  const [name, setName] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Place[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const nameBox = useRef<HTMLInputElement>(null)

  const add = (place: Place) => {
    if (!engine.addPerson(name, place)) return
    setName('')
    setQuery('')
    setFound([])
    nameBox.current?.focus()
  }

  const find = async () => {
    if (!query.trim() || busy) return
    setBusy(true)
    setError('')
    setFound([])
    try {
      const places = await lookup(query)
      if (places.length === 1) add(places[0])
      else if (places.length) setFound(places)
      else setError('Not found.')
    } catch {
      setError('Lookup failed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel fit padded title="Add person">
      <Stack gap={3}>
        <Form onSubmit={() => void find()}>
          <Field label="Name">
            <TextInput ref={nameBox} value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Postcode or address" error={error || undefined}>
            <TextInput value={query} autoComplete="off" onChange={(e) => { setQuery(e.target.value); setError('') }} />
          </Field>
          <Inline justify="end">
            <Button type="submit" intent="primary" loading={busy} disabledReason={full ? `${CONFIG.maxPeople} people is the most` : undefined}>Find</Button>
          </Inline>
        </Form>
        {found.length > 0 && (
          <Stack gap={1} role="group" aria-label="Choose a place">
            {found.map((place, i) => (
              <button
                key={i} type="button" onClick={() => add(place)}
                className="rounded-sm border border-line bg-surface-2 px-2 py-1.5 text-left text-xs text-fg hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus"
              >
                {place.label}
              </button>
            ))}
          </Stack>
        )}
        <PasteList full={full} />
      </Stack>
    </Panel>
  )
}

function PasteList({ full }: { full: boolean }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [missed, setMissed] = useState(0)

  const addAll = async () => {
    const rows = parseList(text)
    if (!rows.length || busy) return
    setBusy(true)
    setMissed(0)
    const places = await lookupMany(rows.map((r) => r.query)).catch(() => rows.map(() => null))
    // What couldn't be added stays in the box to be put right.
    const failed = rows.filter((row, i) => { const place = places[i]; return !place || !engine.addPerson(row.name, place) })
    setText(failed.map((r) => r.line).join('\n'))
    setMissed(failed.length)
    setBusy(false)
  }

  return (
    <Disclosure title="Paste list">
      <Stack gap={2}>
        <Field label="One person per line">
          <TextArea rows={5} value={text} placeholder="Name, postcode" onChange={(e) => { setText(e.target.value); setMissed(0) }} />
        </Field>
        {missed > 0 && <Callout intent="danger">{full ? `${CONFIG.maxPeople} people is the most.` : <Text numeric>{missed} not found.</Text>}</Callout>}
        <Inline justify="end">
          <Button loading={busy} onClick={() => void addAll()}>Add all</Button>
        </Inline>
      </Stack>
    </Disclosure>
  )
}
