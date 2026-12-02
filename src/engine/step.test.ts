// Movement engine unit tests. Fixture grids and explicit assemblies exercise step and tumble
// independently of React; end states and return flags are asserted.

import { describe, it, expect } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import type { Board } from './types' // Share the engine model and compass offsets.
import { addConcrete, addPolyomino, addTile, createBoard } from './board' // Use placement, occupancy, or coordinate helpers.
import { step, tumble } from './step' // Use the engine’s discrete step or full tilt.

/**
 * Builds a board from a picture, so the tests read like the boards they check.
 * '.' is empty, '#' is a concrete wall, and 't' is a tile.
 */
function parse(picture: string): Board {
  const rows = picture.trim().split('\n').map((row) => row.trim())
  const board = createBoard(rows[0].length, rows.length) // Allocate an empty fixture of the requested size.

  rows.forEach((row, y) => {
    ;[...row].forEach((cell, x) => {
      if (cell === 't') addTile(board, x, y)
      if (cell === '#') addConcrete(board, x, y)
    })
  })

  return board
}

/** Draws the board back out in the same format, for comparison. */
function render(board: Board): string {
  const grid = Array.from({ length: board.rows }, () => new Array<string>(board.cols).fill('.'))
  for (const poly of board.polyominoes) {
    for (const tile of poly.tiles) grid[tile.y][tile.x] = 't'
  }
  for (const tile of board.concrete) grid[tile.y][tile.x] = '#'
  return grid.map((row) => row.join('')).join('\n')
}


// ============================================================
// SECTION: GLOBAL MOVEMENT AND BOUNDARIES
// ============================================================

