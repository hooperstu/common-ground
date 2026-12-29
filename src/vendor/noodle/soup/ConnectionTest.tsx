/**
 * ConnectionTest: the "Test connection" button and what it found (FB-035).
 * Idle, then testing (a spinner and Cancel), then passed ("Connected in
 * 230 ms · 14 objects visible") or failed (the error in words, with detail
 * to expand). It never shows the secret: the app's message should not carry
 * it, and any value passed in `redact` is masked out of the message and
 * detail as a second guard. The time of the last test is shown under it.
 * It tests once per press: no retries on a timer.
 */
import { useContext, useEffect, useRef, useState } from 'react'
import { CircleCheck, CircleX, PlugZap } from 'lucide-react'
import clsx from 'clsx'
import { Button } from '../Button'
import { Spinner } from '../Spinner'
import { ClockContext, formatUtc } from '../time'

/** What a test found. `message` is in words; `detail` is the technical text (a stack, a server reply). */
export type ConnectionTestResult = {
  ok: boolean
  /** "14 objects visible", or "Authentication failed for user etl_maritime". Never the secret. */
  message: string
  /** Longer technical text, shown under "Details". */
  detail?: string
  /** How long the connection took, in milliseconds. */
  ms?: number
}

/** A test that has happened, with when. */
export type ConnectionTestRecord = ConnectionTestResult & { at: Date }

export type ConnectionTestProps = {
  /** Runs the test. Abort on `signal` when Cancel is pressed. Throwing counts as a failed test. */
  onTest: (signal: AbortSignal) => Promise<ConnectionTestResult>
  /** The last test from the server, shown until a new one runs. */
  lastTest?: ConnectionTestRecord | null
  /** Called with each finished test (not a cancelled one), to save it with the connection. */
  onResult?: (result: ConnectionTestRecord) => void
  /** Values to mask out of any message or detail (the secret being set up), as "••••". */
  redact?: (string | null | undefined)[]
  /** The words on the button. Default "Test connection". */
  label?: string
  /** Turns the button off, e.g. until the form is complete. */
  disabled?: boolean
  /** Why it is off, said beside the button ("Fill in the host and key first"). */
  disabledReason?: string
  /** Layout only. */
  className?: string
}

type State = { phase: 'idle' } | { phase: 'testing' } | { phase: 'cancelled' } | { phase: 'done'; result: ConnectionTestRecord }

/** Masks every listed value in the text. Values under 4 characters are ignored (they would mask ordinary words). */
function scrub(text: string, redact: ConnectionTestProps['redact']) {
  let out = text
  for (const s of redact ?? []) if (s && s.length >= 4) out = out.split(s).join('••••')
  return out
}

export function ConnectionTest({ onTest, lastTest, onResult, redact, label = 'Test connection', disabled, disabledReason, className }: ConnectionTestProps) {
  const [state, setState] = useState<State>({ phase: 'idle' })
  const controller = useRef<AbortController | null>(null)
  const clock = useContext(ClockContext)

  const testRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => () => controller.current?.abort(), [])

  // The test button turns off while testing, so focus moves to Cancel, and back when it ends.
  const testing = state.phase === 'testing'
  const wasTesting = useRef(false)
  useEffect(() => {
    if (testing) cancelRef.current?.focus()
    else if (wasTesting.current && (document.activeElement === document.body || document.activeElement === null)) testRef.current?.focus()
    wasTesting.current = testing
  }, [testing])

  const run = async () => {
    controller.current?.abort()
    const c = new AbortController()
    controller.current = c
    setState({ phase: 'testing' })
    let result: ConnectionTestResult
    try {
      result = await onTest(c.signal)
    } catch (e) {
      if (c.signal.aborted) return
      result = { ok: false, message: e instanceof Error && e.message ? e.message : 'The test could not run.' }
    }
    if (c.signal.aborted) return
    controller.current = null
    const record: ConnectionTestRecord = { ...result, at: clock() }
    setState({ phase: 'done', result: record })
    onResult?.(record)
  }
  const cancel = () => {
    controller.current?.abort()
    controller.current = null
    setState({ phase: 'cancelled' })
  }

  const shown = state.phase === 'done' ? state.result : state.phase === 'idle' ? lastTest ?? null : null
  return (
    <div className={clsx('flex min-w-0 flex-col gap-2 text-xs', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Button ref={testRef} variant="secondary" icon={PlugZap} onClick={run} disabled={disabled || testing}>{label}</Button>
        {testing && (
          <Button ref={cancelRef} variant="secondary" onClick={cancel}>Cancel</Button>
        )}
        {disabled && disabledReason && <span className="text-2xs text-fg-muted">{disabledReason}</span>}
      </div>
      <div role="status" aria-live="polite" className="min-w-0">
        {testing && (
          <span className="inline-flex items-center gap-1.5 text-fg-muted">
            <Spinner size={13} />
            Testing the connection…
          </span>
        )}
        {state.phase === 'cancelled' && <span className="text-fg-muted">Test cancelled. Nothing was changed.</span>}
        {shown && <Outcome result={shown} redact={redact} latest={state.phase === 'done'} />}
      </div>
    </div>
  )
}

function Outcome({ result, redact, latest }: { result: ConnectionTestRecord; redact: ConnectionTestProps['redact']; latest: boolean }) {
  const message = scrub(result.message, redact)
  const detail = result.detail ? scrub(result.detail, redact) : undefined
  const when = `${latest ? 'Tested' : 'Last tested'} ${formatUtc(result.at, { time: true })}`
  if (result.ok) {
    const head = result.ms !== undefined ? `Connected in ${Math.round(result.ms)} ms` : 'Connected'
    return (
      <div className="flex flex-col gap-0.5">
        <span className="inline-flex flex-wrap items-center gap-1 text-success-text">
          <CircleCheck size={13} aria-hidden className="shrink-0" />
          <span className="font-medium">{head}{' '}</span>
          {message && <span className="text-fg">· {message}</span>}
        </span>
        <span className="text-2xs text-fg-muted">{when}</span>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1 rounded-sm border border-danger bg-danger-soft px-2 py-1.5">
      <span className="inline-flex items-start gap-1 text-danger-text">
        <CircleX size={13} aria-hidden className="mt-0.5 shrink-0" />
        <span>
          <span className="font-medium">Could not connect. </span>
          <span className="text-fg">{message}</span>
        </span>
      </span>
      {detail && (
        <details className="text-2xs">
          <summary className="cursor-pointer rounded-sm text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-focus">Details</summary>
          <pre className="mt-1 overflow-x-auto font-mono whitespace-pre-wrap break-words text-fg">{detail}</pre>
        </details>
      )}
      <span className="text-2xs text-fg-muted">{when}</span>
    </div>
  )
}
