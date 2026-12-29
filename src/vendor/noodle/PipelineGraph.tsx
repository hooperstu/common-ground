/**
 * PipelineGraph: a data workflow as a graph of assets (Dagster-style).
 * Sources, staging models, marts and reports are nodes with their status and
 * freshness; dependencies are edges; groups are labelled boxes that collapse.
 * Laid out top to bottom automatically: sources at the top, each asset below
 * what it is built from. Select an asset to see its lineage
 * and open its definition, last runs and schema; materialise selected or all
 * and watch the run move along the graph. With `onChange` it is an editor:
 * add from a palette, connect (cycles are refused, with the reason), rename,
 * delete, undo. `panel={false}` keeps selection but draws no panel;
 * `renderPanel` puts the app's own inspector in the panel's frame.
 */
import { Truncated } from './Tooltip'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import clsx from 'clsx'
import {
  ChartColumn, ChevronsDownUp, ChevronsUpDown, Cog, Database, Layers, Play, Plus, Redo2, Table2, Trash2, Undo2, X, type LucideIcon,
} from 'lucide-react'
import { Button, ButtonGroup, IconButton } from './Button'
import { Canvas, type CanvasEdge, type CanvasHandle, type CanvasNode, type CanvasRegion } from './Canvas'
import { cycleThrough, layeredLayout, lineage, type EdgeRoute } from './canvasGeometry'
import { TextInput } from './Input'
import { Menu, MenuItem, Tabs, TabPanel } from './Overlays'
import { StatusTag } from './status'
import { Tag } from './Tag'
import { relativeTime } from './time'
import { formatDuration } from './format'
import type { SchemaColumn } from './record/types'

/* ---- Types ---------------------------------------------------------------- */

export type AssetKind = 'source' | 'staging' | 'mart' | 'report' | 'op'
export type AssetStatus = 'never' | 'queued' | 'materialising' | 'succeeded' | 'failed' | 'stale'
export type AssetRun = {
  id: string
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  startedAt: number
  /** How long it took, in seconds. */
  duration?: number
  rows?: number
  message?: string
}
export type PipelineAsset = {
  id: string
  /** The asset key, as in code ("stg_movements"). */
  name: string
  kind: AssetKind | (string & {})
  group?: string
  owner?: string
  /** Ids of the assets this one is built from (upstream). */
  deps?: string[]
  status?: AssetStatus
  /** When it was last materialised (ms since epoch). */
  lastMaterialised?: number
  /** The freshness policy, in words ("Daily by 06:00"). */
  freshness?: string
  description?: string
  /** Its definition: SQL, Python or a config. Shown as code. */
  definition?: string
  schema?: SchemaColumn[]
  /** Newest first. */
  runs?: AssetRun[]
}

/** What `renderPanel` gets besides the asset: the panel frame's own actions. */
export type PipelinePanelContext = {
  /** Clears the selection, closes the panel and puts focus back on the asset in the graph. */
  close: () => void
  /** Selects another asset (its collapsed group if it is in one) and centres the graph on it. */
  select: (id: string) => void
}

export type PipelineGraphProps = {
  /** Accessible name ("Fleet data platform: asset graph"). */
  label: string
  assets: PipelineAsset[]
  /** Makes it an editor: add, connect, rename and delete come back as a new asset list. */
  onChange?: (assets: PipelineAsset[]) => void
  /** Shows Materialise selected and Materialise all. You run them and update each asset's status. */
  onMaterialise?: (ids: string[]) => void
  selected?: string[]
  onSelectedChange?: (ids: string[]) => void
  /** Groups collapsed to begin with. */
  defaultCollapsed?: string[]
  /** Edge shape (default orthogonal). */
  route?: EdgeRoute
  /** "Now", for "materialised 4m ago". Default: the real time. */
  now?: number
  /**
   * `false`: no asset panel. Selection, lineage and `onSelectedChange` still work;
   * show the selected asset wherever your app wants. Default `true`.
   */
  panel?: boolean
  /**
   * Your own inspector in the panel's place. The frame stays: the asset's name,
   * Close, and Enter on an asset moving focus into it. Remounted per asset.
   * Ignored when `panel` is `false`.
   */
  renderPanel?: (asset: PipelineAsset, panel: PipelinePanelContext) => ReactNode
  /** New asset ids in the editor. */
  createId?: () => string
  /** Fixed height in px (the graph needs a height: this, or a sized parent with className h-full / flex-1). */
  height?: number
  className?: string
}

