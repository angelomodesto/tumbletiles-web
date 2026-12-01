import type { CSSProperties } from 'react'

/** Which sides of a robot are bonded to the robot next to it. */
export interface BondSides {
  n: boolean
  e: boolean
  s: boolean
  w: boolean
}

/** Width of the gap drawn on a robot's unbonded sides: wider on bigger squares, none on tiny ones. */
export function bondGap(cell: number): number {
  return cell >= 24 ? 3 : cell >= 12 ? 2 : cell >= 6 ? 1 : 0
}

/**
 * Draws bonds. Each robot gets a thin gap in the empty-square colour on every side that is
 * not bonded, and the grid line on a bonded side takes the robot's colour. A bonded group
 * then reads as one solid piece, and robots that only touch stay visibly apart, whatever
 * their colour.
 */
export function bondStyle(color: string, sides: BondSides, gap: number): CSSProperties {
  const style: CSSProperties = { backgroundColor: color }
  if (sides.e) style.borderRightColor = color
  if (sides.s) style.borderBottomColor = color
  if (gap === 0) return style
  const edge = 'var(--color-surface)'
  const shadows = [
    !sides.n && `inset 0 ${gap}px 0 ${edge}`,
    !sides.s && `inset 0 -${gap}px 0 ${edge}`,
    !sides.w && `inset ${gap}px 0 0 ${edge}`,
    !sides.e && `inset -${gap}px 0 0 ${edge}`,
  ].filter(Boolean)
  if (shadows.length) style.boxShadow = shadows.join(', ')
  return style
}
