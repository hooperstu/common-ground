import { expect, test } from 'vitest'
import { parseList } from './list'
import { encode, fromHash, OWN_WAY, readSaved } from './saved'

// A link made by the first version of Common Ground: seven columns, no travel choice.
const old = { a: 60, p: [['Ann', 'SW1A 1AA, Westminster', 51.501, -0.1416, 0, -1, 'm'], ['Zoë', 'Leeds', 53.8, -1.55, -40, 0, 'h']] }

test('links from the first version still open', () => {
  const saved = readSaved(fromHash(`#d=${encode(JSON.stringify(old))}`), 30)!
  expect(saved).not.toHaveProperty('alpha')
  expect(saved.goal).toBe('time')
  expect(saved.people).toEqual([
    { name: 'Ann', label: 'SW1A 1AA, Westminster', lat: 51.501, lng: -0.1416, w: 0, carMode: 'auto', travel: 'any', ride: 'auto' },
    { name: 'Zoë', label: 'Leeds', lat: 53.8, lng: -1.55, w: -40, carMode: 'meet', travel: 'any', ride: 0 },
  ])
})

test('bad rows are dropped and rides still point at the right person', () => {
  const saved = readSaved({ p: [['Bad', 'x', null, 1], ['Driver', '', 51, 0, 0, -1, 'h'], ['Rider', '', 52, 0, 0, 1, 'h'], ['Self', '', 53, 0, 0, 3, 'h'], ['Chain', '', 54, 0, 0, 2, 'h']] }, 30)!
  expect(saved.people.map((p) => [p.name, p.ride])).toEqual([['Driver', 'auto'], ['Rider', 0], ['Self', 'auto'], ['Chain', 'auto']])
})

test('nonsense is ignored', () => {
  expect(fromHash('#d=not-json')).toBeNull()
  expect(readSaved({ p: 'x' }, 30)).toBeNull()
})

test('a pasted list has an optional name before the first comma', () => {
  expect(parseList('Ann, 10 High St, York\n\n LS1 4DY ')).toEqual([
    { name: 'Ann', query: '10 High St, York', line: 'Ann, 10 High St, York' },
    { name: '', query: 'LS1 4DY', line: 'LS1 4DY' },
  ])
})

const row = (name: string, ride: number, mode: 'm' | 'h') => [name, '', 51, -2, 0, ride, mode]
const modes = (data: unknown) => readSaved(data, 30)!.people.map((p) => [p.carMode, p.ride])

test('a list from before several stops hands the driver\'s choice to each passenger', () => {
  expect(modes({ a: 75, p: [row('Driver', -1, 'm'), row('One', 0, 'h'), row('Two', 0, 'h'), row('Alone', -1, 'h')] }))
    .toEqual([['auto', 'auto'], ['meet', 0], ['meet', 0], ['auto', 'auto']])
})

test('a newer list keeps each passenger\'s own choice', () => {
  expect(modes({ v: 2, a: 75, p: [row('Driver', -1, 'h'), row('One', 0, 'm'), row('Two', 0, 'h')] }))
    .toEqual([['auto', 'auto'], ['meet', 0], ['home', 0]])
})

test('a list says which choices are left to the plans', () => {
  const at = (name: string, ride: number, mode: 'a' | 'm' | 'h') => [name, '', 51, -2, 0, ride, mode]
  expect(modes({ v: 3, p: [at('Driver', -1, 'a'), at('One', 0, 'a'), at('Two', 0, 'h'), at('Alone', OWN_WAY, 'a'), at('Door', -1, 'h')] }))
    .toEqual([['auto', 'auto'], ['auto', 0], ['home', 0], ['auto', null], ['home', 'auto']])
})

test('goals from earlier links open the nearest plan', () => {
  const goal = (g?: string) => readSaved({ v: 2, g, p: [] }, 30)!.goal
  expect([goal(), goal('f'), goal('c'), goal('e'), goal('d'), goal('n'), goal('b')]).toEqual(['time', 'time', 'economy', 'economy', 'distance', 'environment', 'balance'])
})
