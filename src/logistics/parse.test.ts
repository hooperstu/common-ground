import { describe, expect, it } from 'vitest'
import { parseAddresses, postcodeIn, runTogether, sameKey } from './parse'

describe('parseAddresses', () => {
  it.each<[string, string, string[]]>([
    ['postcodes', 'BS1 4DJ, ba1 1aa,SW1A 2AA', ['BS1 4DJ', 'ba1 1aa', 'SW1A 2AA']],
    ['full addresses in one line', '10 High Street, Bristol, BS1 4DJ, 5 Mill Lane, Bath, BA1 1AA', ['10 High Street, Bristol, BS1 4DJ', '5 Mill Lane, Bath, BA1 1AA']],
    ['a business name and a flat', 'Acme Ltd, Unit 4, 10 High Street, Bristol BS1 4DJ, Flat 2, 5 Mill Lane, Bath BA1 1AA', ['Acme Ltd, Unit 4, 10 High Street, Bristol BS1 4DJ', 'Flat 2, 5 Mill Lane, Bath BA1 1AA']],
    ['house numbers without postcodes', '10 Downing Street, London, 221B Baker Street, London', ['10 Downing Street, London', '221B Baker Street, London']],
    ['towns', 'Bath, Wells, Frome', ['Bath', 'Wells', 'Frome']],
    ['towns with counties', 'Bath, Somerset, Truro, Cornwall, UK', ['Bath, Somerset', 'Truro, Cornwall, UK']],
    ['a country after the postcode', '10 High Street, Bristol, BS1 4DJ, UK, BA1 1AA', ['10 High Street, Bristol, BS1 4DJ, UK', 'BA1 1AA']],
    ['postcodes then towns', 'BS1 4DJ, Bath, Wells', ['BS1 4DJ', 'Bath', 'Wells']],
    ['one per line', 'Temple Meads, Bristol\nThe Pump Room, Bath\n', ['Temple Meads, Bristol', 'The Pump Room, Bath']],
    ['a list broken over lines', 'BS1 4DJ,\nBA1 1AA,\nSW1A 2AA', ['BS1 4DJ', 'BA1 1AA', 'SW1A 2AA']],
    ['quoted, as in CSV', '"Temple Meads, Bristol","The Pump Room, Bath"', ['Temple Meads, Bristol', 'The Pump Room, Bath']],
    ['semicolons', 'Temple Meads, Bristol; The Pump Room, Bath', ['Temple Meads, Bristol', 'The Pump Room, Bath']],
    ['continental', 'Rue de Rivoli 12, 75001 Paris, France, Hauptstrasse 5, 10115 Berlin', ['Rue de Rivoli 12, 75001 Paris, France', 'Hauptstrasse 5, 10115 Berlin']],
    ['empty parts', ' , ,BS1 4DJ,, ', ['BS1 4DJ']],
    ['nothing', ' ,\n', []],
  ])('%s', (_, text, expected) => expect(parseAddresses(text)).toEqual(expected))
})

it('finds and tidies the postcode', () => {
  expect(postcodeIn('10 High Street, bs14dj')).toBe('BS1 4DJ')
  expect(postcodeIn('10 High Street')).toBeNull()
})

it('sees through punctuation and case', () => expect(sameKey('10 High St., Bath')).toBe(sameKey('10 high st bath')))

it('notices what may be several addresses read as one', () => {
  expect(runTogether('Newport, Wells, BS8 4LB')).toBe(true)
  expect(runTogether('Wells, BA5 2RB')).toBe(false)
  expect(runTogether('Acme Ltd, 10 High Street, Bristol, BS1 4DJ')).toBe(false)
})
