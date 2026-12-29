import { useSyncExternalStore } from 'react'
import { AddPeople } from '../components/AddPeople'
import { MeetingMap } from '../components/MeetingMap'
import { MeetingPoint } from '../components/MeetingPoint'
import { ModeLayout } from '../components/ModeLayout'
import { People } from '../components/People'
import { engine } from '../engine'
import { Panel, SegmentedControl, Slider } from '../vendor/noodle'

/** Find the fairest place for a group to meet. */
export function Meet() {
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot)
  return (
    <ModeLayout map={<MeetingMap state={state} />}>
      <AddPeople full={engine.full} />
      <People people={state.people} selected={state.selected} />
      <Panel fit padded title="Find the route that is">
        <SegmentedControl
          label="Find the route that is" value={state.goal} onValueChange={(g) => engine.setGoal(g)}
          options={[{ value: 'fastest', label: 'Fastest' }, { value: 'cheapest', label: 'Cheapest' }, { value: 'economic', label: 'Most economic' }]}
        />
      </Panel>
      <Panel fit padded title="Fairness">
        <Slider
          label="Fairness" hideLabel showValue={false} value={Math.round(state.alpha * 100)}
          format={(v) => `${v}% towards most even`}
          marks={[{ value: 0, label: 'Least total' }, { value: 100, label: 'Most even' }]}
          onValueChange={(v) => engine.setAlpha(v / 100)} onValueCommitted={() => engine.settle()}
        />
      </Panel>
      <MeetingPoint state={state} />
    </ModeLayout>
  )
}
