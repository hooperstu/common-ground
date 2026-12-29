const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** A polite, rate-limited request queue: one per free service. */
export function makeQueue(gapMs: number) {
  let chain: Promise<unknown> = Promise.resolve()
  let last = 0
  return function enqueue<T>(task: () => Promise<T> | T): Promise<T> {
    const run = chain.then(async () => {
      const wait = last + gapMs - Date.now()
      if (wait > 0) await sleep(wait)
      last = Date.now()
      return task()
    })
    chain = run.catch(() => {})
    return run
  }
}

class HttpError extends Error {
  /** Worth trying again: the service is busy or down. */
  retry: boolean
  constructor(message: string, retry: boolean) {
    super(message)
    this.retry = retry
  }
}

/** Fetches JSON, trying again when the service is busy or the network drops. */
export async function fetchJson(url: string, opts?: RequestInit, tries = 3): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, opts)
      if (res.status === 429 || res.status >= 500) throw new HttpError(`HTTP ${res.status}`, true)
      const body = await res.json().catch(() => null)
      if (!res.ok) throw new HttpError(body?.error || body?.message || `HTTP ${res.status}`, false)
      return body
    } catch (e) {
      if (attempt >= tries || (e instanceof HttpError && !e.retry)) throw e
      await sleep(1500 * attempt)
    }
  }
}

export function debounce(fn: () => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined
  return () => {
    clearTimeout(t)
    t = setTimeout(fn, ms)
  }
}
