import { useSyncExternalStore } from 'react'
import { ModeLayout } from '../components/ModeLayout'
import { logistics } from '../logistics/engine'
import { LogisticsMap } from '../logistics/LogisticsMap'
import { Places } from '../logistics/Places'
import { Routes } from '../logistics/Routes'
import { Checkbox, Field, Inline, NumberInput, Panel, SegmentedControl, Stack } from '../vendor/noodle'

/** Plan a fleet's routes round a list of addresses, from one or more bases. */
export function Logistics() {
  const state = useSyncExternalStore(logistics.subscribe, logistics.getSnapshot)
  const { settings } = state
  return (
    <ModeLayout map={<LogisticsMap state={state} />}>
      <Places kind="bases" entries={state.bases} />
      <Places kind="stops" entries={state.stops} />
      <Panel fit padded title="Plan for">
        <Stack gap={3}>
          <SegmentedControl
            label="Plan for" value={settings.goal} onValueChange={(goal) => logistics.setSettings({ goal })}
            options={[{ value: 'least', label: 'Least driving' }, { value: 'soonest', label: 'Earliest finish' }]}
          />
          <Inline gap={3}>
            <Field label="Minutes at each stop">
              <NumberInput size="sm" className="w-32" min={0} max={480} value={settings.minutesPerStop} onValueChange={(v) => { if (v != null) logistics.setSettings({ minutesPerStop: v }) }} />
            </Field>
            <Field label="Longest day, hours">
              <NumberInput size="sm" className="w-32" min={1} max={24} value={settings.hoursPerDay} onValueChange={(v) => { if (v != null) logistics.setSettings({ hoursPerDay: v }) }} />
            </Field>
          </Inline>
          <Checkbox checked={settings.returnToBase} onCheckedChange={(returnToBase) => logistics.setSettings({ returnToBase })}>Return to base</Checkbox>
        </Stack>
      </Panel>
      <Routes state={state} />
    </ModeLayout>
  )
}
