// Bonding engine unit tests for matching faces, temperature, typed contacts and stable groups. These
// also exercise legacy behavior outside the editor's same-type policy.

import { describe, it, expect } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import type { Glues } from './types' // Share the engine model and compass offsets.
import { addConcrete, addPolyomino, addTile, createBoard } from './board' // Use placement, occupancy, or coordinate helpers.
import { DEFAULT_GLUE_FUNCTION, activateGlues, canJoin } from './glue' // Use the engine’s bonding rules and assembly operations.

/** Builds a glue set from the labels on each side, in N, E, S, W order. */
function glues(n = '', e = '', s = '', w = ''): Glues {
  return [n, e, s, w]
}


// ============================================================
// SECTION: GLUES DECIDE WHAT JOINS
// ============================================================

describe('glues decide what joins', () => {

  // Place adjacent robots with equal facing labels and activate glues. Expect a single group.
  it('joins two tiles whose facing labels match', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, glues('', 'A', '', ''))
    addTile(board, 2, 1, glues('', '', '', 'A'))

    activateGlues(board) // Run the engine’s bonding pass on this fixture.

    expect(board.polyominoes).toHaveLength(1) // Count rigid assemblies independently of robot count.
    expect(board.polyominoes[0].tiles).toHaveLength(2) // Check the result contains the expected number of entries.
  })

  // Place unequal labels face-to-face, then check activation keeps the groups separate.
  it('leaves tiles apart when the labels differ', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, glues('', 'A', '', ''))
    addTile(board, 2, 1, glues('', '', '', 'B'))

    activateGlues(board) // Run the engine’s bonding pass on this fixture.

    expect(board.polyominoes).toHaveLength(2) // Count rigid assemblies independently of robot count.
  })

  // Give at least one facing side an empty label and expect no bond.
  it('leaves tiles apart when a side has no glue', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, glues('', 'A', '', ''))
    addTile(board, 2, 1)

    activateGlues(board) // Run the engine’s bonding pass on this fixture.

    expect(board.polyominoes).toHaveLength(2) // Count rigid assemblies independently of robot count.
  })

  // Separate matching glues by an empty square. Check there is no contact and no merge.
  it('ignores tiles that are not touching', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, glues('', 'A', '', ''))
    addTile(board, 3, 1, glues('', '', '', 'A'))

    activateGlues(board) // Run the engine’s bonding pass on this fixture.

    expect(board.polyominoes).toHaveLength(2) // Count rigid assemblies independently of robot count.
  })

  // Place a vertical pair with matching north and south faces and check the merge.
  it('joins vertically when north meets south', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, glues('', '', 'A', ''))
    addTile(board, 1, 2, glues('A', '', '', ''))

    activateGlues(board) // Run the engine’s bonding pass on this fixture.

    expect(board.polyominoes).toHaveLength(1) // Count rigid assemblies independently of robot count.
  })

  // Put a robot against concrete and assert concrete stays outside the polyomino.
  it('never joins to concrete', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, glues('', 'A', '', ''))
    addConcrete(board, 2, 1)

    activateGlues(board) // Run the engine’s bonding pass on this fixture.

    expect(board.polyominoes).toHaveLength(1) // Count rigid assemblies independently of robot count.
    expect(board.polyominoes[0].tiles).toHaveLength(1) // Check the result contains the expected number of entries.
    expect(board.concrete).toHaveLength(1) // Count the fixed walls stored outside movable assemblies.
  })

})


// ============================================================
// SECTION: BOND STRENGTH AND TEMPERATURE
// ============================================================

