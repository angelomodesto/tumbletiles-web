// Shared board styling utility. Simulator supplies actual assembly neighbors; TutorialBoard supplies
// adjacent practice robots of the single lesson type. Returns React style properties for the cell.

import type { CSSProperties } from 'react' // Type-check values passed to React’s inline style prop.


// ============================================================
// SECTION: ROBOT BOND APPEARANCE
// Purpose: Use directional flags to close visible edges inside an assembly. Gap thresholds shrink
// unbonded outlines at lower zoom.
// ============================================================

/** Which sides of a robot are bonded to the robot next to it. */
export interface BondSides {
  n: boolean
  e: boolean
  s: boolean
  w: boolean
}

/** Width of the gap drawn on a robot's unbonded sides: wider on bigger squares, none on tiny ones. */
export function bondGap(cell: number): number {
  return cell >= 24 ? 3 : cell >= 12 ? 2 : cell >= 6 ? 1 : 0 // Scale the visible gap down as the cell gets smaller.
}

/**
 * Draws bonds. Each robot gets a thin gap in the empty-square colour on every side that is
 * not bonded, and the grid line on a bonded side takes the robot's colour. A bonded group
 * then reads as one solid piece, and robots that only touch stay visibly apart, whatever
 * their colour.
 */
export function bondStyle(color: string, sides: BondSides, gap: number): CSSProperties {
  const style: CSSProperties = { backgroundColor: color } // Set the robot fill before styling its seams.
  // The grid owns its internal seams on the right and bottom. Paint a bonded seam with the robot
  // color.
  if (sides.e) style.borderRightColor = color // Color the seam owned by this cell's right border.
  if (sides.s) style.borderBottomColor = color // Color the seam owned by this cell's bottom border.
  if (gap === 0) return style // Skip inset gap styling at tiny cell sizes.
  const edge = 'var(--color-surface)' // Match the unbonded gap to the empty board surface.
  // Draw inset surface-color strips on unbonded edges without changing cell layout.
  const shadows = [ // Build inset strips for the unbonded sides.
    !sides.n && `inset 0 ${gap}px 0 ${edge}`,
    !sides.s && `inset 0 -${gap}px 0 ${edge}`,
    !sides.w && `inset ${gap}px 0 0 ${edge}`,
    !sides.e && `inset -${gap}px 0 0 ${edge}`,
  ].filter(Boolean)
  if (shadows.length) style.boxShadow = shadows.join(', ') // Combine the inset strips into one inline CSS declaration.
  return style
}
