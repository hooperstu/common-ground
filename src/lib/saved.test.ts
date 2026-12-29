import { expect, test } from 'vitest'
import { readSaved } from './saved'

const row = (name: string, ride: number, mode: 'm' | 'h') => [name, '', 51, -2, 0, ride, mode]
const modes = (data: unknown) => readSaved(data, 30)!.people.map((p) => [p.carMode, p.ride])

test('a list from before several stops hands the driver\'s choice to each passenger', () => {
  expect(modes({ a: 75, p: [row('Driver', -1, 'm'), row('One', 0, 'h'), row('Two', 0, 'h'), row('Alone', -1, 'h')] }))
    .toEqual([['home', null], ['meet', 0], ['meet', 0], ['home', null]])
})

test('a newer list keeps each passenger\'s own choice', () => {
  expect(modes({ v: 2, a: 75, p: [row('Driver', -1, 'h'), row('One', 0, 'm'), row('Two', 0, 'h')] }))
    .toEqual([['home', null], ['meet', 0], ['home', 0]])
})
