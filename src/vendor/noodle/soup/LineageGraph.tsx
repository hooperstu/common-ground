/**
 * LineageGraph: where a figure came from and what it feeds (FB-031), and a
 * pipeline's steps top to bottom (FB-034, `mode="pipeline"`). Tables, runs,
 * pipelines, sources, snapshots and report versions are focusable nodes over
 * an SVG edge layer, laid out by the pure `layoutLineage` engine.
 *
 * Around a `focus` node it shows one hop upstream and downstream to begin
 * with; people widen it one hop at a time. Nodes the person may not see are
 * simply not in the data, so nothing is drawn or counted for them. Arrow keys
 * walk the edges, "Show as list" gives the same graph as nested lists, and
 * "Export image" saves a standalone SVG in the current theme's colours for
 * print. No timers, no fetching, no innerHTML.
 */
import { Truncated } from '../Tooltip'
import { Fragment, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  Box, Camera, CircleAlert, Crosshair, FileText, ImageDown, List, Minus, Network, Play, Plus, Scan, Server, Table2, Workflow, ZoomIn, ZoomOut, type LucideIcon,
} from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from '../Button'
import { MarkingTag } from '../MarkingBanner'
import { StatusTag, statusMeta, tokenHex } from '../status'
import { useDownload } from '../download'
import type { MarkingValue } from '../record/types'
import {
  layoutLineage, lineageAround, type LineageEdge, type LineageKind, type LineageLayout, type LineageNode,
} from './lineageLayout'

/** Each kind's icon and word. */
export const LINEAGE_KINDS: Record<LineageKind, { label: string; icon: LucideIcon }> = {
  table: { label: 'Table', icon: Table2 },
  run: { label: 'Run', icon: Play },
  pipeline: { label: 'Pipeline', icon: Workflow },
  report: { label: 'Report', icon: FileText },
  source: { label: 'Source', icon: Server },
  snapshot: { label: 'Snapshot', icon: Camera },
  step: { label: 'Step', icon: Box },
}

const markingOf = (m: string | MarkingValue | undefined): MarkingValue | undefined =>
  m === undefined ? undefined : typeof m === 'string' ? { marking: m } : m
const markingText = (m: MarkingValue) => [m.marking.toUpperCase(), ...(m.caveats ?? [])].join(' · ')

export type LineageGraphProps = {
  /** Every node the person may see. Leave out the rest: they are never drawn or hinted at. */
  nodes: LineageNode[]
  /** Data flows `from` (upstream) → `to` (downstream). Edges to missing nodes are dropped. */
  edges: LineageEdge[]
  /** Accessible name of the graph and the export's title: "Lineage of marts.port_calls". */
  label: string
  /** The node the graph is about. With it (in lineage mode) only nodes within the depth are shown. */
  focus?: string
  /** Hops shown upstream and downstream of the focus at first. Default one each. */
  depth?: { up: number; down: number }
  /** `lineage`: tables and runs around a focus. `pipeline`: every step top to bottom, no depth controls. */
  mode?: 'lineage' | 'pipeline'
  /** The selected node's id. */
  selected?: string | null
  /** Click or Enter on a node. Without it, nodes with `href` are links. */
  onSelect?: (node: LineageNode) => void
  /** Validation errors by node id, shown on the node with an icon (pipeline validate-on-save). */
  errors?: Record<string, string>
  /** The highest marking of what is drawn, shown first above the graph and on the export. */
  marking?: string | MarkingValue
  /** Largest height of the scrolling area in px before it scrolls. Default 440. Print shows it all. */
  maxHeight?: number
  /** File name for Export image, without extension. Default from `label`. */
  exportName?: string
  /** Layout only. */
  className?: string
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2]

