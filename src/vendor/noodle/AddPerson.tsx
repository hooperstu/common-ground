import { useState, type ReactNode } from 'react'
import { UserPlus } from 'lucide-react'
import { Button } from './Button'
import { Field } from './Input'
import { Combobox, Popover, Select, type ComboboxItem } from './Overlays'

/** A person who can be added. `detail` tells two similar names apart (a username, a team). */
export type AddablePerson = { id: string; name: string; detail?: string }

export type AddPersonProps<R extends string = string> = {
  /** Everyone who can be added. Leave out when `find` searches on the server. */
  people?: AddablePerson[]
  /** Searches on the server: called with '' when it opens, then with each query. */
  find?: (query: string) => Promise<AddablePerson[]>
  /** Ids already on the list: they stay in the search, switched off, saying `takenWords`. */
  taken: ReadonlySet<string>
  /** Why someone on the list can't be picked. Default "Already on the list". */
  takenWords?: string
  /** The roles a person may have here, the least access last (it is the one picked first). Leave out where members have no role. */
  roles?: (id: string) => { value: R; label: string }[]
  /** Who can be added, in one line. */
  note?: ReactNode
  /** Adds them. Answer false when it didn't happen, so the choice stays. */
  onAdd: (id: string, role: R | undefined) => Promise<boolean>
  /** For tests: the button that opens it; the Add button gets the same with "-confirm". */
  'data-testid'?: string
}

const NOT_LOADED = 'The list of people did not load. Type again to retry.'

/**
 * Adds a person to a list (the Members and sharing pattern): a button opening a popover with the
 * person, then, where the list has them, their role, then Add.
 */
export function AddPerson<R extends string = string>({ people, find, taken, takenWords = 'Already on the list', roles, note, onAdd, 'data-testid': testId }: AddPersonProps<R>) {
  const [open, setOpen] = useState(false)
  const [found, setFound] = useState<AddablePerson[]>([])
  const [state, setState] = useState<'ready' | 'loading' | 'failed'>('ready')
  const [who, setWho] = useState<string | null>(null)
  const [role, setRole] = useState<R | undefined>()
  const [busy, setBusy] = useState(false)
  const search = async (q: string) => {
    if (!find) return
    setState('loading')
    try {
      setFound(await find(q))
      setState('ready')
    } catch {
      setFound([])
      setState('failed')
    }
  }
  const items: ComboboxItem[] = (people ?? found).map((p) => ({ value: p.id, label: p.name, detail: p.detail, disabled: taken.has(p.id), disabledReason: takenWords }))
  const offered = who && roles ? roles(who) : []
  const pick = (id: string | null) => {
    setWho(id)
    const may = id && roles ? roles(id) : []
    setRole((r) => (may.some((x) => x.value === r) ? r : may.at(-1)?.value))
  }
  const add = async () => {
    if (!who) return
    setBusy(true)
    try {
      if (await onAdd(who, role)) setOpen(false)
    } finally {
      setBusy(false)
    }
  }
  const stuck = !who ? 'Choose a person to add' : roles && !role ? 'Their account has no role that can be used here' : undefined
  return (
    <Popover
      open={open}
      onOpenChange={(o) => { setOpen(o); if (o) { pick(null); void search('') } }}
      label="Add a person"
      align="end"
      trigger={<Button size="sm" intent="primary" icon={UserPlus} data-testid={testId}>Add person</Button>}
    >
      <div className="flex w-72 max-w-full flex-col gap-2">
        <Field label="Person" description={note} error={state === 'failed' ? NOT_LOADED : undefined}>
          <Combobox
            items={items}
            value={who}
            onValueChange={pick}
            placeholder="Find by name"
            onSearch={find && ((q) => void search(q))}
            loading={state === 'loading'}
            emptyText={state === 'failed' ? NOT_LOADED : 'Nobody found.'}
          />
        </Field>
        {who && offered.length > 0 && (
          <Field label="Role">
            <Select<R> value={role ?? null} onValueChange={setRole} items={offered} />
          </Field>
        )}
        <Button intent="primary" size="sm" loading={busy} disabled={!!stuck} disabledReason={stuck} onClick={() => void add()} data-testid={testId && `${testId}-confirm`}>Add</Button>
      </div>
    </Popover>
  )
}
