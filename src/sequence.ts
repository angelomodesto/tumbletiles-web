import type { Direction } from './engine'

/**
 * Reads a tilt sequence such as "ESEN WSWS" or "n, e, s, w" into directions. Spaces, commas
 * and case are ignored, so a sequence copied from a paper or a desktop sequence file works.
 * Any other character is refused, so a typo never plays a different sequence.
 */
export function parseSequence(text: string): Direction[] {
  const letters = text.toUpperCase().replace(/[\s,]/g, '')
  const bad = letters.match(/[^NESW]/)
  if (bad) throw new Error(`A sequence uses only N, E, S and W. "${bad[0]}" is not a direction.`)
  return [...letters] as Direction[]
}
