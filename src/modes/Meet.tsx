import { useSyncExternalStore } from 'react'
import { AddPeople } from '../components/AddPeople'
import { MeetingMap } from '../components/MeetingMap'
import { MeetingPoint } from '../components/MeetingPoint'
import { ModeLayout } from '../components/ModeLayout'
import { People } from '../components/People'
import { Plans } from '../components/Plans'
import { engine } from '../engine'

/** Find where a group should meet and how everyone gets there: one complete plan for each goal. */
export function Meet() {
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot)
  return (
    <ModeLayout map={<MeetingMap state={state} />}>
      <AddPeople full={engine.full} />
      <Plans state={state} />
      <People state={state} />
      <MeetingPoint state={state} />
    </ModeLayout>
  )
}
