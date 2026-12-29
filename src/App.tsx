import { useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'
import { AddPeople } from './components/AddPeople'
import { MeetingMap } from './components/MeetingMap'
import { MeetingPoint } from './components/MeetingPoint'
import { People } from './components/People'
import { engine } from './engine'
import { AppBar, AppShell, IconButton, LogoMark, Panel, SegmentedControl, Slider, useTheme } from './vendor/noodle'

/** Three roads to one place, on the mark's 24-unit grid. */
const GLYPH = 'M12 6v6M6.8 17.2L12 12M17.2 17.2L12 12'

export function App() {
  const state = useSyncExternalStore(engine.subscribe, engine.getSnapshot)
  const [theme, setTheme] = useTheme()
  const dark = theme === 'dark'
  return (
    <div className="h-dvh">
      <AppShell
        mainLabel="Common Ground"
        appBar={
          <AppBar
            logo={<LogoMark glyph={GLYPH} />}
            product="Common Ground"
            actions={<IconButton label={dark ? 'Light theme' : 'Dark theme'} icon={dark ? Sun : Moon} onClick={() => setTheme(dark ? 'light' : 'dark')} />}
          />
        }
      >
        <div className="flex flex-col lg:h-full lg:flex-row-reverse">
          <div className="sticky top-0 z-(--layer-sticky) h-[45dvh] shrink-0 lg:static lg:h-full lg:min-w-0 lg:flex-1">
            <MeetingMap state={state} />
          </div>
          <div className="flex shrink-0 flex-col gap-3 p-3 lg:w-100 lg:overflow-y-auto lg:border-r lg:border-line">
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
          </div>
        </div>
      </AppShell>
    </div>
  )
}
