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
  const tiles = occupancy(board) // what is on every square right now, robots and walls
  const blocked = new Set<number>() // ids of the groups that can't move this step

  // Find every blocked group before moving anything. Example: three touching robots heading east,
  // the right one against the edge. Pass 1 blocks the right one, pass 2 the middle one, pass 3 the
  // left one, and pass 4 finds nothing new, so none of them move.
  let marked = true // did the last pass find a newly blocked group?
  while (marked) { // keep passing until a pass blocks nothing new
    marked = false // assume this pass is the last one

    for (const poly of board.polyominoes) { // each group: one robot, or several stuck together
      if (blocked.has(poly.id)) continue // already known to be blocked, so skip it

      for (const tile of poly.tiles) { // check each robot in the group
        const nx = tile.x + dx // the column this robot wants to move to
        const ny = tile.y + dy // the row this robot wants to move to

        if (!inBounds(board, nx, ny)) { // would this robot leave the board?
          blocked.add(poly.id) // then its whole group is blocked
          marked = true // check again: a group behind it may be blocked now
          break // no need to check the rest of this group
        } // end of the edge check

        const neighbor = tiles.get(nx + ',' + ny) // whatever is on the target square
        if ( // the group is blocked if that square holds:
          neighbor !== undefined && // something,
          neighbor.polyId !== poly.id && // from a different group,
          (neighbor.isConcrete || blocked.has(neighbor.polyId)) // that is a wall or a blocked group
        ) { // if all of that is true:
          blocked.add(poly.id) // this group is blocked too
          marked = true // check again for groups behind it
          break // no need to check the rest of this group
        } // end of the neighbour check
      } // end of the robots in this group
    } // end of the groups
  } // every blocked group is now known

  let moved = false // tracks whether anything moved
  // Blocking is settled, so every free group moves at the same time; the order can't change the result.
  for (const poly of board.polyominoes) { // move every free group
    if (blocked.has(poly.id)) continue // blocked groups stay where they are
    for (const tile of poly.tiles) { // move each robot in the group
      tile.x += dx // shift it one column
      tile.y += dy // shift it one row
    } // end of this group's robots
    moved = true // something moved this step
  } // end of the move

  return moved // false means the board is at rest, so a tilt can stop
}

/** Settings for a command. The defaults match tumbletiles.py. */
export interface TumbleOptions {
  glueFunction?: GlueFunction // strength of each glue label
  temperature?: number // total strength needed to stick
  /**
   * Activate glues after every step instead of once at the end. This is the
   * TumbleGlue variant in the reference, and it can bond tiles that only touch
   * while passing each other.
   */
  glueEachStep?: boolean // stick after every step; the app does not use this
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

  if (options.glueEachStep === true) { // the variant that sticks after every step (not used by the app)
    activateGlues(board, glueFunction, temperature) // stick anything already touching
    while (step(board, direction)) { // move one step while anything can move
      activateGlues(board, glueFunction, temperature) // stick after that step
    } // end of the step loop
    return // finished, so skip the normal path below
  } // end of the variant

  while (step(board, direction)) { // full tilt: step until nothing can move
    // keep stepping until every polyomino is blocked
  } // end of the loop; step() does the work in its condition
  activateGlues(board, glueFunction, temperature) // only now do touching robots of the same type stick
}
