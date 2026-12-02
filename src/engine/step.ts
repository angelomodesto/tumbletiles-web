// Movement engine. Takes a mutable Board and a compass direction, then updates tile coordinates.
// simulatorState.ts uses step for One square and tumble for a full tilt, while demo/frames.ts
// captures individual steps for animation.

import { DELTA } from './types' // Share the engine model and compass offsets.
import type { Board, Direction, GlueFunction } from './types' // Share the engine model and compass offsets.
import { inBounds, occupancy } from './board' // Use placement, occupancy, or coordinate helpers.
import { DEFAULT_GLUE_FUNCTION, DEFAULT_TEMPERATURE, activateGlues } from './glue' // Use the engine’s bonding rules and assembly operations.


// ============================================================
// SECTION: ONE SQUARE MOVEMENT AND COLLISION DETECTION
// Purpose: Check all destinations against the original occupancy map before moving any tile. This
// allows a robot to enter a square another robot vacates in the same step.
// ============================================================

/**
 * Moves every polyomino one cell in the given direction, skipping any that are
 * blocked. Returns true when at least one polyomino moved.
 *
 * This follows Board.Step in tumbletiles.py: a polyomino is blocked if any of
 * its tiles would leave the board, or would run into a concrete tile or into a
 * polyomino that is itself blocked. Blocking is resolved to a fixed point
 * first, so a whole chain of touching polyominoes is held in place by whatever
 * stops the one at the front.
 */
export function step(board: Board, direction: Direction): boolean {
  const { dx, dy } = DELTA[direction] // Read the one-cell offset for this compass direction.
  const tiles = occupancy(board) // Capture occupancy before any assembly changes position.
  // An assembly ID enters this set at most once. Each productive scan adds at least one ID, giving
  // at most P + 1 scans for P assemblies.
  const blocked = new Set<number>() // Key the blocked set by whole assembly ID.

  let marked = true // Force a first pass even when the set starts empty.
  while (marked) { // Repeat until no new group becomes blocked.
    marked = false // Look for evidence that another scan is needed.

    for (const poly of board.polyominoes) { // Treat each assembly as one rigid unit.
      if (blocked.has(poly.id)) continue // Skip already-blocked groups in both phases.

      for (const tile of poly.tiles) { // Inspect the destination of each piece in the group.
        // Add the direction vector to each tile. One invalid destination pins the entire rigid
        // assembly.
        const nx = tile.x + dx // Compute the destination column.
        const ny = tile.y + dy // Compute the destination row.

        if (!inBounds(board, nx, ny)) { // A single off-board tile pins the whole assembly.
          blocked.add(poly.id) // Record the group as unable to move this step.
          marked = true // Rescan so groups behind this one can become blocked too.
          break // The remaining tiles cannot change this group's blocked status.
        }

        // Own tiles can occupy prospective destinations; the whole assembly translates by the same
        // offset.
        const neighbor = tiles.get(nx + ',' + ny) // Read the target cell from the pre-move map.
        if (
          neighbor !== undefined && // Continue checking only when a tile occupies the target.
          neighbor.polyId !== poly.id && // Allow an assembly to move into its own vacated cells.
          (neighbor.isConcrete || blocked.has(neighbor.polyId)) // A wall or stopped assembly blocks entry.
        ) {
          blocked.add(poly.id) // Record the group as unable to move this step.
          marked = true // Rescan so groups behind this one can become blocked too.
          break // The remaining tiles cannot change this group's blocked status.
        }
      }
    }
  }

  // All movable groups receive the same translation after blocking stabilizes. Worst case O(P*T + W)
  // time, O(T + W + P) extra space for T robots and W walls.
  let moved = false // Track whether the step changes any robot position.
  for (const poly of board.polyominoes) { // Treat each assembly as one rigid unit.
    if (blocked.has(poly.id)) continue // Skip already-blocked groups in both phases.
    for (const tile of poly.tiles) { // Translate each tile by the same offset to keep the group rigid.
      tile.x += dx // Shift the tile's column by the command offset.
      tile.y += dy // Shift the tile's row by the command offset.
    }
    moved = true // At least one entire assembly translated.
  }

  return moved // Let the caller decide whether to repeat the command.
}


// ============================================================
// SECTION: GLOBAL MOVEMENT
// Purpose: Repeat until step returns false. Every tile can travel at most cols - 1 or rows - 1
// successful moves along the chosen axis, depending on direction.
// ============================================================

/** Settings for a command. The defaults match tumbletiles.py. */
export interface TumbleOptions {
  glueFunction?: GlueFunction // Map each glue label to its numeric bond contribution.
  temperature?: number // Minimum total strength required to merge assemblies.
  /**
   * Activate glues after every step instead of once at the end. This is the
   * TumbleGlue variant in the reference, and it can bond tiles that only touch
   * while passing each other.
   */
  glueEachStep?: boolean // Check contact bonds between steps when enabled.
}

/**
 * Applies a command: steps repeatedly until nothing can move, then activates
 * glues, which is what one key press does. Mirrors Board.Tumble.
 */
export function tumble(
  board: Board, // Board this operation mutates in place.
  direction: Direction, // Compass direction shared by all eligible assemblies.
  options: TumbleOptions = {}, // Allow non-default glue strengths, threshold, and timing.
): void {
  const glueFunction = options.glueFunction ?? DEFAULT_GLUE_FUNCTION // Use supplied strengths when the caller provides them.
  const temperature = options.temperature ?? DEFAULT_TEMPERATURE // Use the default threshold when temperature is omitted.

  // Optional engine variant bonds before the first step and after each successful step. Simulator
  // One square calls step directly and then activates glues.
  if (options.glueEachStep === true) { // Enter the engine variant that checks passing contacts.
    activateGlues(board, glueFunction, temperature) // Merge compatible contacts at this point in the command.
    while (step(board, direction)) { // Continue while at least one assembly gets farther.
      activateGlues(board, glueFunction, temperature) // Merge compatible contacts at this point in the command.
    }
    return
  }

  while (step(board, direction)) { // Continue while at least one assembly gets farther.
    // keep stepping until every polyomino is blocked
  }
  // Normal full tilts bond only on the settled board. step.test.ts covers obstacle chains, rigid
  // motion, and end-of-tilt bonding.
  activateGlues(board, glueFunction, temperature) // Merge compatible contacts at this point in the command.
}
