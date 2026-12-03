import { describe, expect, it } from 'vitest'
import { parseSequence } from './sequence'

describe('reading a tilt sequence', () => {
  it('reads N, E, S and W, ignoring spaces, commas and case', () => {
    expect(parseSequence('ES en, w\nS')).toEqual(['E', 'S', 'E', 'N', 'W', 'S'])
    expect(parseSequence('  ')).toEqual([])
  })

  it('refuses any other character and names it', () => {
    expect(() => parseSequence('NEX')).toThrow('"X" is not a direction')
    expect(() => parseSequence('N1')).toThrow('"1" is not a direction')
  })
})
