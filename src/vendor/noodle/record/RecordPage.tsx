/**
 * The record template: the one layout every record uses (an issue, a wiki page,
 * an asset, a person). The app gives a schema, a record and a change handler;
 * the template places every field by its kind and placement, edits it the
 * system way, and handles saving, validation, undo and unsaved changes.
 *
 *   header      crumbs · icon + title · code, status, header fields, updated · actions, Edit
 *   main        body fields (Markdown, checklists), then tabs: comments, activity, history
 *   side panel  properties (edited in place), then related records
 *
 * Edit mode swaps the title and the text fields for a form with one Save.
 */
import { Truncated } from '../Tooltip'
import { Spinner } from '../Spinner'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal, Pencil } from 'lucide-react'
import { Button } from '../Button'
import { Callout } from '../Callout'
import { Field, TextInput } from '../Input'
import { usePageCommands } from '../pageCommands'
import { ConfirmDialog, Menu, MenuItem, TabPanel, Tabs } from '../Overlays'
import { Timeline, type TimelineItem } from '../Timeline'
import { useToast } from '../Toast'
import { formatDateTime, formatWhen, relativeTime, useNow } from '../time'
import { CommentThread } from './CommentThread'
import { FieldInput, FieldValue, LockedValue, editsInPlace, isEditable, isEmpty, lockReason, placementOf, validateField } from './fields'
import { MarkdownDocument, Outline, markdownOutline } from './Document'
import { MarkdownEditor, type MarkdownCommand, type MarkdownTrigger } from '../MarkdownEditor'
import type { MarkdownComponents, MarkdownMacro } from '../Markdown'
import { PageHeader, PageSection } from './PageHeader'
import { settleRun, transitionsFrom, useTransitions, type RunOptions, type StepUpRequest } from './transitions'
import type { ActivityEntry, ChangeMeta, ChangeResult, CommentEntry, FieldDef, RecordAction, RecordAsk, RecordPatch, RecordSchema, RelationGroup } from './types'
import { StepUpPrompt, STEP_UP_WORDS } from '../PageStates'
import { versionOf, type RecordSource, type Revision } from '../data/source'
import type { RecordDoneHandler } from '../data/hooks'
import { CoverBand, useSaveBackground, type ChosenBackground } from './backgrounds'
import { BackgroundPicker } from '../Background'

export type RecordPageProps<R> = {
  schema: RecordSchema<R>
  record: R
  /**
   * Apply a change. Return an undo to offer one, `{ error }` to refuse with a
   * message, or nothing. Called with one field for in-place edits and with
   * every changed field when the editor saves.
   */
  onChange: (patch: RecordPatch, meta: ChangeMeta) => ChangeResult
  /** Show without any way to change it: an older version, a record the reader may not edit. */
  readOnly?: boolean
  crumbs?: [string, string][]
  /** Commands on this record, beside Edit. The first two show as buttons, the rest in a menu. */
  actions?: RecordAction[]
  comments?: { items: CommentEntry[]; onPost: (text: string) => boolean | string }
  /** What happened to it, newest first. null while it loads: the tabs wait for it, so none moves when its count comes. */
  activity?: ActivityEntry[] | null
  /** Versions, newest first (the first is live). Selecting one calls onSelect; `selected` marks the one being viewed. */
  history?: { items: ActivityEntry[]; selected?: string | null; onSelect?: (id: string) => void; label?: string }
  relations?: RelationGroup[]
  /**
   * Figures about this record that are not fields: a trend, a gauge, a map.
   * Placed in the main column after the body fields. Use ds parts (Card, Stat, Chart).
   */
  figures?: ReactNode
  /** One message above the body: a state the reader must know about ("Viewing version 2 of 4", "Closed 3d ago"). */
  notice?: { intent?: 'primary' | 'info' | 'success' | 'warning' | 'danger'; title: string; body?: ReactNode; action?: ReactNode }
  /**
   * A cover: a chosen background in a band above the header (a wiki page's
   * banner). With onChange the reader can add, change or remove it; text never
   * sits on it, so any image keeps contrast.
   */
  cover?: ChosenBackground
  /**
   * More tabs after comments, activity and history: a record kind's own views
   * (Versions on Timeline, Lineage, Runs). Leave comments out for kinds that
   * have none; rename history with `history.label`.
   */
  tabs?: RecordTab[]
  /** Open in edit mode (a route such as …/edit). */
  editing?: boolean
  onEditingChange?: (editing: boolean) => void
  /**
   * How Markdown fields read and are written: macros, link schemes and parts
   * for MarkdownDocument (body and preview), slash commands and triggers for
   * the MarkdownEditor, and `wrap` around each rendered body (inline comments).
   */
  markdown?: RecordMarkdown
  /** The open tab, controlled (e.g. to open Comments from elsewhere). Pair with onTabChange. */
  tab?: string
  onTabChange?: (tab: string) => void
  /**
   * The record's source (FB-055). When it has `comments`, the Comments tab
   * reads them from it, and posts through `comment` when it has one. When it
   * has `history`, the History tab lists its versions; with `revision`,
   * choosing an older one shows the record as it was, read-only, until "Back
   * to the latest version". The `comments` and `history` props win when given.
   */
  source?: RecordSource<R>
  /**
   * Offer StepUpPrompt when the server refuses a move or action until the
   * person confirms who they are (a `{ error, stepUp: true }` result, from a
   * step-up problem: see SourceError.stepUp). `onContinue` does the check;
   * once it passes the move or action runs again. Without it the refusal is
   * said in the "not done" toast with the server's words.
   */
  stepUp?: { onContinue: () => void | Promise<unknown>; method?: ReactNode; words?: Partial<typeof STEP_UP_WORDS> }
  /**
   * An action offered on the page finished (its run, or the promise it
   * returned, ended without an error), and the page has the record as it
   * then is. `result` is that record. Refresh the panels beside the page here (FB-058).
   */
  onActionDone?: RecordDoneHandler<R>
  /** The same for a transition (a status move) started on the page. `context.action` is the transition's id. */
  onTransition?: RecordDoneHandler<R>
}

