import clsx from 'clsx'

/** Indeterminate progress. Pass `label` when it's the only sign something is happening. */
export function Spinner({ size = 16, label, className }: { size?: number; label?: string; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={clsx('animate-spin', className)}
    >
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity={0.25} strokeWidth={2} />
      <path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
    </svg>
  )
}

/** Determinate progress, 0–1. */
export function ProgressBar({ value, intent = 'primary', label, className }: {
  value: number
  intent?: 'primary' | 'success' | 'warning' | 'danger'
  label: string
  className?: string
}) {
  const fill = { primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' }[intent]
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={clsx('h-1.5 w-full overflow-hidden rounded-full bg-surface-active forced-colors:outline forced-colors:outline-line', className)}
    >
      <div className={clsx('h-full rounded-full transition-[width] duration-(--duration-slow)', fill)} style={{ width: `${pct}%` }} />
    </div>
  )
}
