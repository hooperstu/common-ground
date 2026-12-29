import { useEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { LucideIcon } from 'lucide-react'

/** One section of a long page: its name in the list, and what it shows. */
export type NavSection = {
  id: string
  label: string
  icon?: LucideIcon
  /** The section: usually a Panel or PageSection with the same name. */
  content: ReactNode
}

/**
 * A long page of named sections with a list of them on the left (the Settings pattern). The list
 * stays in view, marks the section being read, and moves to a picked one. Below md the list goes
 * and the sections are one column. It scrolls with whatever scrolls the page.
 */
export function SectionNav({ label, sections, className }: {
  /** Names the list for a screen reader ("Settings sections"). */
  label: string
  sections: NavSection[]
  className?: string
}) {
  const [active, setActive] = useState(sections[0]?.id)
  const body = useRef<HTMLDivElement>(null)
  // After a pick, that choice holds while the page moves: the last sections can't reach the top.
  const held = useRef(0)
  const ids = sections.map((s) => s.id).join(' ')
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !body.current) return
    const inView = new Set<Element>()
    const parts = Array.from(body.current.children)
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? inView.add(e.target) : inView.delete(e.target)
      const first = parts.find((p) => inView.has(p))
      if (first && Date.now() > held.current) setActive(first.id)
    }, { rootMargin: '0px 0px -60% 0px' })
    parts.forEach((p) => io.observe(p))
    return () => io.disconnect()
  }, [ids])
  const go = (id: string) => {
    held.current = Date.now() + 1000
    setActive(id)
    const to = Array.from(body.current?.children ?? []).find((p) => p.id === id) as HTMLElement | undefined
    if (!to) return
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    to.focus({ preventScroll: true })
    to.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }
  return (
    <div className={clsx('flex items-start gap-6', className)}>
      <nav aria-label={label} className="sticky top-4 hidden w-44 shrink-0 rounded-md border border-line bg-surface-1 p-1 md:block">
        <ul className="flex flex-col gap-0.5">
          {sections.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => go(s.id)}
                aria-current={active === s.id ? 'location' : undefined}
                className={clsx(
                  'flex min-h-control w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-xs',
                  active === s.id ? 'bg-surface-active font-medium text-fg' : 'text-fg-muted hover:bg-surface-hover hover:text-fg',
                )}
              >
                {s.icon && <s.icon size={13} aria-hidden className={clsx('shrink-0', active === s.id && 'text-primary-text')} />}
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div ref={body} className="flex min-w-0 flex-1 flex-col gap-4">
        {sections.map((s) => (
          <div key={s.id} id={s.id} tabIndex={-1} role="group" aria-label={s.label} className="min-w-0 scroll-mt-4 outline-none">{s.content}</div>
        ))}
      </div>
    </div>
  )
}