export function LineageGraph({
  nodes, edges, label, focus, depth: initialDepth, mode = 'lineage', selected, onSelect, errors, marking, maxHeight = 440, exportName, className,
}: LineageGraphProps) {
  const [depth, setDepth] = useState(initialDepth ?? { up: 1, down: 1 })
  const [zoom, setZoom] = useState(1)
  const [asList, setAsList] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const regionRef = useRef<HTMLDivElement>(null)
  const nodeRefs = useRef(new Map<string, HTMLElement>())
  const listId = useId()

  const scoped = mode === 'lineage' && focus !== undefined && nodes.some((n) => n.id === focus)
  const around = useMemo(
    () => (scoped ? lineageAround(focus!, nodes, edges, depth) : null),
    [scoped, focus, nodes, edges, depth],
  )
  const shownNodes = around?.nodes ?? nodes
  const shownEdges = around?.edges ?? edges
  const hasErrors = !!errors && shownNodes.some((n) => errors[n.id])
  // A node is a fixed box: one 16px line more for each extra line its longest marking wraps to.
  const markingLines = Math.max(1, ...shownNodes.map((n) => {
    const m = markingOf(n.marking)
    return m ? Math.ceil(markingText(m).length / 20) : 1
  }))
  const nodeHeight = (hasErrors ? 104 : 84) + 16 * (markingLines - 1)
  const layout = useMemo(
    () => layoutLineage(shownNodes, shownEdges, { focus, nodeWidth: 232, nodeHeight }),
    [shownNodes, shownEdges, focus, nodeHeight],
  )
  const byId = useMemo(() => new Map(layout.nodes.map((p) => [p.node.id, p])), [layout])
  const moreUp = new Set(around?.moreUpstream ?? [])
  const moreDown = new Set(around?.moreDownstream ?? [])
  const mark = markingOf(marking)

  const tabStop = [active, selected, focus].find((id) => id && byId.has(id)) ?? layout.nodes[0]?.node.id
  const changeDepth = (next: { up: number; down: number }) => {
    setDepth(next)
    const r = lineageAround(focus!, nodes, edges, next)
    setAnnounce(`Showing ${hopWords(next.up)} upstream and ${hopWords(next.down)} downstream: ${r.nodes.length} ${r.nodes.length === 1 ? 'item' : 'items'}`)
  }
  const changeZoom = (z: number) => {
    setZoom(z)
    setAnnounce(`Zoom ${Math.round(z * 100)}%`)
  }
  const fit = () => {
    const w = regionRef.current?.clientWidth ?? 0
    if (!w || !layout.width) return changeZoom(1)
    changeZoom(Math.max(ZOOMS[0], Math.min(1, Math.floor((w / layout.width) * 100) / 100)))
  }

  const neighbours = (id: string, dir: 'up' | 'down') =>
    shownEdges
      .filter((e) => (dir === 'up' ? e.to === id : e.from === id))
      .map((e) => byId.get(dir === 'up' ? e.from : e.to))
      .filter((p): p is NonNullable<typeof p> => !!p)
  const move = (id: string) => {
    setActive(id)
    nodeRefs.current.get(id)?.focus()
  }
  const onKey = (e: KeyboardEvent, id: string) => {
    const here = byId.get(id)!
    // Top to bottom: Up and Down walk the edges, Left and Right move along the row.
    const closest = (list: typeof layout.nodes) => list.sort((a, b) => Math.abs(a.x - here.x) - Math.abs(b.x - here.x))[0]
    let to: string | undefined
    if (e.key === 'ArrowUp') to = closest(neighbours(id, 'up'))?.node.id
    else if (e.key === 'ArrowDown') to = closest(neighbours(id, 'down'))?.node.id
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const row = layout.nodes.filter((p) => p.layer === here.layer && Math.abs(p.y - here.y) < 1).sort((a, b) => a.x - b.x)
      const i = row.indexOf(here) + (e.key === 'ArrowLeft' ? -1 : 1)
      to = row[i]?.node.id
    } else if (e.key === 'Home') to = layout.nodes[0]?.node.id
    else if (e.key === 'End') to = layout.nodes[layout.nodes.length - 1]?.node.id
    else return
    e.preventDefault()
    if (to) move(to)
  }

  const downloads = useDownload()
  const exportImage = () => {
    const svg = exportLineageSvg(layout, { title: label, marking: mark, focus, selected: selected ?? undefined, errors })
    void downloads.save(`${exportName ?? slug(label)}.svg`, svg, 'image/svg+xml;charset=utf-8').then((r) => { if (!r.error) setAnnounce('Image saved') })
  }

  const words = mode === 'pipeline' ? { up: 'Runs after', down: 'Runs before' } : { up: 'Made from', down: 'Used by' }

  const nodeName = (n: LineageNode) => {
    const m = markingOf(n.marking)
    return [
      m && markingText(m),
      n.label,
      LINEAGE_KINDS[n.kind].label.toLowerCase(),
      n.status && statusMeta(n.status).label,
      n.sublabel,
      n.id === focus && 'focus',
      errors?.[n.id] && `Error: ${errors[n.id]}`,
    ].filter(Boolean).join(', ')
  }

  const renderNode = (n: LineageNode, inList: boolean): ReactNode => {
    const Kind = LINEAGE_KINDS[n.kind]
    const m = markingOf(n.marking)
    const error = errors?.[n.id]
    const isFocus = n.id === focus
    const isSelected = n.id === selected
    const body = (
      <>
        <span className="flex min-w-0 items-center gap-1.5 text-2xs text-fg-muted">
          {m && <MarkingTag marking={m.marking} caveats={m.caveats} />}
          <Kind.icon size={12} aria-hidden className="shrink-0" />
          {/* With a marking the kind word gives way (it is still in the node's name); the icon stays. */}
          {!m && <span>{Kind.label}</span>}
        </span>
        <Truncated><span className={clsx('truncate text-xs font-medium text-fg', (n.kind === 'table' || n.kind === 'snapshot') && 'font-mono')}>{n.label}</span></Truncated>
        {(n.status || n.sublabel || isFocus) && (
          <span className="flex min-w-0 items-center gap-1.5 text-2xs text-fg-muted">
            {isFocus && (
              <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-primary-text">
                <Crosshair size={12} aria-hidden />Focus
              </span>
            )}
            {n.status && <StatusTag status={n.status} className="shrink-0" />}
            {n.sublabel && <Truncated><span className="truncate">{n.sublabel}</span></Truncated>}
          </span>
        )}
        {error && (
          <span className="flex min-w-0 items-center gap-1 text-2xs font-medium text-danger-text" title={error}>
            <CircleAlert size={12} aria-hidden className="shrink-0" />
            <Truncated><span className="truncate">{error}</span></Truncated>
          </span>
        )}
      </>
    )
    const cls = clsx(
      'flex min-w-0 flex-col items-stretch gap-1 rounded-md bg-surface-1 p-2 text-left',
      'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
      isSelected ? 'border-2 border-primary' : error ? 'border border-danger' : isFocus ? 'border border-primary' : 'border border-line-strong',
      !inList && 'absolute overflow-hidden',
      (onSelect || n.href) && 'hover:bg-surface-hover',
    )
    const p = byId.get(n.id)
    const place = !inList && p ? { left: p.x, top: p.y, width: p.width, height: p.height } : undefined
    const graphProps = inList
      ? {}
      : {
          ref: (el: HTMLElement | null) => {
            if (el) nodeRefs.current.set(n.id, el)
            else nodeRefs.current.delete(n.id)
          },
          tabIndex: n.id === tabStop ? 0 : -1,
          onKeyDown: (e: KeyboardEvent) => onKey(e, n.id),
          onFocus: () => setActive(n.id),
          'data-node': n.id,
        }
    const name = nodeName(n)
    if (!onSelect && n.href) {
      return (
        <a href={n.href} aria-label={name} aria-current={isSelected || undefined} className={cls} style={place} {...graphProps}>
          {body}
        </a>
      )
    }
    return (
      <button type="button" aria-label={name} aria-current={isSelected || undefined} className={cls} style={place} onClick={() => onSelect?.(n)} {...graphProps}>
        {body}
      </button>
    )
  }

  if (!nodes.length) {
    return (
      <div className={clsx('rounded-md border border-line bg-surface-1 p-4 text-xs text-fg-muted', className)} role="group" aria-label={label}>
        Nothing to show yet.
      </div>
    )
  }

  const z = zoom
  return (
    <div className={clsx('flex min-w-0 flex-col gap-2', className)} role="group" aria-label={label}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 print:hidden">
        {mark && <MarkingTag marking={mark.marking} caveats={mark.caveats} />}
        {around && (
          <>
            <DepthStepper
              word="Upstream"
              value={depth.up}
              max={around.reach.up}
              onChange={(up) => changeDepth({ ...depth, up })}
            />
            <DepthStepper
              word="Downstream"
              value={depth.down}
              max={around.reach.down}
              onChange={(down) => changeDepth({ ...depth, down })}
            />
          </>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {!asList && (
            <>
              <IconButton size="sm" label="Zoom out" icon={ZoomOut} disabled={z <= ZOOMS[0]} onClick={() => changeZoom(ZOOMS[Math.max(0, ZOOMS.findIndex((x) => x >= z) - 1)])} />
              <span className="w-9 text-center text-2xs text-fg-muted" data-numeric>{Math.round(z * 100)}%</span>
              <IconButton size="sm" label="Zoom in" icon={ZoomIn} disabled={z >= ZOOMS[ZOOMS.length - 1]} onClick={() => changeZoom(ZOOMS.find((x) => x > z) ?? z)} />
              <IconButton size="sm" label="Fit to width" icon={Scan} onClick={fit} />
            </>
          )}
          <Button size="sm" variant="secondary" icon={asList ? Network : List} onClick={() => setAsList((v) => !v)}>
            {asList ? 'Show as graph' : 'Show as list'}
          </Button>
          {!downloads.off && <Button size="sm" variant="secondary" icon={ImageDown} onClick={exportImage}>Export image</Button>}
        </div>
      </div>
      {mark && <div className="hidden print:block"><MarkingTag marking={mark.marking} caveats={mark.caveats} /></div>}
      <p role="status" className="sr-only">{announce}</p>
      {downloads.alert}

      {asList ? (
        <ul id={listId} aria-label={`${label}, as a list`} className="flex flex-col gap-2">
          {[...layout.nodes].sort((a, b) => a.layer - b.layer || a.y - b.y).map(({ node: n }) => {
            const ins = shownEdges.filter((e) => e.to === n.id && byId.has(e.from))
            const outs = shownEdges.filter((e) => e.from === n.id && byId.has(e.to))
            return (
              <li key={n.id} className="flex flex-col gap-1.5">
                {renderNode(n, true)}
                {(ins.length > 0 || outs.length > 0) && (
                  <div className="flex flex-col gap-1 pl-3 text-2xs text-fg">
                    {ins.length > 0 && <EdgeList title={words.up} arrow="←" verb={words.up.toLowerCase()} self={n.label} items={ins.map((e) => ({ key: e.from, text: byId.get(e.from)!.node.label, label: e.label }))} />}
                    {outs.length > 0 && <EdgeList title={words.down} arrow="→" verb={words.down.toLowerCase()} self={n.label} items={outs.map((e) => ({ key: e.to, text: byId.get(e.to)!.node.label, label: e.label }))} />}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <div
          ref={regionRef}
          role="region"
          aria-label={`${label}, graph. Arrow keys move along the edges.`}
          tabIndex={0}
          className="overflow-auto rounded-md border border-line bg-surface-0 focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus print:max-h-none! print:overflow-visible"
          style={{ maxHeight }}
        >
          <div className="relative" style={{ width: layout.width * z, height: layout.height * z }}>
            <div
              className="absolute top-0 left-0 origin-top-left print:transform-none!"
              style={{ width: layout.width, height: layout.height, transform: z === 1 ? undefined : `scale(${z})` }}
            >
              <EdgeLayer layout={layout} highlight={selected ?? focus} />
              {layout.nodes.map(({ node: n }) => (
                <Fragment key={n.id}>{renderNode(n, false)}</Fragment>
              ))}
              {layout.nodes.map((p) => {
                const n = p.node
                return (
                  <Fragment key={`more-${n.id}`}>
                    {moreUp.has(n.id) && (
                      <ExpandButton
                        label={`Show one more hop upstream of ${n.label}`}
                        style={{ left: p.x + p.width / 2 - 10, top: p.y - 11 }}
                        onClick={() => changeDepth({ ...depth, up: depth.up + 1 })}
                      />
                    )}
                    {moreDown.has(n.id) && (
                      <ExpandButton
                        label={`Show one more hop downstream of ${n.label}`}
                        style={{ left: p.x + p.width / 2 - 10, top: p.y + p.height - 9 }}
                        onClick={() => changeDepth({ ...depth, down: depth.down + 1 })}
                      />
                    )}
                  </Fragment>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const hopWords = (n: number) => `${n} ${n === 1 ? 'hop' : 'hops'}`
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lineage'

function DepthStepper({ word, value, max, onChange }: { word: string; value: number; max: number; onChange: (n: number) => void }) {
  return (
    <div role="group" aria-label={`${word} hops`} className="inline-flex items-center gap-1 text-xs text-fg">
      <span>{word}</span>
      <IconButton size="sm" variant="secondary" label={`Show one hop less ${word.toLowerCase()}`} icon={Minus} disabled={value <= 0} onClick={() => onChange(value - 1)} />
      <span className="min-w-4 text-center font-medium" data-numeric>{value}<span className="sr-only"> {value === 1 ? 'hop' : 'hops'}</span></span>
      <IconButton size="sm" variant="secondary" label={`Show one more hop ${word.toLowerCase()}`} icon={Plus} disabled={value >= max} onClick={() => onChange(value + 1)} />
    </div>
  )
}

/** The "+" on a node with more beyond the edge. Out of the tab order: the depth steppers do the same by keyboard. */
function ExpandButton({ label, style, onClick }: { label: string; style: { left: number; top: number }; onClick: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={onClick}
      style={style}
      className="absolute inline-flex size-5 items-center justify-center rounded-full border border-line-strong bg-surface-2 text-fg hover:bg-surface-hover print:hidden"
    >
      <Plus size={12} aria-hidden />
    </button>
  )
}

function EdgeList({ title, arrow, verb, self, items }: { title: string; arrow: string; verb: string; self: string; items: { key: string; text: string; label?: string }[] }) {
  return (
    <div>
      <span className="text-fg-muted">{title}</span>
      <ul className="flex flex-col gap-0.5 pl-2">
        {items.map((i) => (
          <li key={i.key} className="font-mono">
            {self} <span aria-hidden>{arrow}</span><span className="sr-only">{verb}</span> {i.text}
            {i.label && <span className="font-sans text-fg-muted"> ({i.label})</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function EdgeLayer({ layout, highlight }: { layout: LineageLayout; highlight?: string | null }) {
  const markerId = useId().replace(/:/g, '')
  return (
    <svg aria-hidden width={layout.width} height={layout.height} className="pointer-events-none absolute top-0 left-0 overflow-visible">
      <defs>
        <marker id={`${markerId}-a`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M 0 0 L 8 4 L 0 8 z" className="fill-line-strong" />
        </marker>
        <marker id={`${markerId}-h`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M 0 0 L 8 4 L 0 8 z" className="fill-primary" />
        </marker>
      </defs>
      {layout.edges.map((e) => {
        const hot = !!highlight && (e.edge.from === highlight || e.edge.to === highlight)
        return (
          <g key={`${e.edge.from}->${e.edge.to}`}>
            <path
              d={e.d}
              markerEnd={`url(#${markerId}-${hot ? 'h' : 'a'})`}
              strokeWidth={hot ? 2 : 1.25}
              strokeDasharray={e.reversed ? '4 3' : undefined}
              className={clsx('fill-none', hot ? 'stroke-primary' : 'stroke-line-strong')}
            />
            {e.edge.label && (
              <text x={e.mid.x} y={e.mid.y - 4} textAnchor="middle" className="fill-fg-muted text-2xs">{e.edge.label}</text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/* ---- Export ---------------------------------------------------------------- */

/** Colours for the exported image. Read from the theme's tokens unless given. */
export type LineageSvgColours = { surface: string; line: string; fg: string; muted: string; primary: string; danger: string }

const TOKEN_OF: Record<keyof LineageSvgColours, string> = {
  surface: '--surface-1', line: '--line-strong', fg: '--fg', muted: '--fg-muted', primary: '--primary', danger: '--danger-text',
}

/** Escapes text for XML: & < > " '. */
const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s)

export type ExportLineageSvgOptions = {
  /** Title across the top: "Lineage of marts.port_calls". */
  title: string
  /** Printed first, above the title. */
  marking?: string | MarkingValue
  focus?: string
  selected?: string
  errors?: Record<string, string>
  /** Override colours (tests, or a print palette). Missing ones are read from the tokens with getComputedStyle. */
  colours?: Partial<LineageSvgColours>
}

/**
 * A laid-out graph as a standalone SVG document (a string), for print or a
 * report appendix. Colours are the current theme's tokens resolved to hex;
 * text is escaped; status is a word, never colour alone. Save it with
 * `downloadText(name, svg, 'image/svg+xml')`.
 */
export function exportLineageSvg(layout: LineageLayout, opts: ExportLineageSvgOptions): string {
  const c = { ...Object.fromEntries(Object.entries(TOKEN_OF).map(([k, v]) => [k, resolve(v)])), ...opts.colours } as LineageSvgColours
  const m = markingOf(opts.marking)
  const head = m ? 48 : 32
  const w = Math.max(layout.width, 320)
  const h = layout.height + head
  const font = 'font-family="system-ui, -apple-system, Segoe UI, sans-serif"'
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${font}>`,
    `<title>${xml(m ? `${markingText(m)} · ${opts.title}` : opts.title)}</title>`,
    `<rect width="${w}" height="${h}" fill="${c.surface}"/>`,
    `<defs><marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 8 4 L 0 8 z" fill="${c.line}"/></marker></defs>`,
  ]
  let y = 20
  if (m) {
    out.push(`<text x="16" y="${y}" font-size="12" font-weight="700" fill="${c.fg}">${xml(markingText(m))}</text>`)
    y += 16
  }
  out.push(`<text x="16" y="${y}" font-size="13" font-weight="600" fill="${c.fg}">${xml(opts.title)}</text>`)
  out.push(`<g transform="translate(0 ${head})">`)
  for (const e of layout.edges) {
    out.push(`<path d="${e.d}" fill="none" stroke="${c.line}" stroke-width="1.25"${e.reversed ? ' stroke-dasharray="4 3"' : ''} marker-end="url(#arrow)"/>`)
    if (e.edge.label) out.push(`<text x="${e.mid.x}" y="${e.mid.y - 4}" font-size="10" text-anchor="middle" fill="${c.muted}">${xml(e.edge.label)}</text>`)
  }
  for (const p of layout.nodes) {
    const n = p.node
    const error = opts.errors?.[n.id]
    const emphasis = n.id === opts.selected || n.id === opts.focus
    const stroke = error ? c.danger : emphasis ? c.primary : c.line
    const chars = Math.floor((p.width - 16) / 6.5)
    const nm = markingOf(n.marking)
    out.push(`<g transform="translate(${p.x} ${p.y})">`)
    out.push(`<rect width="${p.width}" height="${p.height}" rx="6" fill="${c.surface}" stroke="${stroke}" stroke-width="${emphasis ? 2 : 1}"/>`)
    const top = [nm && markingText(nm), LINEAGE_KINDS[n.kind].label, n.id === opts.focus && 'Focus'].filter(Boolean).join(' · ')
    out.push(`<text x="8" y="16" font-size="10" fill="${c.muted}">${xml(clip(top, chars + 6))}</text>`)
    out.push(`<text x="8" y="34" font-size="12" font-weight="600" fill="${c.fg}">${xml(clip(n.label, chars))}</text>`)
    const line3 = [n.status && statusMeta(n.status).label, n.sublabel].filter(Boolean).join(' · ')
    if (line3) out.push(`<text x="8" y="52" font-size="10" fill="${c.muted}">${xml(clip(line3, chars + 6))}</text>`)
    if (error) out.push(`<text x="8" y="70" font-size="10" font-weight="600" fill="${c.danger}">${xml(clip(`Error: ${error}`, chars + 6))}</text>`)
    out.push('</g>')
  }
  out.push('</g></svg>')
  return out.join('\n')
}

function resolve(token: string): string {
  try {
    return tokenHex(token)
  } catch {
    return 'gray' // ds-lint-ignore: last-resort fallback when the token can't be read (no DOM)
  }
}
