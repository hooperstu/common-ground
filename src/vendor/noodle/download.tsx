/**
 * The download hook (FB-060): one place where every Noodle component saves a
 * file, so a host can step in before any data leaves the page (write an audit
 * entry, scan it, refuse it).
 *
 *   <DownloadProvider onDownload={async (name, blob) => { await audit(name, blob); saveBlob(name, blob) }}>
 *
 * With `onDownload` set, Noodle hands it the file and never saves anything
 * itself; the host decides. If the promise rejects, the component shows the
 * error and nothing is saved. Without a provider, components save the file in
 * the browser as before.
 *
 * Components get the hook through `useDownload()` (or `DownloadLink` for a
 * link to a file the host serves). The ds lint rule `no-direct-download`
 * fails any design-system file that saves a file another way.
 *
 * Downloads off (FB-251): a host whose data must never leave the page as a
 * file says so once, near the root:
 *
 *   <DownloadProvider off>
 *
 * Every Noodle download control inside it (Export CSV, Download output,
 * Download .ipynb, Workspace Download, Export JSON, a log's or diagram's
 * download, FilePreview's and a file field's links) is not drawn at all, and
 * `save` refuses anything that still asks. Hide, don't disable: a control that
 * can never work is not shown. The host's server must refuse the same files.
 */
import { createContext, useCallback, useContext, useEffect, useState, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import { CircleAlert, X } from 'lucide-react'

/**
 * The host's download hook: gets the file's name and contents. Save it, audit
 * it, or refuse it (reject, or throw, with an Error whose message says why).
 */
export type DownloadHandler = (name: string, blob: Blob) => void | Promise<void>

const DownloadContext = createContext<DownloadHandler | undefined>(undefined)
const OffContext = createContext(false)

const refuseAll: DownloadHandler = () => {
  throw new Error('Downloads are switched off here.')
}

/** Hooks of the DownloadProviders on the page, last mounted last. */
const mounted: DownloadHandler[] = []

/**
 * Routes every Noodle download inside it to `onDownload`, once, near the root.
 * Noodle then never saves a file itself: call `saveBlob(name, blob)` from the
 * hook to save it after your own step.
 */
export function DownloadProvider({ onDownload, off = false, children }: { onDownload?: DownloadHandler; off?: boolean; children: ReactNode }) {
  // Off wins over a handler: nothing inside is saved, and no control is drawn.
  const hook = off || !onDownload ? refuseAll : onDownload
  // Registered for downloadText, which runs outside React (FB-062).
  useEffect(() => {
    mounted.push(hook)
    return () => {
      const i = mounted.lastIndexOf(hook)
      if (i >= 0) mounted.splice(i, 1)
    }
  }, [hook])
  return (
    <OffContext.Provider value={off || !onDownload}>
      <DownloadContext.Provider value={hook}>{children}</DownloadContext.Provider>
    </OffContext.Provider>
  )
}

/** True inside `<DownloadProvider off>`: draw no download or export control (FB-251). */
export function useDownloadsOff(): boolean {
  return useContext(OffContext)
}

/** The nearest DownloadProvider's hook, if any. */
export function useDownloadHandler(): DownloadHandler | undefined {
  return useContext(DownloadContext)
}

/**
 * Saves a file in the browser, directly (no network, no hook). The one place
 * in Noodle that does; components call it only through useDownload, so the
 * host's hook comes first. A host's onDownload may call it to save after
 * auditing.
 */
export function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  // Long enough for the browser to start the save.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Saves text as a file. When a DownloadProvider is on the page, the file goes
 * to its hook (the most recently mounted one) instead, so a call from outside
 * React can't skip the host's audit (FB-062). A refusal can't be shown here:
 * it is logged, and the returned promise resolves to `{ error }`.
 * @deprecated Inside a component use `useDownload().save`, which shows a refusal.
 */
export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8'): Promise<DownloadResult> {
  const blob = new Blob([text], { type })
  const hook = mounted[mounted.length - 1]
  if (!hook) {
    saveBlob(filename, blob)
    return Promise.resolve({})
  }
  let pending: void | Promise<void>
  try {
    pending = hook(filename, blob)
  } catch (e) {
    pending = Promise.reject(e)
  }
  return Promise.resolve(pending)
    .then(
      () => ({}),
      (e: unknown) => {
        const msg = messageOf(e)
        console.error(`${filename} wasn't downloaded: ${msg}`)
        return { error: msg }
      },
    )
}