/** Markdown options for RecordPage: see RecordPageProps.markdown. */
export type RecordMarkdown = {
  components?: Partial<MarkdownComponents>
  macros?: Record<string, MarkdownMacro>
  allowSchemes?: string[]
  resolveUrl?: (url: string, kind: 'link' | 'image') => string | null
  commands?: MarkdownCommand[]
  triggers?: MarkdownTrigger[]
  /** Around each Markdown body field as read (not while editing). */
  wrap?: (content: ReactNode, fieldKey: string) => ReactNode
}

/** A tab of the record's own: an id, a label, an optional count, and what it shows. */
export type RecordTab = { id: string; label: string; count?: number; content: ReactNode }

const entryItems = (entries: ActivityEntry[], now: Date): TimelineItem[] =>
  entries.map((e) => {
    // Past a week relativeTime is already a date: don't say it twice.
    const rel = relativeTime(e.at, now)
    return { id: e.id, label: e.text, timestamp: e.at, timeLabel: /ago|now/.test(rel) ? `${rel} · ${formatWhen(e.at, now)}` : formatWhen(e.at, now), description: e.by }
  })

function useChange<R>(schema: RecordSchema<R>, onChange: RecordPageProps<R>['onChange']) {
  const toast = useToast()
  return (patch: RecordPatch, summary: string, meta: ChangeMeta) => {
    let result: ChangeResult
    try {
      result = onChange(patch, meta)
    } catch (e) {
      result = { error: e instanceof Error ? e.message : 'The change was not saved.' }
    }
    if (result && typeof result === 'object' && 'error' in result) {
      toast({ title: 'Not saved', description: result.error, intent: 'danger' })
      return false
    }
    toast({ title: summary, intent: 'success', action: typeof result === 'function' ? { label: 'Undo', onClick: result } : undefined })
    void schema
    return true
  }
}

/** Runs an action after its verify check (step-up sign-in, policy); a refusal is said in a toast. */
function useVerifiedRun() {
  const toast = useToast()
  return async (a: RecordAction, reason?: string) => {
    if (a.verify) {
      const ok = await a.verify()
      if (ok !== true) return void toast({ title: `${a.label.replace(/…$/, '')}: not done`, description: typeof ok === 'string' ? ok : 'The check before it runs did not pass.', intent: 'danger' })
    }
    a.run?.(reason)
  }
}

/** Confirm with a typed reason that is recorded: refuses until it is long enough. */
function ReasonDialog({ action, onDone }: { action: RecordAction; onDone: (reason: string) => void; }) {
  const c = action.confirm!
  const r = c.reason!
  const min = r.min ?? 10
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onDone('')}
      title={c.title}
      description={c.body}
      confirmLabel={c.action}
      intent={action.intent === 'danger' ? 'danger' : 'primary'}
      reason={{ label: r.label, description: r.help ?? 'Recorded with the change.', required: min > 0, minLength: min }}
      onConfirm={onDone}
    />
  )
}

/** Options for useActionRunner: a step-up offer, and who hears that an action finished. */
export type ActionRunnerOptions = RunOptions & {
  /** An action finished: its run returned, or its promise resolved, without an error. */
  onDone?: (action: RecordAction) => void
}

/**
 * Runs record actions the system's way, wherever they are offered (a record
 * page's buttons, a board card's menu): confirm and reason dialogs, the verify
 * check, ask dialogs, and a toast with Undo when `run` returns an undo (or the
 * message when it returns { error }). `run` may return a promise; the toast
 * waits for it. A refusal with `stepUp` goes to `onStepUp` when given. Render
 * `dialogs` once beside the trigger.
 */
