/**
 * SecretInput: a write-only credential box (FB-035, FB-037 `secret` field
 * kind). Once saved, a secret is never shown again: the input only knows
 * whether one is set, when it was replaced and by whom. "Replace" opens a
 * masked box for a new one; "Keep the current one" puts it back. A paste-only
 * mode refuses typing (long keys copied from a vault), and a per-type format
 * check says what is wrong in words. `SECRET_CHECKS` holds the common checks.
 */
import { useEffect, useId, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { Eye, EyeOff, KeyRound, RotateCcw } from 'lucide-react'
import clsx from 'clsx'
import { Button, IconButton } from '../Button'
import { TextInput } from '../Input'
import { formatUtc } from '../time'
import type { SecretValue } from '../record/types'

export type SecretInputProps = {
  /** What is stored now: set or not, when it was replaced and by whom. Never the secret itself. */
  value: SecretValue | null
  /** The new secret as it is typed or pasted, or null when nothing new is pending (cleared, or "Keep the current one"). */
  onChange: (secret: string | null) => void
  /** Accessible name ("SFTP key", "Database password"); also names Replace ("Replace SFTP key"). */
  label: string
  /** A format or strength check for this connector type: return what is wrong in words, or nothing. See SECRET_CHECKS. */
  check?: (secret: string) => string | undefined
  /** Only accept a pasted value, never typed (for long keys copied from a vault). Deleting still works. */
  pasteOnly?: boolean
  /** One line under the box ("Copied from the vault entry for this host"). */
  help?: string
  /** Read only: shows whether a secret is set, with no Replace. */
  disabled?: boolean
  /** Id of the input, so a Field label can point at it. */
  id?: string
  /** Layout only. */
  className?: string
}

/** Lower-case the first letter for use mid-sentence, unless it starts an acronym ("SFTP key" stays). */
const midSentence = (s: string) => (s.length > 1 && s[1] === s[1].toUpperCase() && /[A-Z]/.test(s[1]) ? s : s.charAt(0).toLowerCase() + s.slice(1))

/** Keys that type text: refused in paste-only mode. Navigation, deleting and shortcuts (paste) still work. */
const isTyping = (e: KeyboardEvent) => !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1

/** Which stored secret this is: a new key means a save happened, so the box closes and forgets the draft. */
const storedKey = (v: SecretValue | null) => (v?.set ? `set:${v.updatedAt?.getTime() ?? ''}:${v.by ?? ''}` : 'unset')

export function SecretInput({ value, onChange, label, check, pasteOnly, help, disabled, id, className }: SecretInputProps) {
  const set = !!value?.set
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [shown, setShown] = useState(false)
  const [key, setKey] = useState(() => storedKey(value))
  const autoId = useId()
  const inputId = id ?? autoId
  const noteId = `${inputId}-note`
  const inputRef = useRef<HTMLInputElement>(null)
  const replaceRef = useRef<HTMLButtonElement>(null)
  const focusNext = useRef<'input' | 'replace' | null>(null)

  // A save (a new stored value) closes the box and forgets the draft: never shown again.
  const nextKey = storedKey(value)
  if (nextKey !== key) {
    setKey(nextKey)
    if (value?.set) {
      setEditing(false)
      setDraft('')
      setShown(false)
    }
  }

  useEffect(() => {
    if (focusNext.current === 'input') inputRef.current?.focus()
    if (focusNext.current === 'replace') replaceRef.current?.focus()
    focusNext.current = null
  }, [editing])

  const problem = draft ? check?.(draft) : undefined
  const name = midSentence(label)

  const update = (text: string) => {
    setDraft(text)
    onChange(text ? text : null)
  }
  const replace = () => {
    focusNext.current = 'input'
    setEditing(true)
  }
  const keep = () => {
    focusNext.current = 'replace'
    setDraft('')
    setShown(false)
    setEditing(false)
    onChange(null)
  }

  if (set && !editing) {
    return (
      <div className={clsx('flex flex-wrap items-center gap-2', className)} role="group" aria-label={label}>
        <span className="inline-flex items-center gap-1.5 text-xs text-fg">
          <KeyRound size={13} aria-hidden className="text-fg-muted" />
          <span aria-hidden className="font-mono tracking-widest text-fg-muted">••••••••</span>
          <span>Set{value?.updatedAt ? `, replaced ${formatUtc(value.updatedAt)}` : ''}{value?.by ? ` by ${value.by}` : ''}</span>
        </span>
        {!disabled && (
          <Button ref={replaceRef} size="sm" variant="secondary" aria-label={`Replace ${name}`} onClick={replace}>
            Replace
          </Button>
        )}
      </div>
    )
  }

  if (disabled && !set) {
    return (
      <div className={clsx('flex items-center gap-1.5 text-xs text-fg-muted', className)} role="group" aria-label={label}>
        <KeyRound size={13} aria-hidden />
        <span>Not set</span>
      </div>
    )
  }

  const notes = [problem, pasteOnly ? 'Paste the value; typing is turned off.' : undefined, help].filter(Boolean)
  return (
    <div className={clsx('flex flex-col gap-1', className)}>
      <div className="flex flex-wrap items-center gap-1">
        <TextInput
          ref={inputRef}
          id={inputId}
          aria-label={set ? `New ${name}` : label}
          type={shown ? 'text' : 'password'}
          autoComplete="new-password"
          spellCheck={false}
          className="min-w-40 flex-1 font-mono"
          value={draft}
          disabled={disabled}
          aria-invalid={problem ? true : undefined}
          aria-describedby={notes.length ? noteId : undefined}
          onChange={(e) => update(e.target.value)}
          onKeyDown={pasteOnly ? (e) => isTyping(e) && e.preventDefault() : undefined}
          onBeforeInput={
            pasteOnly
              ? (e: FormEvent<HTMLInputElement>) => {
                  const t = (e.nativeEvent as InputEvent).inputType
                  if (t && t !== 'insertFromPaste' && !t.startsWith('delete')) e.preventDefault()
                }
              : undefined
          }
          onPaste={pasteOnly ? (e: ClipboardEvent<HTMLInputElement>) => { e.preventDefault(); update(e.clipboardData.getData('text').trim()) } : undefined}
          onDrop={(e) => e.preventDefault()}
        />
        <IconButton label={shown ? `Hide ${name}` : `Show ${name} while typing`} icon={shown ? EyeOff : Eye} onClick={() => setShown((s) => !s)} disabled={disabled || !draft} />
        {set && (
          <Button size="sm" variant="secondary" icon={RotateCcw} onClick={keep}>
            Keep the current one
          </Button>
        )}
      </div>
      {notes.length > 0 && (
        <p id={noteId} aria-live="polite" className={clsx('flex items-center gap-1 text-2xs', problem ? 'text-danger-text' : 'text-fg-muted')}>
          {notes.join(' ')}
        </p>
      )}
    </div>
  )
}

/**
 * Format checks for common secret types, for SecretInput's `check`. Each
 * returns what is wrong in plain words, or undefined when it looks right. They
 * check shape only; the connection test proves the secret works.
 */
export const SECRET_CHECKS = {
  /** A password: at least 12 characters, no spaces at either end. */
  password: (s: string) =>
    s.length < 12 ? `Use at least 12 characters (${s.length} so far).` : s !== s.trim() ? 'Remove the spaces at the start or end.' : undefined,
  /** An SSH private key for an SFTP drop, in OpenSSH or PEM form, whole. */
  sshPrivateKey: (s: string) => {
    const t = s.trim()
    if (!/^-----BEGIN (OPENSSH|RSA|EC) PRIVATE KEY-----/.test(t)) return 'This is not a private key: it should start with "-----BEGIN OPENSSH PRIVATE KEY-----".'
    if (!/-----END (OPENSSH|RSA|EC) PRIVATE KEY-----$/.test(t)) return 'The key is cut short: copy it to the "-----END … PRIVATE KEY-----" line.'
    return undefined
  },
  /** An S3-compatible secret access key: 40 characters of letters, digits, + and /. */
  s3SecretKey: (s: string) =>
    /^[A-Za-z0-9+/]{40}$/.test(s) ? undefined : `An S3 secret key is 40 letters, digits, + or / (this is ${s.length} characters${/\s/.test(s) ? ', with spaces' : ''}).`,
  /** An API token: at least 20 characters, no spaces. */
  apiToken: (s: string) => (/\s/.test(s) ? 'A token has no spaces.' : s.length < 20 ? 'This looks too short for a token.' : undefined),
} satisfies Record<string, (secret: string) => string | undefined>
