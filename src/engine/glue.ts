import type { Board, GlueFunction, Polyomino, Tile, StickingRule } from './types'
import { occupancy } from './board'

/** Index of each side within a tile's glue labels. */
const N = 0 // north side
const E = 1 // east side
const S = 2 // south side
const W = 3 // west side

/** Strengths used by tumbletiles.py, where every known label is worth 1. */
export const DEFAULT_GLUE_FUNCTION: GlueFunction = { // the desktop app's default strengths
  N: 1, E: 1, S: 1, W: 1, // each of these labels has strength 1
  A: 1, B: 1, C: 1, D: 1, // more labels, also strength 1
  X: 1, Y: 1, Z: 1, // and the last few
} // end of the defaults

/** Temperature used by tumbletiles.py: tiles join once strength reaches 1. */
export const DEFAULT_TEMPERATURE = 1 // a total strength of 1 is enough to stick

/**
 * When both tiles have types, their type rule replaces directional glue.
 * Mixed and untyped pairs use matching facing glue labels, retaining legacy
 * behavior on imported constructions. Type rules and glue strengths are not summed.
 * Non-touching tiles and walls never bond. A label the glue function does not list is
 * worth 1; the reference throws on an unknown label and swallows the error,
 * which silently drops the bond.
 */
function bondStrength(a: Tile, b: Tile, glueFunction: GlueFunction, rules: StickingRule[], sameTypeOnly: boolean): number {
  // only side-by-side squares can stick, not diagonal or distant ones
  if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) return 0
  // Same-type rule, which the app always uses: two robots stick (strength 1) only if neither is a
  // wall and both have the same type. A robot with no type never sticks.
  if (sameTypeOnly) return !a.isConcrete && !b.isConcrete && a.typeId !== undefined && a.typeId === b.typeId ? 1 : 0
  // Older rule, used while a desktop file is read: both are robots and both have a type.
  if (!a.isConcrete && !b.isConcrete && (a.typeId !== undefined && b.typeId !== undefined)) {
    return rules.some(([left, right]) => // look for a rule that names this pair
      // in either order
      (left === a.typeId && right === b.typeId) || (right === a.typeId && left === b.typeId),
    ) ? 1 : 0 // found: strength 1, otherwise 0
  } // end of the older type rule
  if (a.isConcrete || b.isConcrete) return 0 // walls never stick

  let mine = '' // glue label on a's side that faces b
  let theirs = '' // glue label on b's side that faces a

  if (b.x - a.x === 1 && a.y === b.y) { // b is directly to the right of a
    mine = a.glues[E] // a's east side
    theirs = b.glues[W] // b's west side
  } else if (a.x - b.x === 1 && a.y === b.y) { // b is directly to the left
    mine = a.glues[W] // a's west side
    theirs = b.glues[E] // b's east side
  } else if (b.y - a.y === 1 && a.x === b.x) { // b is directly below
    mine = a.glues[S] // a's south side
    theirs = b.glues[N] // b's north side
  } else if (a.y - b.y === 1 && a.x === b.x) { // b is directly above
    mine = a.glues[N] // a's north side
    theirs = b.glues[S] // b's south side
  } else { // not side by side
    return 0 // so no bond
  } // end of the side check

  if (mine === '' || mine !== theirs) return 0 // no glue, or the two labels differ
  // the label's strength, or 1 if it isn't listed
  return Object.hasOwn(glueFunction, mine) ? glueFunction[mine] : 1
}

/**
 * Whether two polyominoes bond strongly enough to become one. Every touching
 * pair of tiles contributes, and the total is compared against the temperature,
 * as in Polyomino.CanJoin.
 */
export function canJoin(
  a: Polyomino,
  b: Polyomino,
  glueFunction: GlueFunction = DEFAULT_GLUE_FUNCTION,
  temperature: number = DEFAULT_TEMPERATURE,
  rules: StickingRule[] = [],
  sameTypeOnly = false,
): boolean {
  if (a.id === b.id) return false // a group can't join itself

  let strength = 0 // total bond strength between the two groups
  for (const tile of a.tiles) { // every robot in the first group
    for (const other of b.tiles) { // against every robot in the second
      // add this pair's strength (0 unless they touch and may stick)
      strength += bondStrength(tile, other, glueFunction, rules, sameTypeOnly)
    } // end of the second group
  } // end of the first group

  return strength >= temperature // join if the total reaches the temperature
}

/** Merges b into a and removes b from the board. */
export function join(board: Board, a: Polyomino, b: Polyomino): void {
  if (a.id === b.id) return // nothing to do for the same group

  for (const tile of b.tiles) { // take every robot of the second group
    tile.polyId = a.id // move it into the first group
    a.tiles.push(tile) // add it to the first group's list
  } // end of the robots
  // delete the now empty second group
  board.polyominoes = board.polyominoes.filter((poly) => poly.id !== b.id)
}

/**
 * Joins every pair of touching polyominoes whose glues are strong enough, and
 * keeps going until nothing else joins, since a merge can create new contacts.
 * Mirrors Board.ActivateGlues.
 */
export function activateGlues(
  board: Board,
  glueFunction: GlueFunction = DEFAULT_GLUE_FUNCTION,
  temperature: number = DEFAULT_TEMPERATURE,
): void {
  let changed = true // did the last pass join anything?

  while (changed) { // repeat until a pass joins nothing
    changed = false // assume this pass is the last one
    const tiles = occupancy(board) // what is on each square now

    for (const poly of board.polyominoes) { // every group
      for (const tile of poly.tiles) { // every robot in it
        const neighbors = [ // the four squares that share a side; diagonals never stick
          tiles.get(tile.x + 1 + ',' + tile.y), // right
          tiles.get(tile.x - 1 + ',' + tile.y), // left
          tiles.get(tile.x + ',' + (tile.y + 1)), // below
          tiles.get(tile.x + ',' + (tile.y - 1)), // above
        ] // end of the neighbours

        for (const neighbor of neighbors) { // check each neighbour
          // skip empty squares and the robot's own group
          if (neighbor === undefined || neighbor.polyId === poly.id) continue

          const other = board.polyominoes.find((p) => p.id === neighbor.polyId) // find the neighbour's group
          if (other === undefined) continue // walls have no group, so they are skipped here

          // are the two groups allowed to stick, and strongly enough?
          if (canJoin(poly, other, glueFunction, temperature, board.stickingRules ?? [], board.bondingMode === 'same-type')) {
            join(board, poly, other) // merge them into one group
            changed = true // something changed, so do another pass
            break // start over: the group list and the lookup are now out of date
          } // end of the merge
        } // end of the neighbours

        if (changed) break // leave the robot loop too
      } // end of the robots

      if (changed) break // leave the group loop and start the next pass
    } // end of the groups
  } // end of the passes: nothing else can stick
}