/* ---- Vocabulary ------------------------------------------------------------ */

export const ASSET_KINDS: Record<AssetKind, { label: string; icon: LucideIcon; prefix: string }> = {
  source: { label: 'Source', icon: Database, prefix: 'raw' },
  staging: { label: 'Staging', icon: Layers, prefix: 'stg' },
  mart: { label: 'Mart', icon: Table2, prefix: 'mart' },
  report: { label: 'Report', icon: ChartColumn, prefix: 'report' },
  op: { label: 'Op', icon: Cog, prefix: 'op' },
}
const kindMeta = (k: string) => ASSET_KINDS[k as AssetKind] ?? { label: k.charAt(0).toUpperCase() + k.slice(1), icon: Cog, prefix: k }

/** Each asset status as a status word and label (StatusTag draws it). */
export const ASSET_STATUS: Record<AssetStatus, { word: string; label: string }> = {
  never: { word: 'never', label: 'Never run' },
  queued: { word: 'queued', label: 'Queued' },
  materialising: { word: 'running', label: 'Materialising' },
  succeeded: { word: 'succeeded', label: 'Succeeded' },
  failed: { word: 'failed', label: 'Failed' },
  stale: { word: 'stale', label: 'Stale' },
}
const STATUS_ORDER: AssetStatus[] = ['failed', 'materialising', 'queued', 'stale', 'never', 'succeeded']

export const assetEdges = (assets: PipelineAsset[]) => {
  const ids = new Set(assets.map((a) => a.id))
  return assets.flatMap((a) => (a.deps ?? []).filter((d) => ids.has(d)).map((d) => ({ from: d, to: a.id })))
}

function freshnessLine(a: PipelineAsset, now: number) {
  if (a.status === 'materialising') return 'Materialising now'
  if (!a.lastMaterialised) return 'Never materialised'
  return `Materialised ${relativeTime(new Date(a.lastMaterialised), new Date(now))}`
}

const NODE_W = 228, NODE_H = 96
const GROUP_KEY = 'group:'

/* ---- Component ------------------------------------------------------------- */

/** The zoom Canvas opens a large graph at (its initial fit's floor). */
const FIT_ZOOM = 0.4

