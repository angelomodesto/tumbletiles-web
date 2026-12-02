// Engine bonding and assembly formation. Uses types.ts and board.ts occupancy. step.ts and the state
// and XML layers trigger activation after movement, edits or import.

import type { Board, GlueFunction, Polyomino, Tile, StickingRule } from './types' // Share the engine model and compass offsets.
import { occupancy } from './board' // Use placement, occupancy, or coordinate helpers.


// ============================================================
// SECTION: GLUE LABELS AND TEMPERATURE
// Purpose: Use the tuple's N/E/S/W order. Temperature is the threshold for aggregate contact
// strength; same-type simulator boards use the default threshold of 1.
// ============================================================

/** Index of each side within a tile's glue labels. */
const N = 0
const E = 1
const S = 2
const W = 3

/** Strengths used by tumbletiles.py, where every known label is worth 1. */
export const DEFAULT_GLUE_FUNCTION: GlueFunction = {
  N: 1, E: 1, S: 1, W: 1,
  A: 1, B: 1, C: 1, D: 1,
  X: 1, Y: 1, Z: 1,
}

/** Temperature used by tumbletiles.py: tiles join once strength reaches 1. */
export const DEFAULT_TEMPERATURE = 1


// ============================================================
// SECTION: STICKING RULES AND MANHATTAN DISTANCE
// Purpose: The simulator sets sameTypeOnly. Legacy engine callers can use typed pair rules or
// matching labels on the faces of mixed and untyped pairs.
// ============================================================

/**
 * When both tiles have types, their type rule replaces directional glue.
 * Mixed and untyped pairs use matching facing glue labels, retaining legacy
 * behavior on imported constructions. Type rules and glue strengths are not summed.
 * Non-touching tiles and walls never bond. A label the glue function does not list is
 * worth 1; the reference throws on an unknown label and swallows the error,
 * which silently drops the bond.
 */
function bondStrength(a: Tile, b: Tile, glueFunction: GlueFunction, rules: StickingRule[], sameTypeOnly: boolean): number {
  // Distance |dx| + |dy| is 1 for side neighbors, 2 for a diagonal neighbor, and 0 for the same
  // square.
  if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) return 0 // Require a shared side by testing Manhattan distance.
  if (sameTypeOnly) return !a.isConcrete && !b.isConcrete && a.typeId !== undefined && a.typeId === b.typeId ? 1 : 0 // For editor boards, a matching assigned type contributes one.
  if (!a.isConcrete && !b.isConcrete && (a.typeId !== undefined && b.typeId !== undefined)) {
    return rules.some(([left, right]) =>
      (left === a.typeId && right === b.typeId) || (right === a.typeId && left === b.typeId),
    ) ? 1 : 0
  }
  if (a.isConcrete || b.isConcrete) return 0 // A wall contributes no bond strength.

  let mine = '' // Hold the label from the first tile's facing side.
  let theirs = '' // Hold the opposing label from the second tile.

  if (b.x - a.x === 1 && a.y === b.y) {
    mine = a.glues[E]
    theirs = b.glues[W]
  } else if (a.x - b.x === 1 && a.y === b.y) {
    mine = a.glues[W]
    theirs = b.glues[E]
  } else if (b.y - a.y === 1 && a.x === b.x) {
    mine = a.glues[S]
    theirs = b.glues[N]
  } else if (a.y - b.y === 1 && a.x === b.x) {
    mine = a.glues[N]
    theirs = b.glues[S]
  } else {
    return 0
  }

  if (mine === '' || mine !== theirs) return 0 // Only matching nonempty faces can add legacy strength.
  // An explicit zero is returned as zero. The engine uses strength 1 when a matching label lacks its
  // own entry.
  return Object.hasOwn(glueFunction, mine) ? glueFunction[mine] : 1 // Use the recorded strength, or one for an unlisted matching label.
}


