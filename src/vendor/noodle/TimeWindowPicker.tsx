import { LiveStatus } from './soup/LiveStatus'
import { TimeRangePicker, useAutoRefresh } from './TimeRange'
import { isRelativeRange, type TimeWindow } from './timeWindow'

export type TimeWindowPickerProps = {
  /** The page's one window, from useTimeWindow. */
  window: TimeWindow
  onWindowChange: (window: TimeWindow) => void
  /** Read everything the window governs again: the refresh button, and the timer while one is set. */
  onRefresh: () => void
  /** When it was last read. */
  updatedAt?: Date | null
  /** The first read is going on. */
  loading?: boolean
  /** A later read is going on, with the last answer still in view. */
  refreshing?: boolean
  /** The last read failed: what is in view is old. */
  stale?: boolean
  /** Say how fresh the page is, beside the picker. Default true; false where the list below says it itself (SourceCollection). */
  freshness?: boolean
}

/**
 * The page's time window and how fresh what it governs is: LiveStatus, TimeRangePicker and the
 * refresh timer joined up. Put it in the bar above everything it governs. A window between two fixed
 * times can't change by itself, so its timer rests.
 */
export function TimeWindowPicker({ window: win, onWindowChange, onRefresh, updatedAt, loading = false, refreshing = false, stale = false, freshness = true }: TimeWindowPickerProps) {
  const every = isRelativeRange(win.range) ? win.refresh : 0
  useAutoRefresh(every, onRefresh)
  return (
    <>
      {freshness && <LiveStatus updatedAt={updatedAt ?? null} loading={loading} stale={stale} live={every > 0} />}
      <TimeRangePicker
        size="sm"
        value={win.range}
        onValueChange={(range) => onWindowChange({ ...win, range })}
        refresh={win.refresh}
        onRefreshChange={(refresh) => onWindowChange({ ...win, refresh })}
        onRefresh={onRefresh}
        refreshing={loading || refreshing}
      />
    </>
  )
}