/** What a download came to: nothing on success; the reason when the host's hook refused it. */
export type DownloadResult = { error?: string }

const messageOf = (e: unknown) => (e instanceof Error && e.message ? e.message : typeof e === 'string' && e ? e : 'The download was refused.')

/**
 * How a component saves a file. `save(name, contents, type)` hands the file to
 * the DownloadProvider's hook, or saves it in the browser when there is none.
 * It resolves to `{ error }` when the hook rejects; the message is also kept
 * in `error`, and `alert` shows it (role="alert", with Dismiss) for a component
 * to place beside its download button. Components that report with a toast
 * use the result instead.
 */
export function useDownload() {
  const hook = useContext(DownloadContext)
  const off = useContext(OffContext)
  const [error, setError] = useState<string | null>(null)
  const save = useCallback((name: string, contents: Blob | string, type = 'text/plain;charset=utf-8'): Promise<DownloadResult> => {
    const blob = typeof contents === 'string' ? new Blob([contents], { type }) : contents
    setError(null)
    // No hook: save at once, inside the click, so the browser allows it.
    if (!hook) {
      saveBlob(name, blob)
      return Promise.resolve({})
    }
    let pending: void | Promise<void>
    try {
      pending = hook(name, blob)
    } catch (e) {
      pending = Promise.reject(e)
    }
    return Promise.resolve(pending).then(
      () => ({}),
      (e: unknown) => {
        const msg = messageOf(e)
        setError(`${name} wasn't downloaded: ${msg}`)
        return { error: msg }
      },
    )
  }, [hook])
  /** Shows a failure that happened before the hook was reached (the file couldn't be read). */
  const fail = useCallback((name: string, e: unknown) => setError(`${name} wasn't downloaded: ${messageOf(e)}`), [])
  const alert: ReactNode = error ? <DownloadAlert message={error} onDismiss={() => setError(null)} /> : null
  return { save, fail, error, alert, hooked: !!hook, off }
}

function DownloadAlert({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-sm border border-danger bg-danger-soft px-2 py-1.5 text-xs text-fg">
      <CircleAlert size={14} aria-hidden className="mt-0.5 shrink-0 text-danger-text" />
      <span className="min-w-0 flex-1">{message}</span>
      <button type="button" aria-label="Dismiss" onClick={onDismiss} className="flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-focus">
        <X size={12} aria-hidden />
      </button>
    </div>
  )
}

/**
 * A link to a file the host serves (an attachment, a preview's source). With
 * no DownloadProvider it is a plain <a href download>; with downloads off it is
 * the name as plain text. With one, it is a
 * button: a click reads the file (fetch, same origin as `href`) and hands it to
 * the hook, so the browser never saves it directly; a refusal shows inline.
 */
export function DownloadLink({ href, name, className, children, ...rest }: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'download' | 'href'> & { href: string; name: string; children: ReactNode }) {
  const { save, fail, alert, hooked, off } = useDownload()
  const [busy, setBusy] = useState(false)
  // Downloads off: the name stays, as text; there is nothing to follow.
  if (off) return <span className={className}>{children}</span>
  if (!hooked) return <a href={href} download={name} className={className} {...rest}>{children}</a>
  const click = async (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await fetch(href)
      if (!res.ok) fail(name, new Error(`the file couldn't be read (${res.status}).`))
      else await save(name, await res.blob())
    } catch {
      fail(name, new Error("the file couldn't be read."))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" aria-busy={busy || undefined} aria-label={rest['aria-label']} title={rest.title} onClick={click} className={className}>{children}</button>
      {alert}
    </>
  )
}