// ============================================================
// SECTION: BOND STRENGTH
// Purpose: Sum contacts across all pairs in O(a.tiles.length * b.tiles.length) time. glue.test.ts
// checks that two strength-1 contacts meet temperature 2.
// ============================================================

/**
 * Whether two polyominoes bond strongly enough to become one. Every touching
 * pair of tiles contributes, and the total is compared against the temperature,
 * as in Polyomino.CanJoin.
 */
export function canJoin(
  a: Polyomino,
  b: Polyomino,
  glueFunction: GlueFunction = DEFAULT_GLUE_FUNCTION, // Map each glue label to its numeric bond contribution.
  temperature: number = DEFAULT_TEMPERATURE, // Minimum total strength required to merge assemblies.
  rules: StickingRule[] = [],
  sameTypeOnly = false,
): boolean {
  if (a.id === b.id) return false // An assembly cannot join itself.

  let strength = 0 // Accumulate the contribution of every pair of tiles.
  for (const tile of a.tiles) {
    for (const other of b.tiles) {
      strength += bondStrength(tile, other, glueFunction, rules, sameTypeOnly) // Non-contacting pairs contribute zero to the total.
    }
  }

  return strength >= temperature // Join only if the total reaches the threshold.
}


// ============================================================
// SECTION: ASSEMBLY FORMATION
// Purpose: Update each absorbed tile's assembly ID, then remove the absorbed group from the board's
// list.
// ============================================================

/** Merges b into a and removes b from the board. */
export function join(board: Board, a: Polyomino, b: Polyomino): void {
  if (a.id === b.id) return // An assembly cannot join itself.

  for (const tile of b.tiles) {
    tile.polyId = a.id // Point the absorbed tile at the surviving assembly.
    a.tiles.push(tile) // Add the absorbed tile to the surviving group.
  }
  board.polyominoes = board.polyominoes.filter((poly) => poly.id !== b.id) // Remove the absorbed assembly from the board.
}

/**
 * Joins every pair of touching polyominoes whose glues are strong enough, and
 * keeps going until nothing else joins, since a merge can create new contacts.
 * Mirrors Board.ActivateGlues.
 */
export function activateGlues(
  board: Board, // Pass the live board or snapshot board into this operation.
  glueFunction: GlueFunction = DEFAULT_GLUE_FUNCTION, // Map each glue label to its numeric bond contribution.
  temperature: number = DEFAULT_TEMPERATURE, // Minimum total strength required to merge assemblies.
): void {
  let changed = true // Allow an initial pass to look for joins.

  while (changed) {
    changed = false // Assume this pass is the last until a merge succeeds.
    // After one merge, restart candidate discovery using the new group membership. At most P - 1
    // merges can occur from P initial groups.
    const tiles = occupancy(board) // Index the board for four direct neighbor lookups.

    for (const poly of board.polyominoes) {
      for (const tile of poly.tiles) {
        const neighbors = [ // Check the four orthogonal contacts around this tile.
          tiles.get(tile.x + 1 + ',' + tile.y),
          tiles.get(tile.x - 1 + ',' + tile.y),
          tiles.get(tile.x + ',' + (tile.y + 1)),
          tiles.get(tile.x + ',' + (tile.y - 1)),
        ]

        for (const neighbor of neighbors) {
          if (neighbor === undefined || neighbor.polyId === poly.id) continue // Skip empty cells and contacts internal to the group.

          const other = board.polyominoes.find((p) => p.id === neighbor.polyId) // Resolve the neighboring ID to a live assembly.
          if (other === undefined) continue // Skip pieces that have no movable assembly, such as walls.

          if (canJoin(poly, other, glueFunction, temperature, board.stickingRules ?? [], board.bondingMode === 'same-type')) { // Test the whole pair of assemblies under the board's policy.
            join(board, poly, other) // Merge one pair and restart using updated group membership.
            changed = true
            break
          }
        }

        if (changed) break
      }

      if (changed) break
    }
  }
}
