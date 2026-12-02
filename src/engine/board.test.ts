// Engine board unit tests for initialization, wall and robot placement, occupancy, boundary checks,
// flat indices and batch placement.

import { describe, it, expect } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import {
  addConcrete,
  addConcretes,
  addTile,
  addTiles,
  createBoard,
  fromIndex,
  inBounds,
  tileAt,
  toIndex,
} from './board' // Expose creation, placement, occupancy, and coordinate helpers.


// ============================================================
// SECTION: BOARD SETUP
// ============================================================

describe('board setup', () => {

  // Create a board and verify its initial dimensions and empty wall and assembly lists.
  it('starts empty', () => {
    const board = createBoard(5, 4) // Allocate an empty fixture of the requested size.
    expect(board.cols).toBe(5)
    expect(board.rows).toBe(4)
    expect(board.polyominoes).toHaveLength(0) // Count rigid assemblies independently of robot count.
    expect(board.concrete).toHaveLength(0) // Count the fixed walls stored outside movable assemblies.
  })

  // Add two robots separately and check they start in independent polyominoes.
  it('puts each new tile in its own polyomino', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addTile(board, 1, 1)
    addTile(board, 3, 3)
    expect(board.polyominoes).toHaveLength(2) // Count rigid assemblies independently of robot count.
    expect(board.polyominoes[0].tiles).toHaveLength(1) // Check the result contains the expected number of entries.
  })

  // Add concrete and verify it lives in the fixed wall list outside movable groups.
  it('keeps concrete out of the polyomino list so it can never move', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    addConcrete(board, 2, 2)
    expect(board.concrete).toHaveLength(1) // Count the fixed walls stored outside movable assemblies.
    expect(board.polyominoes).toHaveLength(0) // Count rigid assemblies independently of robot count.
  })

  // Occupy a cell then attempt another robot in it. Check addTile returns undefined.
  it('refuses a position that is already taken', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    expect(addTile(board, 2, 2)).toBeDefined() // Check that valid placement returns the added tile.
    expect(addTile(board, 2, 2)).toBeUndefined() // Check that invalid placement returns no tile.
    expect(addConcrete(board, 2, 2)).toBeUndefined() // Check that invalid placement returns no tile.
  })

  // Pass an out-of-bounds position to addTile and check it reports refusal.
  it('refuses a position off the board', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    expect(addTile(board, -1, 0)).toBeUndefined() // Check that invalid placement returns no tile.
    expect(addTile(board, 0, 5)).toBeUndefined() // Check that invalid placement returns no tile.
  })

  // Place a robot, then query its position and an empty cell with tileAt.
  it('finds a tile by position', () => {
    const board = createBoard(5, 5) // Allocate an empty fixture of the requested size.
    const tile = addTile(board, 4, 1)
    expect(tileAt(board, 4, 1)).toBe(tile) // Look up the expected tile at the supplied coordinate.
    expect(tileAt(board, 0, 0)).toBeUndefined() // Check that empty cells have no entry in occupancy.
  })

  // Pass inside and outside coordinates to inBounds and check the zero-based boundary convention.
  it('knows what is inside the board', () => {
    const board = createBoard(3, 2) // Allocate an empty fixture of the requested size.
    expect(inBounds(board, 2, 1)).toBe(true) // Check that a valid board coordinate is accepted.
    expect(inBounds(board, 3, 1)).toBe(false) // Check that a coordinate beyond an edge is rejected.
    expect(inBounds(board, 0, -1)).toBe(false) // Check that a coordinate beyond an edge is rejected.
  })

})


// ============================================================
// SECTION: FLAT INDEX CONVERSION USED BY THE INTERFACE
// ============================================================

describe('flat index conversion used by the interface', () => {

  // Use a small coordinate fixture to check the forward row-major formula.
  it('converts a position to an index', () => {
    expect(toIndex({ x: 0, y: 0 }, 15)).toBe(0) // Check the flat position after accounting for whole rows.
    expect(toIndex({ x: 3, y: 2 }, 15)).toBe(33) // Check the flat position after accounting for whole rows.
  })

  // Decode a flat index and check the returned column and row.
  it('converts an index back to a position', () => {
    expect(fromIndex(0, 15)).toEqual({ x: 0, y: 0 }) // Check both coordinates recovered from the flat index.
    expect(fromIndex(33, 15)).toEqual({ x: 3, y: 2 }) // Check both coordinates recovered from the flat index.
  })

  // Encode then decode every valid coordinate in a small grid. Check exact equality.
  it('round trips every cell of a board', () => {
    const cols = 7
    for (let index = 0; index < cols * 4; index++) {
      expect(toIndex(fromIndex(index, cols), cols)).toBe(index) // Check that decoding and encoding recover the same cell index.
    }
  })

})


// ============================================================
// SECTION: BATCH PLACEMENT
// ============================================================

describe('batch placement', () => {

  // Batch valid, duplicate, occupied and out-of-bounds positions. Verify only free robot positions
  // become new singletons.
  it('adds one robot per free square, each in its own polyomino', () => {
    const board = createBoard(4, 4) // Allocate an empty fixture of the requested size.
    addConcrete(board, 1, 0)
    const added = addTiles(board, [
      { x: 0, y: 0 },
      { x: 1, y: 0 }, // a wall is already here
      { x: 0, y: 0 }, // listed twice
      { x: 9, y: 9 }, // off the board
      { x: 2, y: 0 },
    ])
    expect(added.map((t) => [t.x, t.y])).toEqual([[0, 0], [2, 0]])
    expect(board.polyominoes).toHaveLength(2) // Count rigid assemblies independently of robot count.
    expect(new Set(added.map((t) => t.polyId)).size).toBe(2)
    expect(tileAt(board, 1, 0)?.isConcrete).toBe(true) // Look up the expected tile at the supplied coordinate.
  })

  // Run the equivalent wall batch, then try positions already occupied. Check added wall count and
  // the empty return.
  it('adds walls the same way and returns nothing when every square is taken', () => {
    const board = createBoard(3, 3) // Allocate an empty fixture of the requested size.
    addTile(board, 0, 0)
    expect(addConcretes(board, [{ x: 0, y: 0 }, { x: 1, y: 1 }]).map((t) => [t.x, t.y])).toEqual([[1, 1]])
    expect(addConcretes(board, [{ x: 0, y: 0 }, { x: 1, y: 1 }])).toEqual([]) // Require an empty result for this fixture.
    expect(board.concrete).toHaveLength(1) // Count the fixed walls stored outside movable assemblies.
  })

})
