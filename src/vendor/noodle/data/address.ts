/**
 * A list's search, filters, compartments and sort in the page's address
 * (FB-221), named the same way in every app so any page can link to a
 * filtered list:
 *
 *   ?q=orders&layer=marts&layer=staging&compartment=maritime&sort=-updated
 *
 * `q` is the search, `compartment` the compartments, `sort` a field key (with
 * a minus for descending; empty for unsorted), and every other name a filter's
 * field key. A choice of several values repeats its name. Names the list
 * doesn't own (a time window, a tab) are left alone.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { ListQuery, SourceSort } from './source'

/** What a list is narrowed to and how it is ordered. `sort` null is unsorted; left out, the list's default. */
export type ListFilters = Pick<ListQuery, 'search' | 'filters' | 'compartments'> & { sort?: SourceSort | null }

/** How a change should reach the address: `replace` for one that Back shouldn't step through (typing in the search). */
export type ListFiltersChange = { replace?: boolean }

const OWN = ['q', 'compartment', 'sort']

/** The state as URL parameters, over a copy of `params`. `keys` are the filters the list owns, cleared first. */
export function listFiltersToParams(state: ListFilters, keys: string[], params?: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams(params)
  for (const k of [...OWN, ...keys]) p.delete(k)
  if (state.search?.trim()) p.set('q', state.search.trim())
  for (const k of keys) if (!OWN.includes(k)) for (const v of state.filters?.[k] ?? []) p.append(k, v)
  for (const c of state.compartments ?? []) p.append('compartment', c)
  if (state.sort !== undefined) p.set('sort', state.sort ? `${state.sort.desc ? '-' : ''}${state.sort.key}` : '')
  return p
}

/** The state from URL parameters. Only the filters in `keys` are read: the address is typed by anyone. */
export function listFiltersFromParams(params: URLSearchParams, keys: string[]): ListFilters {
  const values = (k: string) => [...new Set(params.getAll(k).filter(Boolean))]
  const filters = Object.fromEntries(keys.filter((k) => !OWN.includes(k)).map((k) => [k, values(k)] as const).filter(([, v]) => v.length))
  const sort = params.get('sort')
  return {
    search: params.get('q') || undefined,
    filters,
    compartments: values('compartment'),
    sort: sort === null ? undefined : sort === '' || sort === '-' ? null : { key: sort.replace(/^-/, ''), desc: sort.startsWith('-') },
  }
}

/** Fired after useListFilters writes, since pushState tells nobody. */
const CHANGED = 'noodle:address'

function subscribe(onChange: () => void) {
  // The Navigation API also sees an app router's pushState; without it, the router's own render does.
  const nav = (window as { navigation?: EventTarget }).navigation
  const events = ['popstate', 'hashchange', CHANGED]
  events.forEach((e) => window.addEventListener(e, onChange))
  nav?.addEventListener('currententrychange', onChange)
  return () => {
    events.forEach((e) => window.removeEventListener(e, onChange))
    nav?.removeEventListener('currententrychange', onChange)
  }
}

/**
 * A list's state kept in the page's address, for SourceCollection's `query`
 * and `onQueryChange`. It follows the address: a link on the same page, Back
 * and Forward all narrow the list without loading it again. Give it the keys
 * of the filters the list offers.
 */
export function useListFilters(keys: string[]): [ListFilters, (next: ListFilters, change?: ListFiltersChange) => void] {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => '')
  const names = keys.join('\n')
  const state = useMemo(() => listFiltersFromParams(new URLSearchParams(search), names ? names.split('\n') : []), [search, names])
  const set = useCallback((next: ListFilters, change: ListFiltersChange = {}) => {
    const p = listFiltersToParams(next, names ? names.split('\n') : [], new URLSearchParams(window.location.search)).toString()
    const url = `${window.location.pathname}${p ? `?${p}` : ''}${window.location.hash}`
    if (url === `${window.location.pathname}${window.location.search}${window.location.hash}`) return
    if (change.replace) window.history.replaceState(window.history.state, '', url)
    else window.history.pushState(window.history.state, '', url)
    window.dispatchEvent(new Event(CHANGED))
  }, [names])
  return [state, set]
}
