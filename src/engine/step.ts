import { DELTA } from './types'
import type { Board, Direction, GlueFunction } from './types'
import { inBounds, occupancy } from './board'
import { DEFAULT_GLUE_FUNCTION, DEFAULT_TEMPERATURE, activateGlues } from './glue'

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
  const { dx, dy } = DELTA[direction] // how far one square is in this direction
  const tiles = occupancy(board) // who is on each square right now, robots and walls
  const blocked = new Set<number>() // ids of the groups that cannot move

  let marked = true // true while the last pass found a newly blocked group
  while (marked) { // repeat until a whole pass blocks nothing new
    marked = false // assume this is the last pass

    for (const poly of board.polyominoes) { // check every group of stuck robots
      if (blocked.has(poly.id)) continue // already known to be blocked

      for (const tile of poly.tiles) { // one blocked robot blocks its whole group
        const nx = tile.x + dx // column it wants to move to
        const ny = tile.y + dy // row it wants to move to

        if (!inBounds(board, nx, ny)) { // would it leave the board?
          blocked.add(poly.id) // then its group cannot move
          marked = true // check again: this may block a group behind it
          break // no need to check the group's other robots
        }

        const neighbor = tiles.get(nx + ',' + ny) // what is on the target square now, if anything
        // Blocked if that square holds something outside this group that will not move.
        // A group that can move does not block, because it leaves the square this step.
        if (
          neighbor !== undefined && // the square is occupied
          neighbor.polyId !== poly.id && // by something other than this group itself
          (neighbor.isConcrete || blocked.has(neighbor.polyId)) // and it is a wall or a blocked group
        ) {
          blocked.add(poly.id) // so this group cannot move either
          marked = true // check again for groups behind this one
          break // done with this group
        }
      }
    }
  }

  let moved = false // whether anything moved at all
  // Blocking is settled, so move every free group together; order cannot change the result.
  for (const poly of board.polyominoes) {
    if (blocked.has(poly.id)) continue // blocked groups stay where they are
    for (const tile of poly.tiles) { // move each robot in the group
      tile.x += dx // new column
      tile.y += dy // new row
    }
    moved = true // remember that something moved
  }

  return moved // false tells the caller the board is at rest
}

/** Settings for a command. The defaults match tumbletiles.py. */
export interface TumbleOptions {
  glueFunction?: GlueFunction // how strong each glue label is
  temperature?: number // total strength needed to stick
  /**
   * Activate glues after every step instead of once at the end. This is the
   * TumbleGlue variant in the reference, and it can bond tiles that only touch
   * while passing each other.
   */
  glueEachStep?: boolean
}

/**
 * Applies a command: steps repeatedly until nothing can move, then activates
 * glues, which is what one key press does. Mirrors Board.Tumble.
 */
export function tumble(
  board: Board,
  direction: Direction,
  options: TumbleOptions = {},
): void {
  // use the given glue strengths, or the defaults
  const glueFunction = options.glueFunction ?? DEFAULT_GLUE_FUNCTION
  const temperature = options.temperature ?? DEFAULT_TEMPERATURE // use the given temperature, or the default

  // Optional variant that the app does not use: stick after every square.
  if (options.glueEachStep === true) {
    activateGlues(board, glueFunction, temperature) // stick anything already touching
    while (step(board, direction)) { // move one square while possible
      activateGlues(board, glueFunction, temperature) // stick after that square
    }
    return // finished, skip the normal path
  }

  while (step(board, direction)) { // full tilt: move one square at a time until nothing can move
    // keep stepping until every polyomino is blocked
  }
  activateGlues(board, glueFunction, temperature) // only now do touching robots stick
}