export function PipelineGraph({ label, assets, onChange, onMaterialise, route = 'orthogonal', now: nowProp, createId, className, height, defaultCollapsed = [], panel = true, renderPanel, ...props }: PipelineGraphProps) {
  const editable = !!onChange
  const canvas = useRef<CanvasHandle>(null)
  // The graph's width, so a wrapped layer can be narrowed until it fits (FB-312).
  const frame = useRef<HTMLDivElement>(null)
  const [frameWidth, setFrameWidth] = useState(0)
  useEffect(() => {
    const el = frame.current
    if (!el || typeof ResizeObserver === 'undefined') return
    setFrameWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setFrameWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const nameInput = useRef<HTMLInputElement>(null)
  const [ownSelected, setOwnSelected] = useState<string[]>([])
  const selected = props.selected ?? ownSelected
  const setSelected = useCallback((ids: string[]) => {
    if (props.selected === undefined) setOwnSelected(ids)
    props.onSelectedChange?.(ids)
  }, [props])
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(defaultCollapsed))
  const [lineageMode, setLineageMode] = useState<'both' | 'up' | 'down' | 'off'>('both')
  const [tab, setTab] = useState<'definition' | 'runs' | 'schema'>('definition')
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => {
    if (nowProp !== undefined) return
    const t = setInterval(() => setClock(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [nowProp])
  const now = nowProp ?? clock

  /* History of the asset list, for undo in the editor. */
  const past = useRef<PipelineAsset[][]>([])
  const future = useRef<PipelineAsset[][]>([])
  const assetsRef = useRef(assets)
  assetsRef.current = assets
  const change = useCallback((next: PipelineAsset[]) => {
    if (!onChange) return
    past.current = [...past.current.slice(-99), assetsRef.current]
    future.current = []
    onChange(next)
  }, [onChange])
  const undo = useCallback(() => {
    const prev = past.current.pop()
    if (prev && onChange) { future.current.push(assetsRef.current); onChange(prev) }
  }, [onChange])
  const redo = useCallback(() => {
    const next = future.current.pop()
    if (next && onChange) { past.current.push(assetsRef.current); onChange(next) }
  }, [onChange])

  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets])
  const links = useMemo(() => assetEdges(assets), [assets])
  const groups = useMemo(() => [...new Set(assets.map((a) => a.group).filter((g): g is string => !!g))], [assets])

  /* What's drawn: a collapsed group stands in for its assets. */
  const shownId = useCallback((a: PipelineAsset) => (a.group && collapsed.has(a.group) ? `${GROUP_KEY}${a.group}` : a.id), [collapsed])
  const membersOf = useCallback((id: string) => (id.startsWith(GROUP_KEY) ? assets.filter((a) => a.group === id.slice(GROUP_KEY.length)).map((a) => a.id) : [id]), [assets])

  const layout = useMemo(() => {
    const shown = new Map<string, { id: string; group?: string }>()
    for (const a of assets) {
      const id = shownId(a)
      if (!shown.has(id)) shown.set(id, { id, group: id.startsWith(GROUP_KEY) ? undefined : a.group })
    }
    const edges = new Map<string, { from: string; to: string }>()
    for (const e of links) {
      const from = shownId(byId.get(e.from)!), to = shownId(byId.get(e.to)!)
      if (from !== to) edges.set(`${from}>${to}`, { from, to })
    }
    // Rows wrap at 8 assets; when groups side by side are still wider than the
    // graph at the zoom it opens at (40%), wrap tighter, down to 3, so the graph
    // reads down the page without panning sideways.
    const input = [...shown.values()].map((s) => ({ ...s, w: NODE_W, h: NODE_H }))
    const list = [...edges.values()]
    let laid = layeredLayout(input, list)
    for (const wrap of [6, 5, 4, 3]) {
      if (!frameWidth || laid.bounds.w * FIT_ZOOM + 96 <= frameWidth) break
      laid = layeredLayout(input, list, { wrap })
    }
    return { ...laid, edges: list }
  }, [assets, links, byId, shownId, frameWidth])

  /* Lineage of the one selected asset. */
  const focus = selected.length === 1 ? selected[0] : null
  const shownLinks = layout.edges
  const up = useMemo(() => (focus && (lineageMode === 'both' || lineageMode === 'up') ? lineage(shownLinks, focus, 'up') : new Set<string>()), [focus, lineageMode, shownLinks])
  const down = useMemo(() => (focus && (lineageMode === 'both' || lineageMode === 'down') ? lineage(shownLinks, focus, 'down') : new Set<string>()), [focus, lineageMode, shownLinks])
  const lit = focus && lineageMode !== 'off' ? new Set([focus, ...up, ...down]) : null

  const statusOfShown = useCallback((id: string): AssetStatus => {
    const ms = membersOf(id).map((m) => byId.get(m)?.status ?? 'never')
    return STATUS_ORDER.find((s) => ms.includes(s)) ?? 'never'
  }, [membersOf, byId])

  const nodes: CanvasNode<PipelineAsset | { group: string; members: PipelineAsset[] }>[] = useMemo(() => {
    const list = [...layout.nodes.entries()].sort((a, b) => a[1].layer - b[1].layer || a[1].y - b[1].y)
    return list.map(([id, r]) => {
      if (id.startsWith(GROUP_KEY)) {
        const g = id.slice(GROUP_KEY.length)
        const members = assets.filter((a) => a.group === g)
        const st = statusOfShown(id)
        return { id, x: r.x, y: r.y, w: r.w, h: r.h, label: `${g} group, collapsed`, description: `${members.length} assets, ${ASSET_STATUS[st].label.toLowerCase()}. Enter expands it`, data: { group: g, members }, connectable: false }
      }
      const a = byId.get(id)!
      const st = a.status ?? 'never'
      const k = kindMeta(a.kind)
      const desc = [k.label, a.group && `in ${a.group}`, ASSET_STATUS[st].label, freshnessLine(a, now), a.owner && `owner ${a.owner}`].filter(Boolean).join(', ')
      return { id, x: r.x, y: r.y, w: r.w, h: r.h, label: a.name, description: desc, data: a }
    })
  }, [layout, assets, byId, now, statusOfShown])

  const edges: CanvasEdge[] = useMemo(() => shownLinks.map((e) => {
    const toStatus = statusOfShown(e.to)
    const upSide = (id: string) => id === focus || up.has(id)
    const downSide = (id: string) => id === focus || down.has(id)
    const inLineage = !!lit && ((upSide(e.from) && upSide(e.to)) || (downSide(e.from) && downSide(e.to)))
    return {
      id: `${e.from}>${e.to}`,
      from: e.from,
      to: e.to,
      via: layout.routes.get(`${e.from}>${e.to}`),
      animated: toStatus === 'materialising',
      tone: toStatus === 'materialising' ? 'primary' : inLineage ? 'primary' : 'default',
      dashed: toStatus === 'queued',
    }
  }), [shownLinks, statusOfShown, lit, up, down, focus])

  const regions: CanvasRegion[] = useMemo(() => [...layout.groups.entries()].map(([g, r]) => {
    const members = assets.filter((a) => a.group === g)
    return {
      id: `region:${g}`, ...r, label: g, description: `${members.length} ${members.length === 1 ? 'asset' : 'assets'}`,
      actions: <IconButton label={`Collapse ${g}`} icon={ChevronsDownUp} size="sm" onClick={() => toggleGroup(g)} />,
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [layout, assets])

  function toggleGroup(g: string) {
    setCollapsed((c) => {
      const next = new Set(c)
      if (next.has(g)) next.delete(g)
      else next.add(g)
      return next
    })
    setSelected(selected.filter((id) => !(byId.get(id)?.group === g) && id !== `${GROUP_KEY}${g}`))
    requestAnimationFrame(() => canvas.current?.fit())
  }

  /* ---- Editing ---- */
  const validateConnect = useCallback((from: string, to: string) => {
    if (from.startsWith(GROUP_KEY) || to.startsWith(GROUP_KEY)) return 'Expand the group first: connections join single assets.'
    const cycle = cycleThrough(links, from, to)
    if (!cycle) return null
    const a = byId.get(from)!.name, b = byId.get(to)!.name
    if (cycle.length === 1) return `${a} can't depend on itself.`
    return `${b} can't depend on ${a}: ${b} already feeds ${a} (${cycle.map((id) => byId.get(id)!.name).join(' → ')}), so this would make a cycle.`
  }, [links, byId])

  const connect = useCallback((from: string, to: string) => {
    change(assets.map((a) => (a.id === to ? { ...a, deps: [...(a.deps ?? []), from], status: a.status === 'succeeded' ? 'stale' : a.status } : a)))
  }, [assets, change])

  const remove = useCallback((ids: string[]) => {
    const assetIds = new Set(ids.flatMap((id) => (id.includes('>') ? [] : membersOf(id))))
    const deps = ids.filter((id) => id.includes('>')).map((id) => id.split('>') as [string, string])
    change(assets.filter((a) => !assetIds.has(a.id)).map((a) => ({
      ...a,
      deps: (a.deps ?? []).filter((d) => !assetIds.has(d) && !deps.some(([f, t]) => {
        // An edge to or from a collapsed group removes every dependency it stood for.
        const froms = membersOf(f), tos = membersOf(t)
        return froms.includes(d) && tos.includes(a.id)
      })),
    })))
    setSelected([])
  }, [assets, change, membersOf, setSelected])

  const nextId = () => createId?.() ?? `asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  const add = (kind: AssetKind) => {
    const meta = ASSET_KINDS[kind]
    const parent = focus && !focus.startsWith(GROUP_KEY) ? byId.get(focus) : undefined
    let n = 1
    while (assets.some((a) => a.name === `${meta.prefix}_new_${n}`)) n++
    const asset: PipelineAsset = { id: nextId(), name: `${meta.prefix}_new_${n}`, kind, group: parent?.group, deps: parent && kind !== 'source' ? [parent.id] : [], status: 'never' }
    change([...assets, asset])
    setSelected([asset.id])
    requestAnimationFrame(() => {
      canvas.current?.centerOn(asset.id)
      if (ownPanel) { nameInput.current?.focus(); nameInput.current?.select() }
    })
  }
  const rename = (id: string, name: string) => {
    const clean = name.trim()
    const a = byId.get(id)
    if (!a || !clean || clean === a.name) return
    change(assets.map((x) => (x.id === id ? { ...x, name: clean } : x)))
  }

  /* ---- Materialise ---- */
  const selectedAssets = [...new Set(selected.flatMap((id) => (id.includes('>') ? [] : membersOf(id))))].filter((id) => byId.has(id))
  const busy = assets.some((a) => a.status === 'materialising' || a.status === 'queued')
  const counts = STATUS_ORDER.map((s) => [s, assets.filter((a) => (a.status ?? 'never') === s).length] as const).filter(([, n]) => n > 0)

  const current = focus && !focus.includes('>') ? (focus.startsWith(GROUP_KEY) ? null : byId.get(focus)) : null
  /* The built-in panel's name field exists only in the editor with no renderPanel. */
  const ownPanel = panel && !renderPanel
  const selectFromPanel = (id: string) => {
    const a = byId.get(id)
    const shown = a ? shownId(a) : id
    setSelected([shown])
    canvas.current?.centerOn(shown)
  }
  const closePanel = (id: string) => { setSelected([]); canvas.current?.focusNode(id) }

  const renderNode = (n: CanvasNode<PipelineAsset | { group: string; members: PipelineAsset[] }>, state: { selected: boolean }) => {
    const dim = lit && !lit.has(n.id)
    if (n.id.startsWith(GROUP_KEY)) {
      const { group, members } = n.data as { group: string; members: PipelineAsset[] }
      const st = statusOfShown(n.id)
      return (
        <div className={clsx('flex h-full flex-col gap-1 rounded-md border-2 border-dashed bg-surface-1 px-3 py-2', state.selected ? 'border-primary' : 'border-line-strong')}>
          <div className="flex items-center gap-1.5 text-2xs font-semibold tracking-wide text-fg-muted uppercase"><ChevronsUpDown size={12} aria-hidden />Group</div>
          <Truncated><div className="truncate font-mono text-xs font-semibold text-fg">{group}</div></Truncated>
          <div className="text-2xs text-fg-muted">{members.length} assets · Enter to expand</div>
          <StatusTag status={ASSET_STATUS[st].word} label={ASSET_STATUS[st].label} className="self-start" />
        </div>
      )
    }
    const a = n.data as PipelineAsset
    const st = a.status ?? 'never'
    const k = kindMeta(a.kind)
    const K = k.icon
    return (
      <div
        className={clsx(
          'flex h-full flex-col gap-0.5 overflow-hidden rounded-md border bg-surface-1 px-2.5 py-1.5 transition-colors duration-(--duration-fast)',
          state.selected ? 'border-primary' : dim ? 'border-line' : 'border-line-strong',
          st === 'failed' && 'border-l-4 border-l-danger',
          st === 'materialising' && 'border-l-4 border-l-primary',
          st === 'stale' && 'border-l-4 border-l-warning',
          dim && 'bg-surface-0',
        )}
      >
        <div className="flex items-center gap-1.5 text-2xs text-fg-muted">
          <K size={12} aria-hidden />
          <span className="font-medium tracking-wide uppercase">{k.label}</span>
          {a.group && <Truncated><span className="truncate">· {a.group}</span></Truncated>}
        </div>
        <Truncated><div className={clsx('truncate font-mono text-xs font-semibold', dim ? 'text-fg-muted' : 'text-fg')}>{a.name}</div></Truncated>
        <Truncated><div className="truncate text-2xs text-fg-muted">{freshnessLine(a, now)}{a.owner ? ` · ${a.owner}` : ''}</div></Truncated>
        <div className="mt-auto flex items-center gap-1"><StatusTag status={ASSET_STATUS[st].word} label={ASSET_STATUS[st].label} /></div>
      </div>
    )
  }

  return (
    <div className={clsx('flex min-h-0 flex-col overflow-hidden border border-line bg-surface-1', className)} style={height === undefined ? undefined : { height }}>
      <div role="toolbar" aria-label="Pipeline" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-2 py-1">
        {editable && (
          <>
            <Menu trigger={<Button size="sm" variant="secondary" icon={Plus}>Add asset</Button>}>
              {(Object.keys(ASSET_KINDS) as AssetKind[]).map((k) => (
                <MenuItem key={k} icon={ASSET_KINDS[k].icon} onClick={() => add(k)}>{ASSET_KINDS[k].label}</MenuItem>
              ))}
            </Menu>
            <IconButton label="Undo" icon={Undo2} size="sm" onClick={undo} />
            <IconButton label="Redo" icon={Redo2} size="sm" onClick={redo} />
            <IconButton label="Delete selected" icon={Trash2} size="sm" disabled={!selected.length} onClick={() => remove(selected)} />
            <span aria-hidden className="h-4 w-px bg-line" />
          </>
        )}
        <span aria-hidden className="text-2xs text-fg-muted">Lineage</span>
        <span role="group" aria-label="Lineage of the selected asset" className="contents">
        <ButtonGroup>
          {(['both', 'up', 'down', 'off'] as const).map((m) => (
            <Button key={m} size="sm" variant="secondary" active={lineageMode === m} onClick={() => setLineageMode(m)}>
              {m === 'both' ? 'Both' : m === 'up' ? 'Upstream' : m === 'down' ? 'Downstream' : 'Off'}
            </Button>
          ))}
        </ButtonGroup>
        </span>
        {collapsed.size > 0 && <Button size="sm" variant="minimal" icon={ChevronsUpDown} onClick={() => { setCollapsed(new Set()); requestAnimationFrame(() => canvas.current?.fit()) }}>Expand all groups</Button>}
        {groups.length > 0 && collapsed.size < groups.length && <Button size="sm" variant="minimal" icon={ChevronsDownUp} onClick={() => { setCollapsed(new Set(groups)); setSelected([]); requestAnimationFrame(() => canvas.current?.fit()) }}>Collapse all</Button>}
        <p className="ml-auto flex flex-wrap items-center gap-x-2 text-2xs text-fg-muted" data-numeric>
          <span>{assets.length} assets</span>
          {counts.filter(([s]) => s !== 'succeeded').map(([s, n]) => <span key={s}>· {n} {ASSET_STATUS[s].label.toLowerCase()}</span>)}
        </p>
        {onMaterialise && (
          <>
            <Button size="sm" variant="secondary" icon={Play} disabled={!selectedAssets.length || busy} onClick={() => onMaterialise(selectedAssets)}>
              Materialise selected{selectedAssets.length ? ` (${selectedAssets.length})` : ''}
            </Button>
            <Button size="sm" icon={Play} disabled={busy || !assets.length} onClick={() => onMaterialise(assets.map((a) => a.id))}>Materialise all</Button>
          </>
        )}
      </div>
      <div ref={frame} className="flex min-h-0 flex-1 flex-col @container md:flex-row">
        <Canvas
          ref={canvas}
          label={label}
          nodes={nodes}
          edges={edges}
          regions={regions}
          route={route}
          edgeAxis="vertical"
          movable={false}
          connectable={editable}
          validateConnect={validateConnect}
          onConnect={connect}
          onDelete={editable ? remove : undefined}
          onUndo={editable ? undo : undefined}
          onRedo={editable ? redo : undefined}
          selected={selected}
          onSelectedChange={setSelected}
          onActivate={(id) => {
            if (id.startsWith(GROUP_KEY)) return toggleGroup(id.slice(GROUP_KEY.length))
            setSelected([id])
            if (!panel) return
            requestAnimationFrame(() => (editable && ownPanel ? nameInput.current?.focus() : document.getElementById(`asset-panel-${id}`)?.focus()))
          }}
          renderNode={renderNode}
          grid={false}
          shortcuts={[['Enter', panel ? (ownPanel && editable ? 'Open the asset and rename it; on a collapsed group, expand it' : 'Open the asset; on a collapsed group, expand it') : 'Select the asset; on a collapsed group, expand it'], ['Drag from a port', 'Make the asset you drop on depend on this one']]}
          empty={<p className="text-xs text-fg-muted">{editable ? 'No assets yet. Add one from Add asset.' : 'No assets.'}</p>}
          className="min-h-72 flex-1"
        />
        {current && panel && renderPanel && (
          <PanelFrame key={current.id} asset={current} onClose={() => closePanel(current.id)}>
            {renderPanel(current, { close: () => closePanel(current.id), select: selectFromPanel })}
          </PanelFrame>
        )}
        {current && ownPanel && (
          <AssetPanel
            key={current.id}
            asset={current}
            byId={byId}
            editable={editable}
            now={now}
            tab={tab}
            onTab={setTab}
            nameInput={nameInput}
            onRename={(name) => rename(current.id, name)}
            onDelete={() => remove([current.id])}
            onSelect={selectFromPanel}
            onMaterialise={onMaterialise && !busy ? () => onMaterialise([current.id]) : undefined}
            onClose={() => closePanel(current.id)}
          />
        )}
      </div>
    </div>
  )
}

/** The panel's frame: a labelled, focusable aside with the asset's name and Close. */
function PanelFrame({ asset: a, onClose, children }: { asset: PipelineAsset; onClose: () => void; children: ReactNode }) {
  const k = kindMeta(a.kind)
  return (
    <aside
      id={`asset-panel-${a.id}`}
      tabIndex={-1}
      aria-label={`Asset ${a.name}`}
      className="flex max-h-[60%] min-h-0 w-full shrink-0 flex-col overflow-hidden border-t border-line bg-surface-1 md:max-h-none md:w-80 md:border-t-0 md:border-l"
    >
      <div className="flex h-header shrink-0 items-center gap-2 border-b border-line px-3">
        <k.icon size={14} aria-hidden className="text-fg-muted" />
        <Truncated><h3 className="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-fg">{a.name}</h3></Truncated>
        <IconButton label="Close asset" icon={X} size="sm" onClick={onClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </aside>
  )
}

function AssetPanel({ asset: a, byId, editable, now, tab, onTab, nameInput, onRename, onDelete, onSelect, onMaterialise, onClose }: {
  asset: PipelineAsset
  byId: Map<string, PipelineAsset>
  editable: boolean
  now: number
  tab: 'definition' | 'runs' | 'schema'
  onTab: (t: 'definition' | 'runs' | 'schema') => void
  nameInput: RefObject<HTMLInputElement | null>
  onRename: (name: string) => void
  onDelete: () => void
  onSelect: (id: string) => void
  onMaterialise?: () => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(a.name)
  useEffect(() => setDraft(a.name), [a.name])
  const st = a.status ?? 'never'
  const k = kindMeta(a.kind)
  const ups = (a.deps ?? []).map((d) => byId.get(d)).filter((x): x is PipelineAsset => !!x)
  const downs = [...byId.values()].filter((x) => x.deps?.includes(a.id))
  const link = (x: PipelineAsset) => (
    <li key={x.id}><button type="button" className="rounded-xs text-left font-mono text-2xs wrap-anywhere text-primary-text hover:underline" onClick={() => onSelect(x.id)}>{x.name}</button></li>
  )
  return (
    <PanelFrame asset={a} onClose={onClose}>
        <div className="flex flex-col gap-2 p-3">
          {editable && (
            <label className="flex flex-col gap-1 text-2xs font-medium text-fg-muted">
              Name
              <TextInput
                ref={nameInput}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => onRename(draft)}
                onKeyDown={(e) => { if (e.key === 'Enter') onRename(draft); if (e.key === 'Escape') setDraft(a.name) }}
                className="font-mono"
              />
            </label>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusTag status={ASSET_STATUS[st].word} label={ASSET_STATUS[st].label} />
            <Tag>{k.label}</Tag>
            {a.group && <Tag>{a.group}</Tag>}
          </div>
          {a.description && <p className="text-xs text-fg">{a.description}</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-2xs">
            <dt className="text-fg-muted">Owner</dt><dd className="text-fg">{a.owner ?? 'Nobody yet'}</dd>
            <dt className="text-fg-muted">Freshness</dt><dd className="text-fg">{a.freshness ?? 'No policy'}</dd>
            <dt className="text-fg-muted">Last</dt><dd className="text-fg">{freshnessLine(a, now)}</dd>
          </dl>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <h4 className="text-2xs font-medium text-fg-muted">Upstream ({ups.length})</h4>
              {ups.length ? <ul className="mt-0.5 flex flex-col items-start">{ups.map(link)}</ul> : <p className="text-2xs text-fg-muted">None: a source</p>}
            </div>
            <div>
              <h4 className="text-2xs font-medium text-fg-muted">Downstream ({downs.length})</h4>
              {downs.length ? <ul className="mt-0.5 flex flex-col items-start">{downs.map(link)}</ul> : <p className="text-2xs text-fg-muted">Nothing uses it</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {onMaterialise && <Button size="sm" variant="secondary" icon={Play} onClick={onMaterialise}>Materialise</Button>}
            {editable && <Button size="sm" variant="secondary" intent="danger" icon={Trash2} onClick={onDelete}>Delete</Button>}
          </div>
        </div>
        <Tabs
          value={tab}
          onValueChange={onTab}
          tabs={[{ value: 'definition', label: 'Definition' }, { value: 'runs', label: 'Runs', count: a.runs?.length }, { value: 'schema', label: 'Schema', count: a.schema?.length }]}
        >
          <TabPanel value="definition">
            {a.definition
              ? <pre className="m-3 overflow-auto rounded-sm border border-line bg-surface-0 p-2 font-mono text-2xs text-fg"><code>{a.definition}</code></pre>
              : <p className="p-3 text-xs text-fg-muted">No definition recorded.</p>}
          </TabPanel>
          <TabPanel value="runs">
            {a.runs?.length ? (
              <ol aria-label="Last runs" className="flex flex-col p-2">
                {a.runs.slice(0, 10).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-line px-1 py-1.5 text-2xs last:border-0">
                    <StatusTag status={r.status} />
                    <span className="text-fg" data-numeric>{relativeTime(new Date(r.startedAt), new Date(now))}</span>
                    {r.duration !== undefined && <span className="text-fg-muted" data-numeric>took {formatDuration(r.duration)}</span>}
                    {r.rows !== undefined && <span className="text-fg-muted" data-numeric>{r.rows.toLocaleString()} rows</span>}
                    {r.message && <span className="basis-full text-fg-muted">{r.message}</span>}
                  </li>
                ))}
              </ol>
            ) : <p className="p-3 text-xs text-fg-muted">Never run.</p>}
          </TabPanel>
          <TabPanel value="schema">
            {a.schema?.length ? (
              <table className="m-3 w-[calc(100%-1.5rem)] text-2xs">
                <caption className="sr-only">Columns of {a.name}</caption>
                <thead><tr className="text-left text-fg-muted"><th scope="col" className="pb-1 font-medium">Column</th><th scope="col" className="pb-1 font-medium">Type</th></tr></thead>
                <tbody>
                  {a.schema.map((c) => (
                    <tr key={c.name} className="border-t border-line align-top">
                      <td className="py-1 pr-2"><span className="font-mono text-fg">{c.name}</span>{c.description && <span className="block text-fg-muted">{c.description}</span>}</td>
                      <td className="py-1 font-mono text-fg-muted">{c.type}{c.nullable ? ', null' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="p-3 text-xs text-fg-muted">No schema recorded.</p>}
          </TabPanel>
        </Tabs>
    </PanelFrame>
  )
}
