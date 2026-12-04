import { describe, it, expect } from 'vitest'
import { parseNumber, parseDistance, parseDate } from './parse'

describe('parseNumber', () => {
  it.each([
    ['60,733', 60733],
    ['54,999,269', 54999269],
    ['1,234,567', 1234567],
    ['288.868', 288868], // European thousands (t3)
    ['339.597.305', 339597305],
    ['1 234 567', 1234567], // French
    ['1 234 567', 1234567], // narrow no-break space
    ["1'234'567", 1234567], // Swiss
    ['42', 42],
    ['0', 0],
    ['1234567', 1234567],
    ['  26,637 ', 26637],
  ])('%s → %d', (text, expected) => {
    expect(parseNumber(text)).toBe(expected)
  })

  it.each([
    '',
    'abc',
    '12,34', // bad grouping
    '1,2345',
    '1,234.5', // decimals aren't counts
    ',123',
    '123,',
    '60,73З', // OCR junk
    '-5',
  ])('%j → null', (text) => {
    expect(parseNumber(text)).toBeNull()
  })
})

describe('parseDistance', () => {
  it.each([
    ['1,505.5 km', 1505.5],
    ['12,345.6 km', 12345.6],
    ['24,822.7 km', 24822.7],
    ['9.732,6 km', 9732.6], // European (t3)
    ['32.3 km', 32.3],
    ['0.4 km', 0.4],
    ['1,505 km', 1505], // 3 digits after the comma = thousands
    ['1.505 km', 1505],
    ['1,505.5km', 1505.5],
    ['1,505.5 KM', 1505.5],
    ['1,505.5', 1505.5], // unit missing → km
    ['12,592.10 km', 12592.1],
  ])('%s → %d km', (text, expected) => {
    expect(parseDistance(text)).toBeCloseTo(expected, 6)
  })

  it('a number without a unit uses the default unit', () => {
    expect(parseDistance('10', 'mi')).toBeCloseTo(16.09344, 6)
    expect(parseDistance('10 km', 'mi')).toBe(10)
  })

  it('converts miles to km', () => {
    expect(parseDistance('10 mi')).toBeCloseTo(16.09344, 6)
    expect(parseDistance('1,000.5 mi')).toBeCloseTo(1610.148672, 6)
  })

  it.each(['', 'km', 'Distance Walked', '1,50.5 km', '1.505.5,5.5 km', '12 ft'])('%j → null', (text) => {
    expect(parseDistance(text)).toBeNull()
  })
})

describe('parseDate', () => {
  it.each([
    ['8/7/2026', '2026-08-07'], // t1: '/' ambiguous → M/D/Y
    ['7/14/2016', '2016-07-14'], // day > 12 → M/D/Y
    ['7/6/2016', '2016-07-06'], // t4: ambiguous '/' → M/D/Y
    ['7/27/2016', '2016-07-27'],
    ['16-7-2016', '2016-07-16'], // t3: first > 12 → D/M/Y
    ['6-7-2016', '2016-07-06'], // ambiguous '-' → D/M/Y
    ['14.07.2016', '2016-07-14'],
    ['16/7/2016', '2016-07-16'], // '/' but first > 12 → D/M/Y
    ['2016/07/14', '2016-07-14'], // year first (ja/zh)
    ['2016-7-6', '2016-07-06'],
    ['11/30/2026', '2026-11-30'],
    [' 8/7/2026. ', '2026-08-07'],
    ['2/29/2024', '2024-02-29'], // leap year
  ])('%s → %s', (text, expected) => {
    expect(parseDate(text)).toBe(expected)
  })

  it('honours an explicit order', () => {
    expect(parseDate('7/6/2016', 'DMY')).toBe('2016-06-07')
    expect(parseDate('6-7-2016', 'MDY')).toBe('2016-06-07')
    expect(parseDate('16-7-2016', 'MDY')).toBeNull() // month 16
  })

  it.each([
    '',
    'Start Date:',
    '13/13/2016',
    '2/30/2024',
    '2/29/2023', // not a leap year
    '7/6/16', // 2-digit year
    '7/6-2016', // mixed separators
    '0/6/2016',
    '7/6',
  ])('%j → null', (text) => {
    expect(parseDate(text)).toBeNull()
  })
})
