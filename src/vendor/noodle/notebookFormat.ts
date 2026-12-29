/**
 * Jupyter's file format (nbformat 4) to and from Noodle notebook cells, so a
 * notebook opens in Jupyter, VS Code or Colab and theirs open here.
 */
import type { NotebookCell, NotebookOutput } from './Notebook'

type Multiline = string | string[]
type IpynbOutput =
  | { output_type: 'stream'; name: 'stdout' | 'stderr'; text: Multiline }
  | { output_type: 'error'; ename: string; evalue: string; traceback: string[] }
  | { output_type: 'display_data' | 'execute_result'; data: Record<string, unknown>; metadata?: Record<string, unknown>; execution_count?: number | null }
type IpynbCell = {
  cell_type: 'code' | 'markdown' | 'raw'
  id?: string
  source: Multiline
  metadata?: Record<string, unknown>
  outputs?: IpynbOutput[]
  execution_count?: number | null
}
export type Ipynb = { nbformat: number; nbformat_minor: number; metadata: Record<string, unknown>; cells: IpynbCell[] }

const join = (m: Multiline | undefined) => (Array.isArray(m) ? m.join('') : m ?? '')
/** nbformat stores text as lines that keep their newline. */
const lines = (s: string): string[] => (s === '' ? [] : s.split(/(?<=\n)/))

const TEXT_MIME = /^(text\/|image\/svg\+xml$)/

/** Cells to an nbformat 4.5 notebook. `metadata` is the notebook's (kernelspec, language_info). */
export function toIpynb(cells: readonly NotebookCell[], metadata: Record<string, unknown> = {}): Ipynb {
  return {
    nbformat: 4,
    nbformat_minor: 5,
    metadata,
    cells: cells.map((c): IpynbCell => {
      const meta: Record<string, unknown> = { ...c.metadata }
      if (c.language) meta.vscode = { ...(meta.vscode as object), languageId: c.language }
      if (c.outputsCollapsed) meta.jupyter = { ...(meta.jupyter as object), outputs_hidden: true }
      if (c.inputCollapsed) meta.jupyter = { ...(meta.jupyter as object), source_hidden: true }
      if (c.kind !== 'code') return { cell_type: c.kind, id: c.id, metadata: meta, source: lines(c.source) }
      return {
        cell_type: 'code',
        id: c.id,
        metadata: meta,
        source: lines(c.source),
        execution_count: c.executionCount ?? null,
        outputs: (c.outputs ?? []).map((o): IpynbOutput => {
          if (o.type === 'stream') return { output_type: 'stream', name: o.name, text: lines(o.text) }
          if (o.type === 'error') return { output_type: 'error', ename: o.ename, evalue: o.evalue, traceback: o.traceback ?? [] }
          const data = Object.fromEntries(Object.entries(o.data).map(([k, v]) => [k, typeof v === 'string' && TEXT_MIME.test(k) ? lines(v) : v]))
          return o.result
            ? { output_type: 'execute_result', data, metadata: o.metadata ?? {}, execution_count: c.executionCount ?? null }
            : { output_type: 'display_data', data, metadata: o.metadata ?? {} }
        }),
      }
    }),
  }
}

let n = 0
/**
 * An nbformat 4 notebook (parsed JSON, or the file's text) to cells. Throws an
 * Error with a reason a person can read when it isn't one.
 */
