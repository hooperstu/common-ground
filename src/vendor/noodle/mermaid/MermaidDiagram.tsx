/**
 * MermaidDiagram: Mermaid text drawn as SVG in Noodle's colours, and the
 * Whiteboard's Mermaid dialogs (insert from Mermaid, export as Mermaid).
 * Mermaid is loaded on first use, in its own chunk.
 */
import { useEffect, useId, useRef, useState } from 'react'
import clsx from 'clsx'
import { Check, Copy, Download } from 'lucide-react'
import { Button } from '../Button'
import { Dialog } from '../Overlays'
import { Field, TextArea } from '../Input'
import { Checkbox } from '../Toggles'
import { Spinner } from '../Spinner'
import { useDownload } from '../download'
import { boardToMermaid, insertMermaidSvg, mermaidToBoard, renderMermaidSvg, type MermaidImport } from './mermaid'
import type { WhiteboardBoard } from '../Whiteboard'

/** Re-render when the theme or brand on <html> changes, so resolved colours follow. */
function useThemeKey() {
  const [key, setKey] = useState(0)
  useEffect(() => {
    const mo = new MutationObserver(() => setKey((k) => k + 1))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-brand', 'class'] })
    return () => mo.disconnect()
  }, [])
  return key
}

export type MermaidDiagramProps = {
  /** The Mermaid text. */
  code: string
  /** What the diagram shows, for screen readers ("Nightly load: extract, load, test, publish"). */
  label: string
  /** Show a "Mermaid source" disclosure under the diagram (default true): the text alternative. */
  showSource?: boolean
  /** Called with Mermaid's message when the text can't be drawn, or null once it can. */
  onError?: (message: string | null) => void
  className?: string
}

/**
 * Mermaid drawn in the current theme and brand: Mermaid's own theme is
 * replaced by token colours resolved at runtime (Mermaid can't read CSS
 * variables), and redrawn when the theme changes.
 */
