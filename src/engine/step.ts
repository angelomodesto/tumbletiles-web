// The movement engine. `step` moves everything one square. `tumble` repeats `step` until
// nothing can move, then lets robots stick.

// The offset for each direction, the board types, two board helpers and the sticking function.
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
// Takes the board and a direction. A "group" below is one robot, or several stuck together.
export function step(board: Board, direction: Direction): boolean {
  const { dx, dy } = DELTA[direction] // the offset: east is plus one column, north is minus one row
  const tiles = occupancy(board) // lookup of what is on each square, robots and walls
  const blocked = new Set<number>() // ids of the groups that cannot move

  // Find every blocked group before moving anything. Example: three touching robots heading
  // east, the right one against the edge, checked left to right. Pass 1 blocks the right one,
  // pass 2 the middle one, pass 3 the left one, and pass 4 finds nothing new, so none move.
  // Away from the edge none are blocked and all three move together.
  let marked = true // true while the last pass found a newly blocked group
  // The loop always ends: it only repeats when a new group is blocked, and groups are limited.
  while (marked) {
    marked = false // assume this is the last pass

    for (const poly of board.polyominoes) { // check each group
      if (blocked.has(poly.id)) continue // skip those already blocked

      for (const tile of poly.tiles) { // each robot in the group
        const nx = tile.x + dx // column it wants to move to
        const ny = tile.y + dy // row it wants to move to

        if (!inBounds(board, nx, ny)) { // if that square is off the board
          blocked.add(poly.id) // the whole group is blocked
          marked = true // ask for another pass: this can block the group behind it
          break // stop checking this group's other robots
        }

        const neighbor = tiles.get(nx + ',' + ny) // otherwise, look up what is on that square
        // Walls are not in any group, so they never appear in `blocked`.
        // That is why `isConcrete` is checked separately.
        if (
          neighbor !== undefined && // the square is occupied
          neighbor.polyId !== poly.id && // by something outside this group
          (neighbor.isConcrete || blocked.has(neighbor.polyId)) // that is a wall or already blocked
        ) {
          blocked.add(poly.id) // so this group is blocked too
          marked = true // ask for another pass: this can block the group behind it
          break // stop checking this group's other robots
        }
      }
    }
  }

  let moved = false // tracks whether anything moves
  // Every group that is not blocked moves one square. Robots are not moved one at a time
  // while checking, because the result would then depend on which one moved first.
  // Nothing moves until all blocking is decided, so the order of groups changes nothing.
  for (const poly of board.polyominoes) {
    if (blocked.has(poly.id)) continue // blocked groups stay where they are
    for (const tile of poly.tiles) { // move each robot in the group
      tile.x += dx // new column
      tile.y += dy // new row
    }
    moved = true // something moved
  }

  return moved // false means the board is at rest
}

/** Settings for a command. The defaults match tumbletiles.py. */
// All optional: glue strengths, temperature, and whether to stick after every square.
export interface TumbleOptions {
  glueFunction?: GlueFunction // how strong each glue label is
  temperature?: number // total strength needed to stick
  /**
   * Activate glues after every step instead of once at the end. This is the
   * TumbleGlue variant in the reference, and it can bond tiles that only touch
   * while passing each other.
   */
  glueEachStep?: boolean // the app does not use this
}

/**
 * Applies a command: steps repeatedly until nothing can move, then activates
 * glues, which is what one key press does. Mirrors Board.Tumble.
 */
// One full tilt. The app's One square mode does not come through here: `moveState` in
// simulatorState.ts calls `step` once, then the sticking function.
export function tumble(
  board: Board, // the board to move
  direction: Direction, // which way
  options: TumbleOptions = {}, // optional settings
): void {
  // Use the given values, or the defaults.
  const glueFunction = options.glueFunction ?? DEFAULT_GLUE_FUNCTION
  const temperature = options.temperature ?? DEFAULT_TEMPERATURE

  // The variant that sticks after every square. The app does not use it.
  if (options.glueEachStep === true) {
    activateGlues(board, glueFunction, temperature) // stick anything already touching
    while (step(board, direction)) { // move one square while possible
      activateGlues(board, glueFunction, temperature) // stick after that square
    }
    return // finished, skip the normal path
  }

  // The full tilt. The loop body is empty because `step` does the work in the condition,
  // and returns false when nothing can move.
  while (step(board, direction)) {
    // keep stepping until every polyomino is blocked
  }
  // Only after everything stops do touching robots of the same type stick.
  activateGlues(board, glueFunction, temperature)
}
