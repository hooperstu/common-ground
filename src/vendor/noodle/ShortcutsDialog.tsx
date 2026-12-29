import { useMemo, useState } from 'react'
import { Keyboard } from 'lucide-react'
import { Dialog } from './Overlays'
import { currentShortcuts, setSingleKeys, singleKeysOn, useShortcuts } from './shortcuts'
import { Kbd } from './Tag'
import { Switch } from './Toggles'

export type ShortcutGroup = { heading: string; /** The keys as shown (several when there is more than one way), and what they do. */ rows: [string | string[], string][] }

/**
 * Every shortcut that works now, opened with ? or Ctrl+/ (⌘/ on a Mac). Put it once,
 * near the app's root. It reads what useShortcuts has bound, so nothing is listed that
 * doesn't work. People can turn single-key shortcuts off here.
 */
export function ShortcutsDialog({ open, onOpenChange, groups }: {
  /** Leave out to let the dialog keep its own state. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Keys a component handles itself (a grid, an editor), listed after the rest. */
  groups?: ShortcutGroup[]
}) {
  const [own, setOwn] = useState(false)
  const shown = open ?? own
  const show = (next: boolean) => {
    setOwn(next)
    onOpenChange?.(next)
  }
  useShortcuts([
    { keys: '?', label: 'Keyboard shortcuts', group: 'Everywhere', onPress: () => show(true) },
    { keys: 'mod+/', label: 'Keyboard shortcuts', group: 'Everywhere', onPress: () => show(true) },
  ])
  return (
    <Dialog open={shown} onOpenChange={show} title="Keyboard shortcuts" icon={Keyboard} width={520}>
      <ShortcutList groups={groups} />
    </Dialog>
  )
}

/** Read once, as the dialog opens: the page behind can't change while it is up. */
function ShortcutList({ groups = [] }: { groups?: ShortcutGroup[] }) {
  const bound = useMemo(currentShortcuts, [])
  const [single, setSingle] = useState(singleKeysOn)
  return (
    <div className="flex flex-col gap-4 text-xs">
      {[...bound, ...groups].map((g) => (
        <section key={g.heading}>
          <h3 className="pb-1 text-2xs font-semibold text-fg-muted">{g.heading}</h3>
          <dl>
            {g.rows.map(([keys, what]) => (
              <div key={what} className="flex min-h-row items-center justify-between gap-4 border-t border-line py-1">
                <dt className="min-w-0 text-fg">{what}</dt>
                <dd className="flex shrink-0 gap-1">{[keys].flat().map((k) => <Kbd key={k}>{k}</Kbd>)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <Switch checked={single} onCheckedChange={(on) => { setSingle(on); setSingleKeys(on) }}>Single-key shortcuts</Switch>
    </div>
  )
}