export function MermaidDiagram({ code, label, showSource = true, onError, className }: MermaidDiagramProps) {
  const host = useRef<HTMLDivElement>(null)
  const drawing = useRef<HTMLDivElement>(null)
  const [svg, setSvg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const themeKey = useThemeKey()
  const errorRef = useRef(onError)
  errorRef.current = onError

  useEffect(() => {
    let live = true
    setBusy(true)
    renderMermaidSvg(code, host.current ?? document.documentElement)
      .then((s) => { if (live) { setSvg(s); setError(null); errorRef.current?.(null) } })
      .catch((err: Error) => {
        if (!live) return
        const message = err.message?.split('\n').find((l) => l.trim()) ?? 'Mermaid could not draw this.'
        setSvg(null)
        setError(message)
        errorRef.current?.(message)
      })
      .finally(() => live && setBusy(false))
    return () => { live = false }
  }, [code, themeKey])

  useEffect(() => {
    if (drawing.current) { if (svg) insertMermaidSvg(drawing.current, svg); else drawing.current.replaceChildren() }
  }, [svg])

  return (
    <figure ref={host} className={clsx('flex min-w-0 flex-col gap-2', className)}>
      <div className="relative min-h-16 overflow-auto rounded-md border border-line bg-surface-0 p-3">
        {busy && !svg && !error && <div className="flex justify-center p-4"><Spinner /></div>}
        {/* Mermaid's own output (sanitised by it, securityLevel 'strict'), inserted without innerHTML or inline style attributes: see insertMermaidSvg. */}
        <div ref={drawing} role="img" aria-label={label} hidden={!svg} className="flex justify-center [&_svg]:h-auto [&_svg]:max-w-full" />
        {error && <p role="status" className="text-xs text-danger-text">Can't draw this diagram: {error}</p>}
      </div>
      {showSource && (
        <details className="text-2xs text-fg-muted">
          <summary className="cursor-pointer select-none">Mermaid source</summary>
          <pre className="mt-1 overflow-auto rounded-sm border border-line bg-surface-1 p-2 font-mono text-2xs text-fg [font-variant-ligatures:none]"><code>{code}</code></pre>
        </details>
      )}
    </figure>
  )
}

/* ---- Whiteboard dialogs ---------------------------------------------------- */

const SAMPLES: Record<'Flowchart' | 'Sequence' | 'ER', string> = {
  Flowchart: `flowchart LR
  subgraph raw[Raw]
    orders[raw_orders] & customers[raw_customers]
  end
  orders --> stg_orders(stg_orders)
  customers --> stg_customers(stg_customers)
  stg_orders & stg_customers --> fct{Tests pass?}
  fct -->|yes| report([rpt_daily_revenue])
  fct -->|no| page["Page the on-call"]:::wb-note-red`,
  Sequence: `sequenceDiagram
  participant S as Scheduler
  participant L as Lake
  participant W as Warehouse
  S->>L: land raw files
  S->>W: COPY INTO raw
  W-->>S: 18,204 rows
  S->>W: run dbt build`,
  ER: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_LINE : contains
  ORDER {
    string order_id PK
    timestamp placed_at
  }`,
}

/** Paste or type Mermaid, see it drawn, and add it to the board as native shapes. */
export function MermaidImportDialog({ open, onOpenChange, onInsert }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onInsert: (result: MermaidImport) => void
}) {
  const [text, setText] = useState(SAMPLES.Flowchart)
  const [debounced, setDebounced] = useState(text)
  const [parsed, setParsed] = useState<MermaidImport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const uid = useId()
  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 300)
    return () => clearTimeout(t)
  }, [text])
  useEffect(() => {
    if (!open) return
    let live = true
    mermaidToBoard(debounced)
      .then((r) => { if (live) { setParsed(r); setError(null) } })
      .catch((err: Error) => { if (live) { setParsed(null); setError(err.message) } })
    return () => { live = false }
  }, [debounced, open])

  const counts = parsed && (() => {
    const frames = parsed.board.nodes.filter((n) => n.data?.type === 'frame').length
    const shapes = parsed.board.nodes.length - frames
    return `Adds ${shapes} ${shapes === 1 ? 'shape' : 'shapes'}, ${parsed.board.edges.length} ${parsed.board.edges.length === 1 ? 'connector' : 'connectors'}${frames ? ` and ${frames} ${frames === 1 ? 'frame' : 'frames'}` : ''}.`
  })()

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Insert from Mermaid"
      width={880}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button intent="primary" disabled={!parsed || debounced !== text} onClick={() => { if (parsed) { onInsert(parsed); onOpenChange(false) } }}>Add to board</Button>
        </>
      }
    >
      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <Field label="Mermaid" description="A flowchart (or graph), sequenceDiagram or erDiagram. It becomes notes, shapes and connectors you can edit.">
            <TextArea rows={14} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="font-mono [font-variant-ligatures:none]" aria-describedby={`${uid}-result`} />
          </Field>
          <div className="flex flex-wrap items-center gap-1 text-2xs text-fg-muted">
            Start from:
            {(Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]).map((k) => <Button key={k} size="sm" variant="secondary" onClick={() => setText(SAMPLES[k])}>{k}</Button>)}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-2xs font-medium text-fg-muted">Preview</span>
          {debounced.trim() && <MermaidDiagram code={debounced} label="Preview of the Mermaid diagram" showSource={false} />}
          <div id={`${uid}-result`} role="status" className="text-xs">
            {error ? <p className="text-danger-text">{error}</p> : counts ? <p className="text-fg">{counts}</p> : <p className="text-fg-muted">Reading…</p>}
            {parsed && parsed.warnings.length > 0 && (
              <ul className="mt-1 list-disc pl-4 text-2xs text-fg-muted">{parsed.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  )
}

/** The board, or the selection, as Mermaid text to copy or download. */
export function MermaidExportDialog({ open, onOpenChange, board, selected, title }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  board: WhiteboardBoard
  selected: string[]
  title: string
}) {
  const [onlySelected, setOnlySelected] = useState(selected.length > 0)
  const [copied, setCopied] = useState(false)
  const downloads = useDownload()
  useEffect(() => { if (open) { setOnlySelected(selected.length > 0); setCopied(false) } }, [open, selected.length])
  const { text, lost } = open ? boardToMermaid(board, onlySelected && selected.length ? { ids: selected } : {}) : { text: '', lost: [] }
  const file = `${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'whiteboard'}.mmd`
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Export as Mermaid"
      width={640}
      footer={
        <>
          {!downloads.off && <Button variant="secondary" icon={Download} onClick={() => void downloads.save(file, text, 'text/plain;charset=utf-8')}>Download {file}</Button>}
          <Button
            intent="primary"
            icon={copied ? Check : Copy}
            onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false)) }}
          >
            {copied ? 'Copied' : 'Copy Mermaid'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {selected.length > 0 && (
          <Checkbox checked={onlySelected} onCheckedChange={(v) => setOnlySelected(!!v)}>Only the selection ({selected.length} {selected.length === 1 ? 'item' : 'items'})</Checkbox>
        )}
        <Field label="Mermaid text" description="Paste it into a wiki page, a README or anything that draws Mermaid. Insert from Mermaid brings it back as shapes.">
          <TextArea readOnly rows={12} value={text} className="font-mono [font-variant-ligatures:none]" onFocus={(e) => e.currentTarget.select()} />
        </Field>
        <div className="text-2xs text-fg-muted">
          <p className="font-medium">Not kept:</p>
          <ul className="list-disc pl-4">{lost.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
        <p role="status" className="sr-only">{copied ? 'Mermaid text copied.' : ''}</p>
        {downloads.alert}
      </div>
    </Dialog>
  )
}