export function useActionRunner(opts: ActionRunnerOptions = {}) {
  const [confirming, setConfirming] = useState<RecordAction | null>(null)
  const [asking, setAsking] = useState<RecordAction | null>(null)
  const verified = useVerifiedRun()
  const toast = useToast()
  const settle = (a: RecordAction, res: ChangeResult, retry: () => void) => {
    const name = a.label.replace(/…$/, '')
    if (res && typeof res === 'object' && 'error' in res) {
      if (res.stepUp && opts.onStepUp) return opts.onStepUp({ label: name, message: res.error, retry })
      return void toast({ title: `${name}: not done`, description: res.error, intent: 'danger' })
    }
    if (typeof res === 'function') toast({ title: `${name}: done`, intent: 'success', action: { label: 'Undo', onClick: res } })
    opts.onDone?.(a)
  }
  const apply = (a: RecordAction, r?: string) => {
    const res = settleRun(() => a.run?.(r))
    const retry = () => apply(a, r)
    if (res instanceof Promise) void res.then((x) => settle(a, x, retry))
    else settle(a, res, retry)
  }
  const go = (a: RecordAction, reason?: string) => verified({ ...a, run: (r) => apply(a, r) }, reason)
  const run = (a: RecordAction) => (a.ask ? setAsking(a) : a.confirm ? setConfirming(a) : void go(a))
  const dialogs = (
    <>
      {confirming?.confirm?.reason && (
        <ReasonDialog
          action={confirming}
          onDone={(reason) => {
            const a = confirming
            setConfirming(null)
            if (reason) void go(a, reason)
          }}
        />
      )}
      {confirming?.confirm && !confirming.confirm.reason && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setConfirming(null)}
          title={confirming.confirm.title}
          description={confirming.confirm.body}
          confirmLabel={confirming.confirm.action}
          intent={confirming.intent === 'danger' ? 'danger' : 'primary'}
          onConfirm={() => {
            const a = confirming
            setConfirming(null)
            void go(a)
          }}
        />
      )}
      {asking?.ask && <AskDialog ask={asking.ask} intent={asking.intent} onClose={() => setAsking(null)} onStepUp={opts.onStepUp} onDone={() => opts.onDone?.(asking)} />}
    </>
  )
  return { run, dialogs }
}

function ActionButtons({ actions, runner }: { actions: RecordAction[]; runner?: ActionRunnerOptions }) {
  const { run, dialogs } = useActionRunner(runner)
  const shown = actions.slice(0, 2)
  const rest = actions.slice(2)
  usePageCommands(rest.map((a) => ({ id: a.id, label: a.label, icon: a.icon, disabled: a.disabled, onSelect: () => run(a) })))
  return (
    <>
      {shown.map((a) => (
        <Button key={a.id} variant="secondary" icon={a.icon} intent={a.intent === 'danger' ? 'danger' : 'none'} disabled={a.disabled} onClick={() => run(a)}>{a.label}</Button>
      ))}
      {rest.length > 0 && (
        <Menu align="end" trigger={<Button variant="secondary" icon={MoreHorizontal} aria-label="More actions">More</Button>}>
          {rest.map((a) => <MenuItem key={a.id} icon={a.icon} intent={a.intent} disabled={a.disabled} onClick={() => run(a)}>{a.label}</MenuItem>)}
        </Menu>
      )}
      {dialogs}
    </>
  )
}

