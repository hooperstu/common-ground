import { Truncated } from './Tooltip'
import { Fragment, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, CircleAlert, CircleCheck, GitMerge } from 'lucide-react'
import clsx from 'clsx'
import { Button, ButtonGroup } from './Button'
import { Tag } from './Tag'
import { Callout } from './Callout'
import { Radio, RadioGroup } from './Toggles'
import { CodeEditor, type CodeLanguage } from './CodeEditor'
import { applyMerge, compareLines, conflictCount, diffBlocks, diffLines, diffStats, merge3, type DiffBlock, type DiffLine, type MergeChunk, type MergeResolution } from './textDiff'
import { parsePatch, patchGaps, patchStats, type DiffFileStatus, type ParsedPatch } from './patch'

/* ---- Shared ---------------------------------------------------------------- */

const MARK = {
  add: { sign: '+', word: 'Added', row: 'bg-success-soft' },
  del: { sign: '−', word: 'Removed', row: 'bg-danger-soft' },
  same: { sign: '', word: '', row: '' },
} as const

const num = 'select-none px-2 text-right align-top whitespace-nowrap text-fg-muted'
const code = 'px-2 align-top font-mono whitespace-pre-wrap break-words text-fg'

/** "+3 −1", with words for screen readers. */
function Counts({ added, removed }: { added: number; removed: number }) {
  return (
    <span data-numeric className="inline-flex shrink-0 gap-1.5 font-mono text-2xs">
      <span className="text-success-text" aria-hidden>+{added}</span>
      <span className="text-danger-text" aria-hidden>−{removed}</span>
      <span className="sr-only">{added} added, {removed} removed</span>
    </span>
  )
}

/** Step focus through `[data-stop]` targets inside `root`, from the one holding focus (or the top). */
function step(root: HTMLElement | null, dir: 1 | -1, selector = '[data-stop]') {
  if (!root) return
  const stops = [...root.querySelectorAll<HTMLElement>(selector)]
  if (!stops.length) return
  const at = stops.findIndex((s) => s.contains(document.activeElement))
  const next = at < 0 ? (dir === 1 ? 0 : stops.length - 1) : Math.min(stops.length - 1, Math.max(0, at + dir))
  stops[next].focus()
  stops[next].scrollIntoView?.({ block: 'center', behavior: 'smooth' })
}

