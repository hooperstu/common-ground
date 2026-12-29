import { useSyncExternalStore, type ComponentType } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Logistics } from './modes/Logistics'
import { Meet } from './modes/Meet'
import { AppBar, AppShell, IconButton, LogoMark, TabPanel, Tabs, useTheme } from './vendor/noodle'

/** Three roads to one place, on the mark's 24-unit grid. */
const GLYPH = 'M12 6v6M6.8 17.2L12 12M17.2 17.2L12 12'

/** The first is where the app opens. Each other one lives at `#<id>`. With more than one, each gets its own tab. */
const MODES: { id: string; label: string; Screen: ComponentType }[] = [
  { id: 'meet', label: 'Meet', Screen: Meet },
  { id: 'logistics', label: 'Logistics', Screen: Logistics },
]

const onHash = (fn: () => void) => {
  window.addEventListener('hashchange', fn)
  return () => window.removeEventListener('hashchange', fn)
}

export function App() {
  const hash = useSyncExternalStore(onHash, () => location.hash.slice(1))
  const mode = MODES.find((m) => m.id === hash) ?? MODES[0]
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
        {MODES.length > 1 ? (
          <Tabs className="h-full" value={mode.id} onValueChange={(id) => { location.hash = id }} tabs={MODES.map((m) => ({ value: m.id, label: m.label }))}>
            <TabPanel value={mode.id} className="overflow-y-auto"><mode.Screen key={mode.id} /></TabPanel>
          </Tabs>
        ) : <mode.Screen />}
      </AppShell>
    </div>
  )
}