/** A record action's questions: its fields, checked the system's way, then submit with undo. */
function AskDialog({ ask, intent, onClose, onStepUp, onDone }: { ask: RecordAsk; intent?: RecordAction['intent']; onClose: () => void; onStepUp?: (r: StepUpRequest) => void; onDone?: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const settle = (submitted: RecordPatch, res: ChangeResult): void => {
    if (res && typeof res === 'object' && 'error' in res) {
      if (res.stepUp && onStepUp) {
        onClose()
        const again = (): void => {
          const r = settleRun(() => ask.submit(submitted))
          // After the step-up the dialog is closed: the outcome is said in a toast.
          const after = (x: ChangeResult) => {
            if (x && typeof x === 'object' && 'error' in x) return void toast({ title: `${ask.action}: not done`, description: x.error, intent: 'danger' })
            toast({ title: ask.done?.(submitted) ?? ask.action, intent: 'success', action: typeof x === 'function' ? { label: 'Undo', onClick: x } : undefined })
            onDone?.()
          }
          if (r instanceof Promise) void r.then(after)
          else after(r)
        }
        return onStepUp({ label: ask.action, message: res.error, retry: again })
      }
      return void toast({ title: `${ask.action}: not done`, description: res.error, intent: 'danger' })
    }
    toast({ title: ask.done?.(submitted) ?? ask.action, intent: 'success', action: typeof res === 'function' ? { label: 'Undo', onClick: res } : undefined })
    onDone?.()
    onClose()
  }
  const [values, setValues] = useState<RecordPatch>(() => Object.fromEntries(ask.fields.map((f) => [f.key, f.kind === 'text' || f.kind === 'markdown' ? '' : f.kind === 'labels' || f.kind === 'checklist' ? [] : null])))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const confirm = () => {
    const errs: Record<string, string> = {}
    for (const f of ask.fields) {
      const msg = validateField(f, values[f.key], null)
      if (msg) errs[f.key] = msg
    }
    setErrors(errs)
    if (Object.keys(errs).length || busy) return
    const submitted = values
    const res = settleRun(() => ask.submit(submitted))
    if (!(res instanceof Promise)) return settle(submitted, res)
    setBusy(true)
    void res.then((r) => {
      setBusy(false)
      settle(submitted, r)
    })
  }
  return (
    <ConfirmDialog open onOpenChange={(o) => !o && onClose()} title={ask.title} description={ask.description} confirmLabel={ask.action} intent={intent === 'danger' ? 'danger' : 'primary'} loading={busy} onConfirm={confirm}>
      <div className="flex flex-col gap-3">
        {ask.fields.map((f) => (
          <Field key={f.key} label={f.label} error={errors[f.key]} description={f.help}>
            <FieldInput
              field={f}
              value={values[f.key]}
              invalid={!!errors[f.key]}
              onChange={(v) => {
                setValues((s) => ({ ...s, [f.key]: v }))
                setErrors(({ [f.key]: _, ...e }) => e)
              }}
            />
          </Field>
        ))}
      </div>
    </ConfirmDialog>
  )
}

/** One property in the side panel: label, then the control (edited in place) or the value. */
function Property<R>({ field, record, onSet, readOnly }: { field: FieldDef<R>; record: R; onSet: (field: FieldDef<R>, value: unknown) => void; readOnly?: boolean }) {
  const id = useId()
  const f = field as FieldDef<never>
  const value = field.value(record)
  const inPlace = !readOnly && isEditable(f, record) && editsInPlace(f)
  const locked = readOnly ? undefined : lockReason(f, record)
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 py-1">
      <span id={id} className="text-2xs font-medium text-fg-muted">{field.label}</span>
      <div className="min-w-0 text-xs text-fg" aria-labelledby={inPlace ? undefined : id}>
        {inPlace ? <FieldInput field={f} value={value} label={field.label} onChange={(v) => onSet(field, v)} /> : locked ? <LockedValue field={f} value={value} reason={locked} /> : <FieldValue field={f} value={value} />}
      </div>
    </div>
  )
}

/**
 * Markdown is written in the MarkdownEditor beside its preview (stacked under
 * 48rem, where a toggle picks one). Every Markdown field gets this, so writing
 * reads the same everywhere.
 */
function MarkdownWithPreview({ label, value, onChange, markdown }: { label: string; value: string; onChange: (v: string) => void; markdown?: RecordMarkdown }) {
  const { commands, triggers, wrap: _wrap, ...doc } = markdown ?? {}
  void _wrap
  return (
    <MarkdownEditor
      aria-label={label}
      value={value}
      onChange={onChange}
      commands={commands}
      triggers={triggers}
      minHeight={240}
      maxHeight={640}
      preview={(src) => (src.trim() ? <MarkdownDocument source={src} prefix="preview" {...doc} /> : <p className="text-xs text-fg-subtle">Nothing to preview yet.</p>)}
    />
  )
}