export function fromIpynb(input: unknown): { cells: NotebookCell[]; metadata: Record<string, unknown> } {
  let nb = input
  if (typeof nb === 'string') {
    try { nb = JSON.parse(nb) } catch { throw new Error('Not a notebook: the file is not JSON.') }
  }
  const book = nb as Partial<Ipynb>
  if (!book || typeof book !== 'object' || !Array.isArray(book.cells)) throw new Error('Not a notebook: no cells.')
  if (typeof book.nbformat === 'number' && book.nbformat < 4) throw new Error(`Notebook format ${book.nbformat} is too old: save it as format 4 in Jupyter first.`)
  const cells = book.cells.map((c, i): NotebookCell => {
    const { jupyter, vscode, ...rest } = (c.metadata ?? {}) as { jupyter?: { outputs_hidden?: boolean; source_hidden?: boolean }; vscode?: { languageId?: string }; [k: string]: unknown }
    const jup = jupyter ?? {}
    const language = typeof vscode?.languageId === 'string' ? vscode.languageId : undefined
    const kind = c.cell_type === 'markdown' || c.cell_type === 'raw' ? c.cell_type : 'code'
    const base: NotebookCell = {
      id: typeof c.id === 'string' && c.id ? c.id : `imported-${(n++).toString(36)}-${i}`,
      kind,
      source: join(c.source),
      inputCollapsed: jup.source_hidden || undefined,
      ...(Object.keys(rest).length ? { metadata: rest } : {}),
    }
    if (kind !== 'code') return base
    return {
      ...base,
      ...(language ? { language } : {}),
      executionCount: c.execution_count ?? null,
      state: 'idle',
      outputsCollapsed: jup.outputs_hidden || undefined,
      outputs: (c.outputs ?? []).map((o): NotebookOutput => {
        if (o.output_type === 'stream') return { type: 'stream', name: o.name === 'stderr' ? 'stderr' : 'stdout', text: join(o.text) }
        if (o.output_type === 'error') return { type: 'error', ename: o.ename, evalue: o.evalue, traceback: o.traceback }
        const data = Object.fromEntries(Object.entries(o.data ?? {}).map(([k, v]) => [k, Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join('') : v]))
        return { type: 'data', data, metadata: o.metadata, result: o.output_type === 'execute_result' || undefined }
      }),
    }
  })
  return { cells, metadata: (book.metadata ?? {}) as Record<string, unknown> }
}

/**
 * Pasted text as cells, or null when it is neither:
 * - Jupyter JSON: a whole notebook, a list of cells (Jupyter's cell clipboard) or one cell;
 * - a script with cell markers, as Jupyter, VS Code and Spyder write them: `# %%`,
 *   `# %% [markdown]` (its lines' leading `# ` removed) and `# In[ ]:`. Two markers at least,
 *   so ordinary code with one comment stays one paste of text.
 * Cell ids are the file's; give them new ones before inserting beside cells that may share them.
 */
export function cellsFromText(text: string): NotebookCell[] | null {
  const t = text.trim()
  if (t.startsWith('{') || t.startsWith('[')) {
    let v: unknown
    try { v = JSON.parse(t) } catch { return null }
    const list = Array.isArray(v) ? v : (v as { cells?: unknown }).cells ?? ((v as { cell_type?: unknown }).cell_type ? [v] : null)
    if (!Array.isArray(list) || !list.length || !list.every((c) => c && typeof c === 'object' && typeof (c as IpynbCell).cell_type === 'string')) return null
    try { return fromIpynb({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: list }).cells } catch { return null }
  }
  const marker = /^#\s?(%%|In\s*\[[\s\d]*\]:?)(.*)$/
  const all = text.replace(/\r\n?/g, '\n').split('\n')
  if (all.filter((l) => marker.test(l)).length < 2) return null
  const out: NotebookCell[] = []
  let body: string[] | null = null
  let kind: 'code' | 'markdown' = 'code'
  const flush = () => {
    if (body === null) return
    let source = body.join('\n').replace(/^\n+/, '').replace(/\s+$/, '')
    if (kind === 'markdown') source = source.split('\n').map((l) => l.replace(/^#\s?/, '')).join('\n')
    if (source) out.push(kind === 'code' ? { id: `pasted-${(n++).toString(36)}`, kind, source, outputs: [], executionCount: null, state: 'idle' } : { id: `pasted-${(n++).toString(36)}`, kind, source })
  }
  for (const line of all) {
    const m = marker.exec(line)
    if (m) {
      flush()
      body = []
      kind = /\[\s*markdown\s*\]/i.test(m[2] ?? '') ? 'markdown' : 'code'
    } else (body ??= []).push(line)
  }
  flush()
  return out.length ? out : null
}