describe('tumble moves tiles to the far wall', () => {

  // Tilt a small fixture north and compare the robot grid at the top edge.
  it('moves north', () => {
    const board = parse(`
      .....
      ..t..
      .....
    `)
    tumble(board, 'N') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe(['..t..', '.....', '.....'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

  // Tilt south and check the end positions at the bottom edge.
  it('moves south', () => {
    const board = parse(`
      ..t..
      .....
      .....
    `)
    tumble(board, 'S') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe(['.....', '.....', '..t..'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

  // Tilt west and check the robot stops at the left edge.
  it('moves west', () => {
    const board = parse(`
      ..t..
    `)
    tumble(board, 'W') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe('t....') // Compare the full board picture, including the final occupied cells.
  })

  // Tilt east and check the robot stops at the right edge.
  it('moves east', () => {
    const board = parse(`
      ..t..
    `)
    tumble(board, 'E') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe('....t') // Compare the full board picture, including the final occupied cells.
  })

})


// ============================================================
// SECTION: COLLISION AND BLOCKING CHAINS
// ============================================================

describe('tiles are stopped by things in the way', () => {

  // Tilt into concrete and check the robot stops one square before the fixed wall.
  it('stops against a concrete wall', () => {
    const board = parse(`
      .....
      .#...
      .....
      .t...
    `)
    tumble(board, 'N') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe(['.....', '.#...', '.t...', '.....'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

  // Tilt separate robots toward a common stopping line and verify they stack behind the first.
  it('stacks tiles up behind the one in front', () => {
    const board = parse(`
      .....
      ..t..
      .....
      ..t..
    `)
    tumble(board, 'N') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe(['..t..', '..t..', '.....', '.....'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

  // Run a tilt with three robots in a line and compare the entire settled chain.
  it('resolves a chain of three in a single command', () => {
    const board = parse(`
      t.t.t
    `)
    tumble(board, 'W') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe('ttt..') // Compare the full board picture, including the final occupied cells.
  })

  // Start with two robots packed at the left edge and a third farther right. Tilt left and assert
  // the separated robot joins the stationary queue.
  it('holds a chain in place when the front tile is already against the wall', () => {
    const board = parse(`
      tt..t
    `)
    tumble(board, 'W') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe('ttt..') // Compare the full board picture, including the final occupied cells.
  })

})


// ============================================================
// SECTION: ONE SQUARE MOVEMENT AND TERMINATION
// ============================================================

describe('step reports whether anything moved', () => {

  // Take one step with free space and verify the true flag and new position.
  it('returns true while a tile still has room', () => {
    const board = parse(`
      .t...
    `)
    expect(step(board, 'W')).toBe(true) // Verify a legal step reports movement.
  })

  // Step an edge-blocked board and verify false is the termination signal.
  it('returns false once every tile is blocked', () => {
    const board = parse(`
      t....
    `)
    expect(step(board, 'W')).toBe(false) // Verify no assembly could advance this step.
  })

  // Step a robot pinned by concrete and expect false.
  it('returns false when a tile is pinned against concrete', () => {
    const board = parse(`
      #t...
    `)
    expect(step(board, 'W')).toBe(false) // Verify no assembly could advance this step.
  })

  // Step an empty board and check there is no movement.
  it('leaves an empty board alone', () => {
    const board = parse(`
      .....
    `)
    expect(step(board, 'E')).toBe(false) // Verify no assembly could advance this step.
  })

})


// ============================================================
// SECTION: GLOBAL MOVEMENT BOARD FIXTURES
// ============================================================

describe('matches the behavior the interface has today', () => {

  // Tilt multiple rows with pieces sharing paths and compare the settled arrangement.
  it('sends every tile to the same wall at once, stacking where columns share tiles', () => {
    const board = parse(`
      t...t
      ..t..
      t...t
    `)
    tumble(board, 'S') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe(['.....', 't...t', 't.t.t'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

  // Tilt a column into a fixed obstacle and verify the vertical packed pattern.
  it('packs a column against a wall in order', () => {
    const board = parse(`
      ..t..
      .....
      ..t..
      .....
      ..t..
    `)
    tumble(board, 'S') // Run a full tilt on the fixture before checking its settled arrangement.
    expect(render(board)).toBe(['.....', '.....', '..t..', '..t..', '..t..'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

})


// ============================================================
// SECTION: RIGID ASSEMBLY MOVEMENT
// ============================================================

describe('a polyomino moves as one unit', () => {

  // Give addPolyomino a multi-tile fixture, tilt, and compare its shape after translation.
  it('keeps its shape while sliding', () => {
    const board = createBoard(4, 4) // Allocate an empty fixture of the requested size.
    addPolyomino(board, [
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ])

    tumble(board, 'S') // Run a full tilt on the fixture before checking its settled arrangement.

    expect(render(board)).toBe(['....', '....', '.t..', '.tt.'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

  // Block only one edge of a rigid assembly. Verify all its tiles are held back.
  it('is held in place when any one of its tiles is blocked', () => {
    const board = createBoard(4, 4) // Allocate an empty fixture of the requested size.
    addPolyomino(board, [
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ])
    addConcrete(board, 2, 2)

    tumble(board, 'S') // Run a full tilt on the fixture before checking its settled arrangement.

    expect(render(board)).toBe(['....', '.tt.', '..#.', '....'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

  // Tilt a wide group toward a narrower opening and check it cannot pass as a unit.
  it('does not fit through a gap narrower than itself', () => {
    const board = createBoard(4, 3) // Allocate an empty fixture of the requested size.
    addPolyomino(board, [
      { x: 0, y: 0 },
      { x: 0, y: 1 },
    ])
    addConcrete(board, 1, 1)

    tumble(board, 'E') // Run a full tilt on the fixture before checking its settled arrangement.

    expect(render(board)).toBe(['t...', 't#..', '....'].join('\n')) // Compare the full board picture, including the final occupied cells.
  })

})


// ============================================================
// SECTION: END OF TILT BONDING
// ============================================================

describe('tumble activates glues when it finishes', () => {

  // Tilt until matching glue faces meet. Check the two groups merge on settlement.
  it('fuses tiles that end up touching with matching glues', () => {
    const board = createBoard(5, 1) // Allocate an empty fixture of the requested size.
    addTile(board, 0, 0, ['', 'A', '', ''])
    addTile(board, 4, 0, ['', '', '', 'A'])

    expect(board.polyominoes).toHaveLength(2) // Count rigid assemblies independently of robot count.
    tumble(board, 'W') // Run a full tilt on the fixture before checking its settled arrangement.

    expect(render(board)).toBe('tt...') // Compare the full board picture, including the final occupied cells.
    expect(board.polyominoes).toHaveLength(1) // Count rigid assemblies independently of robot count.
    expect(board.polyominoes[0].tiles).toHaveLength(2) // Check the result contains the expected number of entries.
  })

  // Repeat with differing labels. Check the touching tiles remain in separate groups.
  it('leaves them separate when the glues do not match', () => {
    const board = createBoard(5, 1) // Allocate an empty fixture of the requested size.
    addTile(board, 0, 0, ['', 'A', '', ''])
    addTile(board, 4, 0, ['', '', '', 'B'])

    tumble(board, 'W') // Run a full tilt on the fixture before checking its settled arrangement.

    expect(render(board)).toBe('tt...') // Compare the full board picture, including the final occupied cells.
    expect(board.polyominoes).toHaveLength(2) // Count rigid assemblies independently of robot count.
  })

})
