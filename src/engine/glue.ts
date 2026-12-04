// The sticking engine. `activateGlues` looks for groups that touch, `canJoin` decides whether
// two of them stick, and `join` merges them. Nothing here moves a robot.

// The board types, and the lookup of what is on each square.
import type { Board, GlueFunction, Polyomino, Tile, StickingRule } from './types'
import { occupancy } from './board'

/** Index of each side within a tile's glue labels. */
const N = 0 // north
const E = 1 // east
const S = 2 // south
const W = 3 // west

/** Strengths used by tumbletiles.py, where every known label is worth 1. */
export const DEFAULT_GLUE_FUNCTION: GlueFunction = {
  N: 1, E: 1, S: 1, W: 1, // each of these labels has strength 1
  A: 1, B: 1, C: 1, D: 1,
  X: 1, Y: 1, Z: 1,
}

/** Temperature used by tumbletiles.py: tiles join once strength reaches 1. */
export const DEFAULT_TEMPERATURE = 1

/**
 * When both tiles have types, their type rule replaces directional glue.
 * Mixed and untyped pairs use matching facing glue labels, retaining legacy
 * behavior on imported constructions. Type rules and glue strengths are not summed.
 * Non-touching tiles and walls never bond. A label the glue function does not list is
 * worth 1; the reference throws on an unknown label and swallows the error,
 * which silently drops the bond.
 */
// How strongly two single robots stick. 0 means they do not stick.
function bondStrength(a: Tile, b: Tile, glueFunction: GlueFunction, rules: StickingRule[], sameTypeOnly: boolean): number {
  // Only side-by-side squares can stick: one step apart, so not diagonal and not distant.
  if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) return 0
  // The same-type rule, which decides what is stuck together in the app: neither is a wall,
  // both have a type, and it is the same type. A robot with no type (black) never sticks.
  // The rest of this function is the older type-rule and glue-label behaviour. It still runs
  // while a file is being read (configurationToBoard), but loadState then splits those groups
  // and sticks the robots again by type.
  if (sameTypeOnly) return !a.isConcrete && !b.isConcrete && a.typeId !== undefined && a.typeId === b.typeId ? 1 : 0
  // Older rule: both are robots and both have a type.
  if (!a.isConcrete && !b.isConcrete && (a.typeId !== undefined && b.typeId !== undefined)) {
    return rules.some(([left, right]) => // look for a rule naming this pair
      // in either order
      (left === a.typeId && right === b.typeId) || (right === a.typeId && left === b.typeId),
    ) ? 1 : 0 // found: strength 1, otherwise 0
  }
  if (a.isConcrete || b.isConcrete) return 0 // walls never stick

  // Glue labels: compare the two sides that face each other.
  let mine = '' // glue label on a's side that faces b
  let theirs = '' // glue label on b's side that faces a

  if (b.x - a.x === 1 && a.y === b.y) { // b is directly to the right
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
    return 0 // no bond
  }

  if (mine === '' || mine !== theirs) return 0 // no glue, or the two labels differ
  // the label's strength, or 1 if it is not listed
  return Object.hasOwn(glueFunction, mine) ? glueFunction[mine] : 1
}

/**
 * Whether two polyominoes bond strongly enough to become one. Every touching
 * pair of tiles contributes, and the total is compared against the temperature,
 * as in Polyomino.CanJoin.
 */
// Whether two groups stick. In the app the temperature is 1, so one touching pair of the
// same type is enough to join the whole of both groups.
export function canJoin(
  a: Polyomino, // first group
  b: Polyomino, // second group
  glueFunction: GlueFunction = DEFAULT_GLUE_FUNCTION, // strength of each glue label
  temperature: number = DEFAULT_TEMPERATURE, // total strength needed to stick
  rules: StickingRule[] = [], // type pairs, for the older rule
  sameTypeOnly = false, // the app turns this on through the board's bondingMode
): boolean {
  if (a.id === b.id) return false // a group cannot join itself

  let strength = 0 // total bond strength between the two groups
  for (const tile of a.tiles) { // every robot in the first group
    for (const other of b.tiles) { // against every robot in the second
      // add this pair's strength (0 unless they touch and may stick)
      strength += bondStrength(tile, other, glueFunction, rules, sameTypeOnly)
    }
  }

  return strength >= temperature // join if the total reaches the temperature
}

/** Merges b into a and removes b from the board. */
// After this the two move as one rigid group. Moving never splits a group.
export function join(board: Board, a: Polyomino, b: Polyomino): void {
  if (a.id === b.id) return // nothing to do for the same group

  for (const tile of b.tiles) { // take every robot of the second group
    tile.polyId = a.id // move it into the first group
    a.tiles.push(tile) // add it to the first group's list
  }
  // delete the now empty second group
  board.polyominoes = board.polyominoes.filter((poly) => poly.id !== b.id)
}

/**
 * Joins every pair of touching polyominoes whose glues are strong enough, and
 * keeps going until nothing else joins, since a merge can create new contacts.
 * Mirrors Board.ActivateGlues.
 */
// Example: three touching blue robots in a row. Pass 1 joins the first two, pass 2 joins the
// third to them, and pass 3 finds nothing new. If the third were black or another type, it
// would stay on its own.
export function activateGlues(
  board: Board,
  glueFunction: GlueFunction = DEFAULT_GLUE_FUNCTION,
  temperature: number = DEFAULT_TEMPERATURE,
): void {
  let changed = true // true while the last pass joined something

  // The loop always ends: every extra pass follows a merge, which leaves one group fewer.
  while (changed) { // repeat until a pass joins nothing
    changed = false // assume this is the last pass
    const tiles = occupancy(board) // who is on each square now

    for (const poly of board.polyominoes) { // every group
      for (const tile of poly.tiles) { // every robot in it
        const neighbors = [ // the four squares that share a side; diagonals never stick
          tiles.get(tile.x + 1 + ',' + tile.y), // right
          tiles.get(tile.x - 1 + ',' + tile.y), // left
          tiles.get(tile.x + ',' + (tile.y + 1)), // below
          tiles.get(tile.x + ',' + (tile.y - 1)), // above
        ]

        for (const neighbor of neighbors) { // check each neighbour
          // skip empty squares and the robot's own group
          if (neighbor === undefined || neighbor.polyId === poly.id) continue

          const other = board.polyominoes.find((p) => p.id === neighbor.polyId) // find the neighbour's group
          if (other === undefined) continue // walls have no group, so they are skipped here

          // are the two groups allowed to stick, strongly enough?
          if (canJoin(poly, other, glueFunction, temperature, board.stickingRules ?? [], board.bondingMode === 'same-type')) {
            join(board, poly, other) // merge them into one
            changed = true // something changed, so do another pass
            // Start again after a merge: the list of groups and the lookup are now out of date.
            break
          }
        }

        if (changed) break // leave the robot loop too
      }

      if (changed) break // leave the group loop and start the pass again
    }
  }
}