describe('temperature sets how much glue is needed', () => {

  // Raise temperature to 2 for one unit-strength contact and verify the join is refused.
  it('does not join on a single bond when the temperature is 2', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    const a = addPolyomino(board, [{ x: 1, y: 1, glues: glues('', 'A', '', '') }])
    const b = addPolyomino(board, [{ x: 2, y: 1, glues: glues('', '', '', 'A') }])

    expect(canJoin(a!, b!, DEFAULT_GLUE_FUNCTION, 2)).toBe(false)
    expect(canJoin(a!, b!, DEFAULT_GLUE_FUNCTION, 1)).toBe(true)
  })

  // Set up two shared unit-strength faces and verify the sum reaches temperature 2.
  it('adds up every touching pair, so two bonds reach temperature 2', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    const a = addPolyomino(board, [
      { x: 1, y: 1, glues: glues('', 'A', '', '') },
      { x: 1, y: 2, glues: glues('', 'A', '', '') },
    ])
    const b = addPolyomino(board, [
      { x: 2, y: 1, glues: glues('', '', '', 'A') },
      { x: 2, y: 2, glues: glues('', '', '', 'A') },
    ])

    expect(canJoin(a!, b!, DEFAULT_GLUE_FUNCTION, 2)).toBe(true)
  })

})


// ============================================================
// SECTION: ASSEMBLY FORMATION AND TERMINATION
// ============================================================

describe('joining keeps going until nothing else joins', () => {

  // Activate compatible contacts in a three-tile row and check the repeated passes merge all three.
  it('fuses a row of three into one polyomino', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, glues('', 'A', '', ''))
    addTile(board, 2, 1, glues('', 'A', '', 'A'))
    addTile(board, 3, 1, glues('', '', '', 'A'))

    activateGlues(board) // Run the engine’s bonding pass on this fixture.

    expect(board.polyominoes).toHaveLength(1) // Count rigid assemblies independently of robot count.
    expect(board.polyominoes[0].tiles).toHaveLength(3) // Check the result contains the expected number of entries.
  })

  // After a merge, verify each tile's polyId equals the surviving assembly ID.
  it('gives every tile in the merged polyomino the same id', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, glues('', 'A', '', ''))
    addTile(board, 2, 1, glues('', '', '', 'A'))

    activateGlues(board) // Run the engine’s bonding pass on this fixture.

    const poly = board.polyominoes[0]
    for (const tile of poly.tiles) {
      expect(tile.polyId).toBe(poly.id)
    }
  })

})


// ============================================================
// SECTION: MIXED LEGACY AND TYPED CONTACTS
// ============================================================

describe('mixed legacy and typed contacts', () => {

  // Evaluate mixed legacy and typed contacts in both orderings, then two typed contacts. Check when
  // directional labels and type rules apply.
  it('uses matching glues for mixed pairs in either order, but rules replace glues for two typed tiles', () => {
    for (const typedSide of ['left', 'right', 'both', 'neither']) {
      const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
      const left = addTile(board, 1, 1, ['', 'A', '', ''])!
      const right = addTile(board, 2, 1, ['', '', '', 'A'])!
      if (typedSide === 'left' || typedSide === 'both') left.typeId = 'blue'
      if (typedSide === 'right' || typedSide === 'both') right.typeId = 'red'
      board.stickingRules = []
      activateGlues(board) // Run the engine’s bonding pass on this fixture.
      expect(board.polyominoes).toHaveLength(typedSide === 'both' ? 2 : 1) // Count rigid assemblies independently of robot count.
    }
  })

  // Set a temperature above the type-rule contribution and check retained glue strength is not added
  // for fully typed contacts.
  it('does not sum type strength with retained glues', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1, ['', 'strong', '', ''])!.typeId = 'blue'
    addTile(board, 2, 1, ['', '', '', 'strong'])!.typeId = 'red'
    board.stickingRules = [['blue', 'red']]
    activateGlues(board, { strong: 5 }, 2) // Run the engine’s bonding pass on this fixture.
    expect(board.polyominoes).toHaveLength(2) // Count rigid assemblies independently of robot count.
    activateGlues(board, { strong: 5 }, 1) // Run the engine’s bonding pass on this fixture.
    expect(board.polyominoes).toHaveLength(1) // Count rigid assemblies independently of robot count.
  })

})
