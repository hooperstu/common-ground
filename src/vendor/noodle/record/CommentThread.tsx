import { useId, useState, type FormEvent } from 'react'
import { MessageSquare } from 'lucide-react'
import { Avatar } from '../Avatar'
import { Button } from '../Button'
import { TextArea } from '../Input'
import { formatDateTime, relativeTime, useNow } from '../time'
import type { CommentEntry } from './types'

/**
 * A record's discussion: comments oldest first, then a box to add one.
 * `onPost` returns false (or a message) when nothing was posted; the text
 * stays so nothing typed is lost. It may return a promise (a post to the
 * server): the button is busy until it settles. Ctrl/⌘+Enter posts. Without
 * `onPost` the thread is read-only.
 */
export function CommentThread({ comments, onPost, subject }: {
  comments: CommentEntry[]
  onPost?: (text: string) => boolean | string | Promise<boolean | string>
  /** What the comments are about, for the list's accessible name ("OPS-142"). */
  subject: string
}) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const now = useNow()
  const done = (r: boolean | string) => {
    if (r === true) {
      setText('')
      setError(null)
    } else setError(typeof r === 'string' ? r : 'Not posted. Try again.')
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim() || busy || !onPost) return
    let r: boolean | string | Promise<boolean | string>
    try {
      r = onPost(text.trim())
    } catch (err) {
      r = err instanceof Error && err.message ? err.message : false
    }
    if (!(r instanceof Promise)) return done(r)
    setBusy(true)
    void r
      .catch((err: unknown) => (err instanceof Error && err.message ? err.message : false))
      .then((v) => {
        setBusy(false)
        done(v)
      })
  }
  return (
    <div className="flex flex-col gap-3">
      {comments.length === 0 ? (
        <p className="flex items-center gap-2 text-xs text-fg-muted"><MessageSquare size={13} aria-hidden /> No comments yet.</p>
      ) : (
        <ol aria-label={`Comments on ${subject}`} className="flex flex-col gap-3">
          {comments.map((c) => (
            <li key={c.id} className="flex gap-2">
              <Avatar name={c.author} />
              <div className="min-w-0 flex-1 rounded-md border border-line bg-surface-1 px-3 py-2">
                <div className="flex flex-wrap items-baseline gap-x-2 text-2xs">
                  <span className="font-semibold text-fg">{c.author}</span>
                  <time dateTime={c.at.toISOString()} title={formatDateTime(c.at)} className="text-fg-muted">{relativeTime(c.at, now)}</time>
                </div>
                <p className="mt-1 text-xs break-words whitespace-pre-wrap text-fg">{c.text}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {onPost && <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor={id} className="text-2xs font-medium text-fg-muted">Add a comment</label>
        <TextArea
          id={id}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write a comment…"
          aria-invalid={!!error || undefined}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e)
          }}
        />
        {error && <p role="alert" className="text-2xs text-danger-text">{error}</p>}
        <div className="flex items-center gap-2">
          <Button type="submit" variant="secondary" disabled={!text.trim()} loading={busy}>Post comment</Button>
          <span className="text-2xs text-fg-muted">or Ctrl+Enter</span>
        </div>
      </form>}
    </div>
  )
}
