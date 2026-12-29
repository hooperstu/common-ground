import type { ReactNode } from 'react'

/** A mode's screen: its panels on the left and its map filling the rest. On a phone the map stays on top. */
export function ModeLayout({ map, children }: { map: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col lg:h-full lg:flex-row-reverse">
      <div className="sticky top-0 z-(--layer-sticky) h-[45dvh] shrink-0 lg:static lg:h-full lg:min-w-0 lg:flex-1">{map}</div>
      <div className="flex shrink-0 flex-col gap-3 p-3 lg:w-100 lg:overflow-y-auto lg:border-r lg:border-line">{children}</div>
    </div>
  )
}