/** A file list: one button per file, scrolling to it. */
function FileList({ label, items, onPick }: { label: string; items: { path: string; meta: ReactNode }[]; onPick: (i: number) => void }) {
  return (
    <nav aria-label={label} className="min-w-0 shrink-0 rounded-md border border-line bg-surface-1 md:w-60">
      <ul className="flex flex-col py-1">
        {items.map((f, i) => (
          <li key={f.path}>
            <button type="button" onClick={() => onPick(i)} className="flex w-full min-w-0 items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-surface-hover">
              <Truncated><span className="min-w-0 flex-1 truncate font-mono text-2xs text-fg">{f.path}</span></Truncated>
              {f.meta}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

const focusHeading = (root: HTMLElement | null, i: number) => {
  const h = root?.querySelectorAll<HTMLElement>('[data-file-heading]')[i]
  h?.focus()
  h?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
}

/* ---- DiffView --------------------------------------------------------------- */

type DiffFileCommon = {
  /** Shown as the file's heading; unique within the view. */
  path: string
  /**
   * What happened to the file, shown as a tag. Left out, it is worked out:
   * from the patch's own headers, or from an empty before or after.
   */
  status?: DiffFileStatus
  /** The old path of a renamed file, shown as "from …". A patch's `rename from` fills it in when left out. */
  oldPath?: string
  /** Extra content for the file's header row, after the path (a cell kind, field tags). */
  header?: ReactNode
}

/**
 * One file of a DiffView: either the whole old and new text (`before`,
 * `after`), which the view diffs itself, or a unified diff (`patch`) as git
 * and most stores answer it, with line numbers from its hunk headers.
 */
export type DiffFile = DiffFileCommon & (
  | {
    /** The old text. '' for a new file. */
    before: string
    /** The new text. '' for a deleted file. */
    after: string
    patch?: never
  }
  | {
    /** Unified diff text for this one file: `@@ -a,b +c,d @@` hunks, with or without git headers. */
    patch: string
    before?: never
    after?: never
  }
)

export type DiffMode = 'split' | 'inline'

export type DiffViewProps = {
  files: DiffFile[]
  /** Accessible name of the whole view ("Changes in revision 12"). */
  label: string
  /** Side by side ('split') or one column ('inline'). Controlled with onModeChange. */
  mode?: DiffMode
  defaultMode?: DiffMode
  onModeChange?: (mode: DiffMode) => void
  /** Unchanged lines shown around each change. The rest fold away. (A patch brings its own context.) */
  context?: number
  /** Names of the two sides, for the side-by-side headers. */
  beforeLabel?: string
  afterLabel?: string
  className?: string
}

type Prepared =
  | { kind: 'text'; lines: DiffLine[]; coarse: boolean; stats: { added: number; removed: number } }
  | { kind: 'patch'; parsed: ParsedPatch; stats: { added: number; removed: number } }

function prepare(f: DiffFile): Prepared {
  if (typeof f.patch === 'string') {
    const parsed = parsePatch(f.patch)
    return { kind: 'patch', parsed, stats: patchStats(parsed) }
  }
  const { lines, coarse } = compareLines(f.before ?? '', f.after ?? '')
  return { kind: 'text', lines, coarse, stats: diffStats(lines) }
}

const STATUS_WORD: Record<DiffFileStatus, string> = { modified: 'Changed', added: 'Added', removed: 'Deleted', renamed: 'Renamed', binary: 'Binary' }

type Pair = { left?: DiffLine; right?: DiffLine }

/** A change block side by side: removals beside the additions that replace them. */
function pairUp(lines: DiffLine[]): Pair[] {
  const dels = lines.filter((l) => l.kind === 'del')
  const adds = lines.filter((l) => l.kind === 'add')
  return Array.from({ length: Math.max(dels.length, adds.length) }, (_, i) => ({ left: dels[i], right: adds[i] }))
}

function Side({ line, right }: { line?: DiffLine; right?: boolean }) {
  if (!line) return <><td className={clsx(num, 'bg-surface-2', right && 'border-l border-line')} /><td className="bg-surface-2" /></>
  const m = MARK[line.kind]
  const n = line.kind === 'add' || (right && line.kind === 'same') ? (line as { new: number }).new : (line as { old: number }).old
  return (
    <>
      <td className={clsx(num, m.row, right && 'border-l border-line')}>{n}</td>
      <td className={clsx(code, m.row)}>
        {m.sign && <><span aria-hidden className="mr-1 select-none text-fg-muted">{m.sign}</span><span className="sr-only">{m.word}: </span></>}
        {line.text}
      </td>
    </>
  )
}

function InlineRow({ line }: { line: DiffLine }) {
  const m = MARK[line.kind]
  return (
    <tr className={m.row}>
      <td className={num}>{line.kind !== 'add' ? line.old : ''}</td>
      <td className={num}>{line.kind !== 'del' ? line.new : ''}</td>
      <td className={code}>
        <span aria-hidden className="mr-1 inline-block w-2 select-none text-fg-muted">{m.sign}</span>
        {m.word && <span className="sr-only">{m.word}: </span>}
        {line.text}
      </td>
    </tr>
  )
}

const range = (ls: DiffLine[]) => {
  const n = ls.map((l) => (l.kind === 'add' ? l.new : l.old))
  return n.length > 1 ? `lines ${n[0]} to ${n[n.length - 1]}` : `line ${n[0]}`
}

/** A change or context block's rows, as one row group; a change is a Previous/Next stop. */
function BlockBody({ block, mode, changes }: { block: Exclude<DiffBlock, { kind: 'gap' }>; mode: DiffMode; changes: number }) {
  const isChange = block.kind === 'change'
  return (
    <tbody
      data-stop={isChange || undefined}
      tabIndex={isChange ? -1 : undefined}
      aria-label={isChange ? `Change ${block.index + 1} of ${changes}, ${range(block.lines)}` : undefined}
      className={isChange ? 'focus:outline-2 focus:-outline-offset-2 focus:outline-focus' : undefined}
    >
      {mode === 'inline'
        ? block.lines.map((l, j) => <InlineRow key={j} line={l} />)
        : isChange
          ? pairUp(block.lines).map((p, j) => <tr key={j}><Side line={p.left} /><Side line={p.right} right /></tr>)
          : block.lines.map((l, j) => <tr key={j}><Side line={l} /><Side line={l} right /></tr>)}
    </tbody>
  )
}

/** The table frame both kinds of file share: columns, caption, side headers. */
function DiffTable({ path, changes, mode, beforeLabel, afterLabel, children }: { path: string; changes: number; mode: DiffMode; beforeLabel: string; afterLabel: string; children: ReactNode }) {
  return (
    <table className="w-full table-fixed border-collapse text-2xs leading-5">
      {mode === 'split'
        ? <colgroup><col className="w-10" /><col /><col className="w-10" /><col /></colgroup>
        : <colgroup><col className="w-10" /><col className="w-10" /><col /></colgroup>}
      <caption className="sr-only">{path}: {changes} {changes === 1 ? 'change' : 'changes'}</caption>
      <thead className={mode === 'split' ? 'border-b border-line text-fg-muted' : 'sr-only'}>
        {mode === 'split' ? (
          <tr><th colSpan={2} scope="colgroup" className="px-2 py-1 text-left font-medium">{beforeLabel}</th><th colSpan={2} scope="colgroup" className="border-l border-line px-2 py-1 text-left font-medium">{afterLabel}</th></tr>
        ) : (
          <tr><th scope="col">Old line</th><th scope="col">New line</th><th scope="col">Text</th></tr>
        )}
      </thead>
      {children}
    </table>
  )
}

/** A full-width note row ("12 unchanged lines", "No newline at end of file"). */
function NoteRow({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tbody>
      <tr className="bg-surface-2">
        <td colSpan={cols} className="px-2 py-0.5 text-2xs text-fg-muted">{children}</td>
      </tr>
    </tbody>
  )
}

type BodyProps = { path: string; mode: DiffMode; context: number; beforeLabel: string; afterLabel: string }

function TextBody({ lines, path, mode, context, beforeLabel, afterLabel }: BodyProps & { lines: DiffLine[] }) {
  const blocks = useMemo(() => diffBlocks(lines, context), [lines, context])
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())
  const changes = blocks.filter((b) => b.kind === 'change').length
  const cols = mode === 'split' ? 4 : 3
  if (lines.length === 0) return <p className="px-3 py-3 text-xs text-fg-muted">Empty file.</p>
  return (
    <DiffTable path={path} changes={changes} mode={mode} beforeLabel={beforeLabel} afterLabel={afterLabel}>
      {blocks.map((b, i) => {
        if (b.kind === 'gap' && !open.has(i)) {
          return (
            <tbody key={i}>
              <tr className="bg-surface-2">
                <td colSpan={cols} className="px-2 py-0.5">
                  <button type="button" className="text-2xs text-primary-text hover:underline" onClick={() => setOpen((s) => new Set(s).add(i))}>
                    Show {b.lines.length} unchanged {b.lines.length === 1 ? 'line' : 'lines'}
                  </button>
                </td>
              </tr>
            </tbody>
          )
        }
        return <BlockBody key={i} block={b.kind === 'gap' ? { kind: 'context', lines: b.lines } : b} mode={mode} changes={changes} />
      })}
    </DiffTable>
  )
}

function PatchBody({ parsed, path, mode, beforeLabel, afterLabel }: BodyProps & { parsed: ParsedPatch }) {
  const [closed, setClosed] = useState<ReadonlySet<number>>(new Set())
  // Each hunk cut into change and context blocks (no folding inside: the patch chose its context).
  const hunks = useMemo(() => {
    let offset = 0
    return parsed.hunks.map((h) => {
      const blocks = diffBlocks(h.lines, h.lines.length).map((b) => (b.kind === 'change' ? { ...b, index: b.index + offset } : b))
      offset += blocks.filter((b) => b.kind === 'change').length
      return blocks
    })
  }, [parsed])
  const gaps = useMemo(() => patchGaps(parsed), [parsed])
  const changes = hunks.reduce((n, bs) => n + bs.filter((b) => b.kind === 'change').length, 0)
  const cols = mode === 'split' ? 4 : 3
  if (parsed.error) {
    return (
      <div className="p-3">
        <Callout intent="danger" title="This patch can't be shown">{parsed.error}</Callout>
      </div>
    )
  }
  if (parsed.status === 'binary') return <p className="px-3 py-3 text-xs text-fg-muted">Binary file: there are no lines to compare.</p>
  if (!parsed.hunks.length) return <p className="px-3 py-3 text-xs text-fg-muted">No line changes.</p>
  const toggle = (k: number) => setClosed((s) => {
    const n = new Set(s)
    if (n.has(k)) n.delete(k)
    else n.add(k)
    return n
  })
  return (
    <DiffTable path={path} changes={changes} mode={mode} beforeLabel={beforeLabel} afterLabel={afterLabel}>
      {parsed.hunks.map((h, k) => {
        const open = !closed.has(k)
        const n = h.lines.length
        return (
          <Fragment key={k}>
            {gaps[k] > 0 && <NoteRow cols={cols}>{gaps[k]} unchanged {gaps[k] === 1 ? 'line' : 'lines'}</NoteRow>}
            <tbody>
              <tr className="border-y border-line bg-surface-2">
                <td colSpan={cols} className="px-1 py-0.5">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggle(k)}
                    className="flex w-full min-w-0 items-center gap-1 rounded-sm px-1 text-left font-mono text-2xs text-fg-muted hover:bg-surface-hover"
                  >
                    <ChevronRight size={12} aria-hidden className={clsx('shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none', open && 'rotate-90')} />
                    <Truncated><span className="min-w-0 truncate">{h.header}</span></Truncated>
                    {!open && <span className="ml-auto shrink-0 font-sans">{n} {n === 1 ? 'line' : 'lines'} hidden</span>}
                  </button>
                </td>
              </tr>
            </tbody>
            {open && (
              <>
                {hunks[k].map((b, j) => <BlockBody key={j} block={b.kind === 'gap' ? { kind: 'context', lines: b.lines } : b} mode={mode} changes={changes} />)}
                {(h.noNewline.old || h.noNewline.new) && (
                  <NoteRow cols={cols}>
                    No newline at end of {h.noNewline.old && h.noNewline.new ? 'either version' : h.noNewline.old ? `the ${beforeLabel.toLowerCase()} version` : `the ${afterLabel.toLowerCase()} version`}
                  </NoteRow>
                )}
              </>
            )}
          </Fragment>
        )
      })}
    </DiffTable>
  )
}

function FileDiff({ file, prepared, mode, context, beforeLabel, afterLabel }: { file: DiffFile; prepared: Prepared; mode: DiffMode; context: number; beforeLabel: string; afterLabel: string }) {
  const headingId = useId()
  const { stats } = prepared
  const oldPath = file.oldPath ?? (prepared.kind === 'patch' && prepared.parsed.status === 'renamed' ? prepared.parsed.oldPath : undefined)
  const derived: DiffFileStatus | 'unchanged' = prepared.kind === 'patch'
    ? prepared.parsed.status ?? 'modified'
    : file.before === '' && file.after !== '' ? 'added' : file.after === '' && file.before !== '' ? 'removed' : stats.added || stats.removed ? 'modified' : 'unchanged'
  const status = file.status ?? derived
  const body: BodyProps = { path: file.path, mode, context, beforeLabel, afterLabel }
  return (
    <section aria-labelledby={headingId} className="min-w-0 overflow-hidden rounded-md border border-line bg-surface-1">
      <header className="flex min-h-header flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        <Truncated><h3 id={headingId} data-file-heading tabIndex={-1} className="min-w-0 flex-1 truncate font-mono text-xs font-medium text-fg">{file.path}</h3></Truncated>
        {oldPath && oldPath !== file.path && <Truncated><span className="min-w-0 truncate font-mono text-2xs text-fg-muted">from {oldPath}</span></Truncated>}
        {file.header}
        <Tag>{status === 'unchanged' ? 'Unchanged' : STATUS_WORD[status]}</Tag>
        <Counts {...stats} />
      </header>
      {status === 'binary' && !(prepared.kind === 'patch' && prepared.parsed.error)
        ? <p className="px-3 py-3 text-xs text-fg-muted">Binary file: there are no lines to compare.</p>
        : prepared.kind === 'patch'
          ? <PatchBody parsed={prepared.parsed} {...body} />
          : (
            <>
              {prepared.coarse && <p className="border-b border-line px-3 py-2 text-xs text-fg-muted">These versions are too different to compare line by line. All the old lines show as removed and all the new ones as added.</p>}
              <TextBody lines={prepared.lines} {...body} />
            </>
          )}
    </section>
  )
}

/**
 * Line diffs of one or more files: side by side or inline, with added and
 * removed counts, a file list, and Previous/Next change. A file is either its
 * whole before and after text, whose unchanged runs fold away around the
 * changes, or a unified diff (patch), whose hunks are collapsible blocks
 * separated by "n unchanged lines".
 */
export function DiffView({ files, label, mode: modeProp, defaultMode = 'split', onModeChange, context = 3, beforeLabel = 'Before', afterLabel = 'After', className }: DiffViewProps) {
  const [own, setOwn] = useState<DiffMode>(defaultMode)
  const mode = modeProp ?? own
  const setMode = (m: DiffMode) => {
    if (modeProp === undefined) setOwn(m)
    onModeChange?.(m)
  }
  const root = useRef<HTMLDivElement>(null)
  const prepared = useMemo(() => files.map(prepare), [files])
  const total = prepared.reduce((t, p) => ({ added: t.added + p.stats.added, removed: t.removed + p.stats.removed }), { added: 0, removed: 0 })
  return (
    <div ref={root} role="region" aria-label={label} className={clsx('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-1 p-2">
        <span className="text-xs text-fg-muted">{files.length} {files.length === 1 ? 'file' : 'files'}</span>
        <Counts {...total} />
        <span className="flex-1" />
        <ButtonGroup>
          <Button size="sm" variant="secondary" aria-pressed={mode === 'split'} active={mode === 'split'} onClick={() => setMode('split')}>Side by side</Button>
          <Button size="sm" variant="secondary" aria-pressed={mode === 'inline'} active={mode === 'inline'} onClick={() => setMode('inline')}>Inline</Button>
        </ButtonGroup>
        <Button size="sm" variant="secondary" icon={ArrowUp} onClick={() => step(root.current, -1)}>Previous change</Button>
        <Button size="sm" variant="secondary" icon={ArrowDown} onClick={() => step(root.current, 1)}>Next change</Button>
      </div>
      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-start">
        {files.length > 1 && (
          <FileList label="Files" items={files.map((f, i) => ({ path: f.path, meta: <Counts {...prepared[i].stats} /> }))} onPick={(i) => focusHeading(root.current, i)} />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {files.map((f, i) => <FileDiff key={f.path} file={f} prepared={prepared[i]} mode={mode} context={context} beforeLabel={beforeLabel} afterLabel={afterLabel} />)}
        </div>
      </div>
    </div>
  )
}

/* ---- MergeView -------------------------------------------------------------- */

export type MergeFile = {
  path: string
  /** The common ancestor both sides started from. */
  base: string
  /** This side's text (your line). */
  ours: string
  /** The other side's text (main). */
  theirs: string
}

export type MergeResult = { path: string; text: string }

export type MergeViewProps = {
  files: MergeFile[]
  /** Accessible name of the view ("Merge your line into main"). */
  label: string
  /** Names of the sides, used in headings and choices. */
  oursLabel?: string
  theirsLabel?: string
  baseLabel?: string
  /** Every conflict is settled and Merge was pressed: the merged text of each file. */
  onMerge: (files: MergeResult[]) => void
  /** Text of the merge button. */
  mergeLabel?: string
  /** Comment syntax and indentation for hand edits. */
  language?: CodeLanguage
  /** Merged lines shown around each conflict; the rest fold away. */
  context?: number
  /** Busy while the merge is being saved. */
  merging?: boolean
  className?: string
}

type Resolutions = Record<string, Record<number, MergeResolution | undefined>>

function Lines({ lines, mark, empty, wrap }: { lines: string[]; mark?: ReadonlySet<number>; empty?: string; wrap?: boolean }) {
  if (!lines.length) return empty ? <p className="px-2 py-1 text-2xs text-fg-muted">{empty}</p> : null
  return (
    <div className={clsx('py-0.5 text-2xs leading-5', !wrap && 'overflow-x-auto')}>
      {lines.map((l, i) => (
        <div key={i} className={clsx('px-2 font-mono text-fg', wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre', mark?.has(i) && 'bg-success-soft')}>
          {mark?.has(i) && <span className="sr-only">Changed: </span>}
          {l || ' '}
        </div>
      ))}
    </div>
  )
}

/** Indexes of `side` lines that aren't in `base`. */
const changedLines = (base: string[], side: string[]) => {
  const set = new Set<number>()
  let i = 0
  for (const l of diffLines(base.join('\n'), side.join('\n'))) {
    if (l.kind === 'add') set.add(i)
    if (l.kind !== 'del') i++
  }
  return set
}

function Conflict({ chunk, total, path, value, onChange, labels, language }: {
  chunk: Extract<MergeChunk, { kind: 'conflict' }>
  total: number
  path: string
  value: MergeResolution | undefined
  onChange: (r: MergeResolution) => void
  labels: { ours: string; theirs: string; base: string }
  language?: CodeLanguage
}) {
  const id = useId()
  const [draft, setDraft] = useState(() => (value?.pick === 'edit' ? value.text : chunk.ours.join('\n')))
  const oursMarks = useMemo(() => changedLines(chunk.base, chunk.ours), [chunk])
  const theirsMarks = useMemo(() => changedLines(chunk.base, chunk.theirs), [chunk])
  const title = `Conflict ${chunk.index + 1} of ${total}`
  const resolvedWord = value ? (value.pick === 'edit' ? 'edited' : value.pick === 'ours' ? labels.ours : labels.theirs) : null
  return (
    <section aria-labelledby={`${id}-h`} className="@container border-y border-line bg-surface-0">
      <header className="flex flex-wrap items-center gap-2 px-3 py-1.5">
        <h4 id={`${id}-h`} data-conflict tabIndex={-1} data-unresolved={!value || undefined} className="text-xs font-semibold text-fg" aria-label={`${title} in ${path}`}>{title}</h4>
        {value ? <Tag intent="success" icon={CircleCheck}>Resolved: {resolvedWord}</Tag> : <Tag intent="warning" icon={CircleAlert}>Unresolved</Tag>}
      </header>
      <div className="grid gap-px border-t border-line bg-line @2xl:grid-cols-3">
        {([['base', chunk.base, undefined], ['ours', chunk.ours, oursMarks], ['theirs', chunk.theirs, theirsMarks]] as const).map(([k, ls, marks]) => (
          <div key={k} className="min-w-0 bg-surface-1">
            <div className={clsx('border-b border-line px-2 py-1 text-2xs font-medium', k === 'base' ? 'text-fg-muted' : 'text-fg')}>{labels[k]}</div>
            <Lines wrap lines={ls} mark={marks} empty={k === 'base' ? 'No lines here before.' : `No lines: ${labels[k].toLowerCase()} removed them.`} />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 border-t border-line px-3 py-2">
        <RadioGroup
          orientation="horizontal"
          aria-label={`Resolve ${title.toLowerCase()}`}
          value={value?.pick ?? ''}
          onValueChange={(v) => onChange(v === 'edit' ? { pick: 'edit', text: draft } : { pick: v as 'ours' | 'theirs' })}
          className="flex-wrap gap-x-4 gap-y-1.5"
        >
          <Radio value="ours">Keep {labels.ours.toLowerCase()}</Radio>
          <Radio value="theirs">Take {labels.theirs.toLowerCase()}</Radio>
          <Radio value="edit">Edit by hand</Radio>
        </RadioGroup>
        {value?.pick === 'edit' && (
          <CodeEditor
            aria-label={`Merged text for ${title.toLowerCase()}`}
            value={draft}
            onChange={(t) => { setDraft(t); onChange({ pick: 'edit', text: t }) }}
            language={language}
            lineNumbers
            minHeight="4rem"
            maxHeight="20rem"
          />
        )}
      </div>
    </section>
  )
}

function CleanLines({ lines, from, labels, foldTop, foldBottom, context }: {
  lines: string[]
  from: Extract<MergeChunk, { kind: 'clean' }>['from']
  labels: { ours: string; theirs: string }
  /** Nothing to keep above (no conflict there), so the top can fold. */
  foldTop: boolean
  foldBottom: boolean
  context: number
}) {
  const [open, setOpen] = useState(false)
  const note = from === 'ours' ? `From ${labels.ours.toLowerCase()}` : from === 'theirs' ? `From ${labels.theirs.toLowerCase()}` : from === 'both' ? 'Same change on both sides' : null
  // Lines next to a conflict stay in view; the rest folds behind a button.
  const head = foldTop ? [] : lines.slice(0, context)
  const tail = foldBottom ? [] : lines.slice(Math.max(head.length, lines.length - context))
  const hidden = lines.length - head.length - tail.length
  const fold = !open && hidden > 1
  return (
    <div className={clsx(from !== 'base' && 'border-l-2 border-line-strong')}>
      {note && <div className="px-2 pt-1 text-2xs text-fg-muted">{note}</div>}
      {fold ? (
        <>
          {head.length > 0 && <Lines lines={head} />}
          <div className="bg-surface-2 px-2 py-0.5">
            <button type="button" className="text-2xs text-primary-text hover:underline" onClick={() => setOpen(true)}>
              Show {hidden} {hidden === 1 ? 'line' : 'lines'} merged without conflict
            </button>
          </div>
          {tail.length > 0 && <Lines lines={tail} />}
        </>
      ) : (
        <Lines lines={lines} />
      )}
    </div>
  )
}

/**
 * A three-way merge: for each file, base, ours and theirs, with the changes
 * that merge cleanly applied and each conflict to settle by keeping ours,
 * taking theirs or editing by hand. Merge stays off until nothing is left,
 * and says how many are.
 */
export function MergeView({
  files, label, oursLabel = 'Yours', theirsLabel = 'Theirs', baseLabel = 'Base', onMerge, mergeLabel = 'Merge', language, context = 3, merging, className,
}: MergeViewProps) {
  const root = useRef<HTMLDivElement>(null)
  const reasonId = useId()
  const merges = useMemo(() => files.map((f) => ({ file: f, chunks: merge3(f.base, f.ours, f.theirs) })), [files])
  const [res, setRes] = useState<Resolutions>({})
  const labels = { ours: oursLabel, theirs: theirsLabel, base: baseLabel }
  const left = (path: string, chunks: MergeChunk[]) => chunks.filter((c) => c.kind === 'conflict' && !res[path]?.[c.index]).length
  const total = merges.reduce((n, m) => n + conflictCount(m.chunks), 0)
  const unresolved = merges.reduce((n, m) => n + left(m.file.path, m.chunks), 0)
  const status = total === 0 ? 'No conflicts: everything merges cleanly.' : unresolved === 0 ? `All ${total} ${total === 1 ? 'conflict' : 'conflicts'} resolved.` : `${unresolved} of ${total} ${total === 1 ? 'conflict' : 'conflicts'} unresolved.`
  const merge = () => {
    const out: MergeResult[] = []
    for (const m of merges) {
      const text = applyMerge(m.chunks, res[m.file.path] ?? {}, [m.file.base, m.file.ours, m.file.theirs].some((t) => t.endsWith('\n')))
      if (text === null) return
      out.push({ path: m.file.path, text })
    }
    onMerge(out)
  }
  return (
    <div ref={root} role="region" aria-label={label} className={clsx('flex min-w-0 flex-col gap-3', className)}>
      <div className="sticky top-0 z-(--layer-sticky) flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface-1 p-2">
        <p role="status" className="text-xs text-fg">{status}</p>
        <span className="flex-1" />
        {total > 0 && (
          <>
            <Button size="sm" variant="secondary" icon={ArrowUp} onClick={() => step(root.current, -1, '[data-conflict]')}>Previous conflict</Button>
            <Button size="sm" variant="secondary" icon={ArrowDown} onClick={() => step(root.current, 1, '[data-conflict]')}>Next conflict</Button>
          </>
        )}
        <Button size="sm" intent="primary" icon={GitMerge} disabled={unresolved > 0 || merging} aria-describedby={unresolved > 0 ? reasonId : undefined} onClick={merge}>
          {merging ? 'Merging…' : mergeLabel}
        </Button>
        {unresolved > 0 && <span id={reasonId} className="w-full text-right text-2xs text-fg-muted">Resolve {unresolved === 1 ? 'the last conflict' : `all ${unresolved} conflicts`} to merge.</span>}
      </div>
      <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-start">
        {files.length > 1 && (
          <FileList
            label="Files"
            items={merges.map((m) => {
              const n = conflictCount(m.chunks)
              const l = left(m.file.path, m.chunks)
              return { path: m.file.path, meta: n === 0 ? <span className="text-2xs text-fg-muted">Clean</span> : l === 0 ? <Tag intent="success" icon={CircleCheck}>Resolved</Tag> : <Tag intent="warning" icon={CircleAlert}>{l} left</Tag> }
            })}
            onPick={(i) => focusHeading(root.current, i)}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {merges.map(({ file, chunks }) => {
            const n = conflictCount(chunks)
            const l = left(file.path, chunks)
            return (
              <section key={file.path} aria-label={file.path} className="min-w-0 overflow-hidden rounded-md border border-line bg-surface-1">
                <header className="flex min-h-header flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
                  <Truncated><h3 data-file-heading tabIndex={-1} className="min-w-0 flex-1 truncate font-mono text-xs font-medium text-fg">{file.path}</h3></Truncated>
                  {n === 0 ? <Tag>Merges cleanly</Tag> : l === 0 ? <Tag intent="success" icon={CircleCheck}>Resolved</Tag> : <Tag intent="warning" icon={CircleAlert}>{l} of {n} unresolved</Tag>}
                </header>
                {chunks.length === 0 && <p className="px-3 py-3 text-xs text-fg-muted">Empty file.</p>}
                {chunks.map((c, i) =>
                  c.kind === 'conflict' ? (
                    <Conflict
                      key={i}
                      chunk={c}
                      total={n}
                      path={file.path}
                      value={res[file.path]?.[c.index]}
                      onChange={(r) => setRes((s) => ({ ...s, [file.path]: { ...s[file.path], [c.index]: r } }))}
                      labels={labels}
                      language={language}
                    />
                  ) : (
                    <CleanLines key={i} lines={c.lines} from={c.from} labels={labels} context={context} foldTop={i === 0 || chunks[i - 1].kind !== 'conflict'} foldBottom={i === chunks.length - 1 || chunks[i + 1].kind !== 'conflict'} />
                  ),
                )}
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}