/** The editor: the title and every field that isn't edited in place, in one form with one Save. */
function RecordEditor<R>({ schema, record, onSave, onCancel, markdown }: { schema: RecordSchema<R>; record: R; onSave: (patch: RecordPatch, note?: string) => boolean; onCancel: () => void; markdown?: RecordMarkdown }) {
  const fields = useMemo(() => [schema.title, ...schema.fields.filter((f) => isEditable(f as FieldDef<never>, record) && !editsInPlace(f as FieldDef<never>) && placementOf(f) !== 'none')], [schema, record])
  const [draft, setDraft] = useState<RecordPatch>(() => Object.fromEntries(fields.map((f) => [f.key, f.value(record)])))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [leaving, setLeaving] = useState(false)
  const [note, setNote] = useState('')
  const changed = fields.filter((f) => draft[f.key] !== f.value(record))
  const dirty = changed.length > 0

  // Unsaved changes survive nothing: warn before the tab closes.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const save = () => {
    const errs: Record<string, string> = {}
    for (const f of fields) {
      const msg = validateField(f, draft[f.key], record)
      if (msg) errs[f.key] = msg
    }
    setErrors(errs)
    if (Object.keys(errs).length) return
    if (!dirty) return onCancel()
    if (onSave(Object.fromEntries(changed.map((f) => [f.key, draft[f.key]])), note.trim() || undefined)) onCancel()
  }

  return (
    <form
      aria-label={`Edit ${schema.name.toLowerCase()}`}
      className="flex flex-col gap-4 rounded-md border border-line bg-surface-1 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          save()
        }
        if (e.key === 'Escape') (dirty ? setLeaving(true) : onCancel())
      }}
    >
      {fields.map((f) => (
        <Field key={f.key} label={f.label} error={errors[f.key]} description={f.help}>
          {f.kind === 'markdown' ? (
            <MarkdownWithPreview label={f.label} value={String(draft[f.key] ?? '')} onChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))} markdown={markdown} />
          ) : (
            <FieldInput field={f as FieldDef<never>} value={draft[f.key]} invalid={!!errors[f.key]} onChange={(v) => setDraft((d) => ({ ...d, [f.key]: v }))} />
          )}
        </Field>
      ))}
      {schema.versioned && (
        <Field label="What changed? (optional)" description="Shown in the history beside this version.">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="Edited the page" />
        </Field>
      )}
      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-surface-0 py-3">
        <Button type="submit" intent="primary">Save</Button>
        <Button variant="secondary" onClick={() => (dirty ? setLeaving(true) : onCancel())}>Cancel</Button>
        <span className="text-2xs text-fg-muted">{dirty ? `${changed.length} unsaved ${changed.length === 1 ? 'change' : 'changes'} · Ctrl+S saves` : 'No changes'}</span>
      </div>
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title="Discard your changes?"
        description={`${changed.map((f) => f.label).join(', ')} will go back to how ${changed.length === 1 ? 'it was' : 'they were'}.`}
        confirmLabel="Discard changes"
        intent="danger"
        onConfirm={() => {
          setLeaving(false)
          onCancel()
        }}
      />
    </form>
  )
}

function MarkdownBody({ field, source, markdown }: { field: string; source: string; markdown?: RecordMarkdown }) {
  const { commands: _c, triggers: _t, wrap, ...doc } = markdown ?? {}
  void _c, void _t
  const body = <MarkdownDocument source={source} {...doc} />
  return <>{wrap ? wrap(body, field) : body}</>
}

/** Words for a version in the History tab: "Version 3: Fixed the owner". */
const revisionText = (r: Revision) => `Version ${r.rev}${r.note ? `: ${r.note}` : ''}`

/**
 * What RecordPage reads from a source: its comments (and a poster), its
 * versions, and the record as it was at one of them.
 */
function useSourcePanels<R>(source: RecordSource<R> | undefined, id: string, version: unknown, want: { comments: boolean; history: boolean }) {
  const toast = useToast()
  const [comments, setComments] = useState<CommentEntry[] | null>(null)
  const [commentsFailed, setCommentsFailed] = useState(false)
  const [revisions, setRevisions] = useState<Revision[] | null>(null)
  const [viewing, setViewing] = useState<{ rev: Revision; record: R } | null>(null)
  const [answered, setAnswered] = useState({ comments: false, history: false })
  const [tick, setTick] = useState(0)
  const readComments = want.comments && !!source?.comments
  const readHistory = want.history && !!source?.history

  useEffect(() => {
    if (!readComments) return
    const ctl = new AbortController()
    source!.comments!(id, { signal: ctl.signal }).then(
      (c) => {
        setComments(c)
        setCommentsFailed(false)
        setAnswered((a) => ({ ...a, comments: true }))
      },
      () => {
        if (ctl.signal.aborted) return
        setCommentsFailed(true)
        setAnswered((a) => ({ ...a, comments: true }))
      },
    )
    return () => ctl.abort()
  }, [source, id, readComments, tick])

  // A new version (a save, a move) adds a revision: read the list again.
  useEffect(() => {
    if (!readHistory) return
    const ctl = new AbortController()
    source!.history!(id, { signal: ctl.signal }).then(setRevisions, () => undefined).then(() => {
      if (!ctl.signal.aborted) setAnswered((a) => ({ ...a, history: true }))
    })
    return () => ctl.abort()
  }, [source, id, readHistory, version])

  useEffect(() => setViewing(null), [id])

  const post = source?.comment
    ? async (text: string): Promise<boolean | string> => {
        try {
          await source.comment!(id, text)
          setTick((t) => t + 1)
          return true
        } catch (e) {
          return e instanceof Error && e.message ? e.message : false
        }
      }
    : undefined

  const view = (rev: string) => {
    const r = revisions?.find((x) => String(x.rev) === rev)
    if (!r || !source?.revision) return
    // The newest version is the live record.
    if (r === revisions![0]) return setViewing(null)
    source.revision(id, r.rev).then(
      (record) => setViewing({ rev: r, record }),
      (e) => toast({ title: `Couldn’t open version ${r.rev}`, description: e instanceof Error ? e.message : undefined, intent: 'danger' }),
    )
  }

  return {
    comments: readComments ? (comments ?? []) : null,
    commentsFailed,
    loading: (readComments && !answered.comments) || (readHistory && !answered.history),
    retryComments: () => setTick((t) => t + 1),
    post,
    revisions: readHistory ? (revisions ?? []) : null,
    viewing,
    view: source?.revision ? view : undefined,
    back: () => setViewing(null),
  }
}

