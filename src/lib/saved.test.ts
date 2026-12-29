import { expect, test } from 'vitest'
import { parseList } from './list'
import { encode, fromHash, readSaved } from './saved'

// A link made by the first version of Common Ground: seven columns, no travel choice.
const old = { a: 60, p: [['Ann', 'SW1A 1AA, Westminster', 51.501, -0.1416, 0, -1, 'm'], ['Zoë', 'Leeds', 53.8, -1.55, -40, 0, 'h']] }

test('links from the first version still open', () => {
  const saved = readSaved(fromHash(`#d=${encode(JSON.stringify(old))}`), 30)!
  expect(saved.alpha).toBe(0.6)
  expect(saved.goal).toBe('fastest')
  expect(saved.people).toEqual([
    { name: 'Ann', label: 'SW1A 1AA, Westminster', lat: 51.501, lng: -0.1416, w: 0, carMode: 'meet', travel: 'any', ride: null },
    { name: 'Zoë', label: 'Leeds', lat: 53.8, lng: -1.55, w: -40, carMode: 'home', travel: 'any', ride: 0 },
  ])
})

test('a fairness of 0 is kept, and a missing one is the default', () => {
  expect(readSaved({ a: 0, p: [] }, 30)!.alpha).toBe(0)
  expect(readSaved({ p: [] }, 30)!.alpha).toBe(0.75)
})

test('bad rows are dropped and rides still point at the right person', () => {
  const saved = readSaved({ p: [['Bad', 'x', null, 1], ['Driver', '', 51, 0, 0, -1, 'h'], ['Rider', '', 52, 0, 0, 1, 'h'], ['Self', '', 53, 0, 0, 3, 'h'], ['Chain', '', 54, 0, 0, 2, 'h']] }, 30)!
  expect(saved.people.map((p) => [p.name, p.ride])).toEqual([['Driver', null], ['Rider', 0], ['Self', null], ['Chain', null]])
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