export function RecordPage<R>(props: RecordPageProps<R>) {
  const { schema, crumbs, actions = [], comments, activity, history, relations = [], figures, cover, tabs: ownTabs = [], markdown, source } = props
  const liveId = source ? source.id(props.record) : schema.id(props.record)
  const panels = useSourcePanels(source, liveId, versionOf(props.record), { comments: !comments, history: !history })
  // An older version from the source is shown read-only, with a notice that says so.
  const viewing = panels.viewing
  const record = viewing?.record ?? props.record
  const readOnly = (props.readOnly ?? false) || !!viewing
  const latest = panels.revisions?.[0]
  const notice: RecordPageProps<R>['notice'] = viewing
    ? {
        intent: 'warning',
        title: `Viewing version ${viewing.rev.rev}${latest ? ` of ${latest.rev}` : ''}`,
        body: `Saved ${formatDateTime(viewing.rev.at)}${viewing.rev.by ? ` by ${viewing.rev.by}` : ''}${viewing.rev.note ? `: ${viewing.rev.note}` : ''}. It can’t be changed.`,
        action: <Button variant="secondary" onClick={panels.back}>Back to the latest version</Button>,
      }
    : props.notice
  const saveCover = useSaveBackground('Cover', cover)
  const coverEditable = !readOnly && !!cover?.onChange
  const now = useNow()
  const [ownEditing, setOwnEditing] = useState(false)
  const editing = (props.editing ?? ownEditing) && !viewing
  const setEditing = (on: boolean) => (props.onEditingChange ? props.onEditingChange(on) : setOwnEditing(on))
  const change = useChange(schema, props.onChange)

  // FB-058: once a move or action finishes, tell the page, with the record as it then is.
  const [finished, setFinished] = useState<{ which: 'onActionDone' | 'onTransition'; action: string } | null>(null)
  const doneRef = useRef({ onActionDone: props.onActionDone, onTransition: props.onTransition, record: props.record })
  doneRef.current = { onActionDone: props.onActionDone, onTransition: props.onTransition, record: props.record }
  const kind = source?.kind ?? schema.name
  useEffect(() => {
    if (!finished) return
    setFinished(null)
    const d = doneRef.current
    d[finished.which]?.(d.record, { kind, id: liveId, action: finished.action })
  }, [finished, kind, liveId])

  const [stepping, setStepping] = useState<StepUpRequest | null>(null)
  const onStepUp = props.stepUp ? setStepping : undefined
  const transitions = useTransitions(schema, (t) => setFinished({ which: 'onTransition', action: t.id }), { onStepUp })
  // The status moves are offered as actions too; they report as transitions, not actions.
  const moveIds = useRef(new Set<string>())
  const runner = useMemo(
    () => ({ onStepUp, onDone: (a: RecordAction) => void (!moveIds.current.has(a.id) && setFinished({ which: 'onActionDone', action: a.id })) }),
    [onStepUp],
  )
  const commentItems = comments?.items ?? panels.comments
  const historyItems = history?.items ?? (panels.revisions ? panels.revisions.map((r): ActivityEntry => ({ id: String(r.rev), at: r.at, text: revisionText(r), by: r.by })) : null)
  const [ownTab, setOwnTab] = useState<string | null>(null)
  const setTab = (t: string) => (props.onTabChange ? props.onTabChange(t) : setOwnTab(t))

  const byPlace = (p: string) => schema.fields.filter((f) => placementOf(f) === p)
  const status = schema.status ? schema.fields.find((f) => f.key === schema.status) : undefined
  const header = byPlace('header').filter((f) => f !== status)
  const body = byPlace('body')
  // Header fields are read at a glance up top and edited here, like the status.
  const properties = [...header, ...byPlace('properties').filter((f) => f !== status)]
  const outline = !editing ? body.filter((f) => f.kind === 'markdown').flatMap((f) => markdownOutline(String(f.value(record) ?? ''))) : []
  const hasEditor = !readOnly && [schema.title, ...schema.fields].some((f) => isEditable(f as FieldDef<never>, record) && !editsInPlace(f as FieldDef<never>) && placementOf(f) !== 'none')
  const updated = schema.updated ? (schema.fields.find((f) => f.key === schema.updated)?.value(record) as Date | undefined) : undefined
  const updatedBy = schema.updatedBy?.(record)

  const setField = (f: FieldDef<R>, v: unknown) => {
    const msg = validateField(f, v, record)
    if (msg) return change({}, msg, { source: 'inline' }) && undefined
    const o = f.options?.find((x) => x.value === v)
    change({ [f.key]: v }, `${f.label}: ${o?.label ?? (v === null || v === '' ? 'cleared' : 'updated')}`, { source: 'inline' })
  }

  const title = schema.title.value(record) as string
  const code = schema.code?.(record)
  const tabs = [
    ...(commentItems ? [{ value: 'comments', label: 'Comments', count: commentItems.length }] : []),
    ...(activity ? [{ value: 'activity', label: 'Activity', count: activity.length }] : []),
    ...(historyItems ? [{ value: 'history', label: history?.label ?? 'History', count: historyItems.length }] : []),
    ...ownTabs.map((t) => ({ value: t.id, label: t.label, count: t.count })),
  ]
  // The tabs wait for every count, so none moves sideways under the pointer (FB-368).
  const tabsLoading = activity === null || panels.loading
  // The tab asked for, or the first: a tab that isn't there would leave the panel empty.
  const wanted = props.tab ?? ownTab
  const tab = tabs.some((t) => t.value === wanted) ? wanted! : (tabs[0]?.value ?? '')

  return (
    <div className="flex min-h-full flex-col" data-record={schema.name}>
      {cover && <CoverBand cover={cover} editable={coverEditable && !editing} />}
      <PageHeader
        crumbs={crumbs}
        icon={schema.icon}
        title={title}
        meta={
          <>
            <span className="flex items-center gap-1.5">
              {code && <span className="font-mono text-fg">{code}</span>}
              <span>{schema.name}</span>
            </span>
            {/* The record's own marking leads the header, before the status. */}
            {header.filter((f) => f.kind === 'marking' && !isEmpty(f as FieldDef<never>, f.value(record))).map((f) => (
              <span key={f.key} className="flex items-center gap-1.5"><span className="sr-only">{f.label}:</span><FieldValue field={f as FieldDef<never>} value={f.value(record)} /></span>
            ))}
            {status && <FieldValue field={status as FieldDef<never>} value={status.value(record)} />}
            {header.filter((f) => f.kind !== 'marking').filter((f) => !isEmpty(f as FieldDef<never>, f.value(record))).map((f) => (
              <span key={f.key} className="flex items-center gap-1.5">
                <span className="sr-only">{f.label}:</span>
                <FieldValue field={f as FieldDef<never>} value={f.value(record)} />
              </span>
            ))}
            {updated && (
              <span>
                Updated <time dateTime={updated.toISOString()} title={formatDateTime(updated)}>{formatWhen(updated, now)}</time>
                {updatedBy && <> by {updatedBy}</>}
              </span>
            )}
          </>
        }
        actions={
          !editing && (
            <div data-print="hide" className="contents">
              <ActionButtons
                runner={runner}
                actions={[
                  // The record's next steps lead: its status's transitions, then the app's own commands.
                  ...(readOnly ? [] : transitionsFrom(schema, status?.value(record), record).map((t): RecordAction => {
                    moveIds.current.add(`move-${t.id}`)
                    return { id: `move-${t.id}`, label: `${t.label}${t.ask || t.confirm ? '…' : ''}`, icon: t.icon, intent: t.intent, run: () => transitions.start(t, [record]) }
                  })),
                  // An older version takes no commands: they would act on the live record.
                  ...(viewing ? [] : readOnly ? actions.filter((a) => !a.disabled) : actions),
                ]}
              />
              {coverEditable && !cover?.value && <BackgroundPicker label="Add cover" size="md" value={null} onChange={saveCover} />}
              {hasEditor && <Button intent="primary" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>}
            </div>
          )
        }
      />
      {/* Editing takes the full width: the side panel returns on save or cancel. */}
      {transitions.dialog}
      {props.stepUp && (
        <StepUpPrompt
          open={!!stepping}
          onOpenChange={(o) => !o && setStepping(null)}
          action={stepping ? `${stepping.label.charAt(0).toLowerCase()}${stepping.label.slice(1)} ${code ?? title}` : ''}
          method={props.stepUp.method}
          words={props.stepUp.words}
          onContinue={() => {
            const req = stepping
            // The check first; once it passes the move or action runs again and says how it went.
            return Promise.resolve(props.stepUp!.onContinue()).then(() => req?.retry())
          }}
        >
          {stepping?.message && <p className="text-fg">{stepping.message}</p>}
        </StepUpPrompt>
      )}
      {/* One column: details sit full width above the body, so long values (a table name, a path) get the page's width
          instead of a side column's (FB-200). */}
      <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 sm:p-6">
        {notice && (
          <Callout intent={notice.intent ?? 'primary'} title={notice.title}>
            {notice.body}
            {notice.action && <div className="mt-2">{notice.action}</div>}
          </Callout>
        )}
        {!editing && <aside aria-label={`${schema.name} details`} className="flex flex-col gap-5">
          {outline.length > 1 && (
            <PageSection title="On this page">
              <Outline headings={outline} />
            </PageSection>
          )}
          {(status || properties.length > 0) && (
            <PageSection title="Properties" flush>
              <div className="flex flex-col divide-y divide-line px-3 py-1">
                {[...(status ? [status] : []), ...properties].map((f) => <Property key={f.key} field={f} record={record} onSet={setField} readOnly={readOnly} />)}
              </div>
            </PageSection>
          )}
          {relations.filter((g) => g.items.length || g.empty).map((g) => (
            <PageSection key={g.label} flush title={g.label}>
              {g.items.length ? (
                <ul className="flex flex-col divide-y divide-line">
                  {g.items.map((it) => {
                    const inner = (
                      <>
                        {it.icon && <it.icon size={13} aria-hidden className="shrink-0 text-fg-muted" />}
                        <Truncated><span className="min-w-0 flex-1 truncate">{it.label}</span></Truncated>
                        {it.description && <Truncated><span className="shrink-0 truncate text-2xs text-fg-muted">{it.description}</span></Truncated>}
                      </>
                    )
                    return (
                      <li key={it.id} className="flex min-h-row items-center gap-2 px-3 py-1 text-xs">
                        {it.href ? <a href={it.href} className="flex min-w-0 flex-1 items-center gap-2 text-fg hover:underline">{inner}</a> : inner}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="p-3 text-xs text-fg-muted">{g.empty}</p>
              )}
            </PageSection>
          ))}
        </aside>}
        <div className="flex min-w-0 flex-col gap-6">
          {editing ? (
            <RecordEditor schema={schema} record={record} markdown={markdown} onCancel={() => setEditing(false)} onSave={(patch, note) => change(patch, `Saved ${code ?? schema.name.toLowerCase()}`, { source: 'editor', note })} />
          ) : (
            <>
              {body.map((f) => {
                const ff = f as FieldDef<never>
                const v = f.value(record)
                return (
                  <PageSection key={f.key} title={f.label} id={`field-${f.key}`}>
                    {!readOnly && isEditable(ff, record) && editsInPlace(ff) ? (
                      <FieldInput field={ff} value={v} onChange={(nv) => setField(f, nv)} />
                    ) : !readOnly && lockReason(ff, record) ? (
                      <div className="text-xs text-fg"><LockedValue field={ff} value={v} reason={lockReason(ff, record)!} /></div>
                    ) : f.kind === 'markdown' && !isEmpty(ff, v) ? (
                      <MarkdownBody field={f.key} source={String(v)} markdown={markdown} />
                    ) : (
                      <div className="text-xs text-fg"><FieldValue field={ff} value={v} /></div>
                    )}
                  </PageSection>
                )
              })}
              {figures}
              {tabsLoading && (
                <div data-print="hide" className="flex justify-center rounded-md border border-line bg-surface-1 p-3"><Spinner label="Loading activity" /></div>
              )}
              {!tabsLoading && tabs.length > 0 && (
                <div data-print="hide"><Tabs value={tab} onValueChange={setTab} tabs={tabs} className="rounded-md border border-line bg-surface-1">
                  {commentItems && (
                    <TabPanel value="comments" className="p-3">
                      {!comments && panels.commentsFailed ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                          Couldn’t load the comments.
                          <Button size="sm" variant="secondary" onClick={panels.retryComments}>Check again</Button>
                        </div>
                      ) : (
                        <CommentThread subject={code ?? title} comments={commentItems} onPost={comments ? comments.onPost : panels.post} />
                      )}
                    </TabPanel>
                  )}
                  {activity && (
                    <TabPanel value="activity" className="p-3">
                      <Timeline label={`Activity on ${code ?? title}`} empty="No activity yet." items={entryItems(activity, now)} current={activity[0]?.id} className="max-h-96 overflow-y-auto" />
                    </TabPanel>
                  )}
                  {history ? (
                    <TabPanel value="history" className="p-3">
                      <Timeline label={`${history.label ?? 'History'} of ${code ?? title}`} empty="No earlier versions." items={entryItems(history.items, now)} current={history.items[0]?.id} selected={history.selected ?? null} onSelectedChange={history.onSelect ? (id) => history.onSelect!(id) : undefined} className="max-h-96 overflow-y-auto" />
                    </TabPanel>
                  ) : historyItems && (
                    <TabPanel value="history" className="p-3">
                      <Timeline label={`History of ${code ?? title}`} empty="No earlier versions." items={entryItems(historyItems, now)} current={historyItems[0]?.id} selected={viewing ? String(viewing.rev.rev) : null} onSelectedChange={panels.view} className="max-h-96 overflow-y-auto" />
                    </TabPanel>
                  )}
                  {ownTabs.map((t) => (
                    <TabPanel key={t.id} value={t.id} className="p-3">{t.content}</TabPanel>
                  ))}
                </Tabs></div>
              )}
            </>
          )}
        </div>

      </div>
    </div>
  )
}
