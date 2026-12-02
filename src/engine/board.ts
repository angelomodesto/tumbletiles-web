// Engine board storage and placement. Creates Board objects from types.ts and supplies occupancy,
// placement and coordinates to step.ts, glue.ts, xml.ts, simulatorState.ts, App.tsx and
// demo/frames.ts.

import type { Board, Glues, Polyomino, Position, Tile } from './types' // Share the engine model and compass offsets.


// ============================================================
// SECTION: BOARD INITIALIZATION
// Purpose: Use empty compass labels for new robots unless the caller supplies glues. Walls use a
// sentinel assembly ID.
// ============================================================

/** A tile with no glue on any side. */
export const NO_GLUES: Glues = ['', '', '', '']

/** Polyomino id used for concrete tiles, which belong to no polyomino. */
export const CONCRETE_POLY_ID = -1

/** Creates an empty board. cols is the width, rows is the height. */
export function createBoard(cols: number, rows: number): Board {
  return {
    cols,
    rows,
    polyominoes: [],
    concrete: [],
    nextTileId: 0,
    nextPolyId: 0,
  }
}


// ============================================================
// SECTION: BOUNDARY DETECTION AND OCCUPANCY MAP
// Purpose: Bounds are half-open: valid columns satisfy 0 <= x < cols, and rows satisfy the analogous
// test.
// ============================================================

/** True when the position is inside the board. */
export function inBounds(board: Board, x: number, y: number): boolean {
  return x >= 0 && x < board.cols && y >= 0 && y < board.rows // Check the half-open bounds on both axes.
}

/** Key for position lookups. */
function keyOf(x: number, y: number): string {
  return x + ',' + y // Make an unambiguous text key for the two coordinates.
}

/**
 * Builds a lookup from position to tile, covering both polyomino and concrete
 * tiles. This is the equivalent of coordToTile in tumbletiles.py.
 */
export function occupancy(board: Board): Map<string, Tile> {
  // O(T) time and space for T occupied squares; empty squares need no entries.
  const map = new Map<string, Tile>() // Use a coordinate key to look up a tile directly.
  for (const poly of board.polyominoes) { // Visit all current movable assemblies.
    for (const tile of poly.tiles) { // Index the individual robot cells in this assembly.
      map.set(keyOf(tile.x, tile.y), tile) // Index the piece at its current column and row.
    }
  }
  for (const tile of board.concrete) { // Include walls in the same occupancy lookup.
    map.set(keyOf(tile.x, tile.y), tile) // Index the piece at its current column and row.
  }
  return map // Return a fresh view of current occupancy.
}

/** The tile at a position, or undefined when the cell is empty. */
export function tileAt(board: Board, x: number, y: number): Tile | undefined {
  // This standalone lookup rebuilds the map. Batch operations reuse one map.
  return occupancy(board).get(keyOf(x, y)) // Look up the tile, yielding undefined for an empty cell.
}


// ============================================================
// SECTION: ROBOT AND WALL PLACEMENT
// Purpose: Single placement updates the supplied board and returns the tile it added. A robot starts
// in a one-tile assembly; concrete lives in its own list.
// ============================================================

/**
 * Adds a tile in a polyomino of its own. Returns undefined when the position is
 * off the board or already taken, which is how Board.Add in tumbletiles.py
 * handles a collision.
 */
export function addTile(
  board: Board, // Pass the live board or snapshot board into this operation.
  x: number, // Zero-based column measured from the left edge.
  y: number, // Zero-based row measured from the top edge.
  glues: Glues = NO_GLUES,
): Tile | undefined {
  if (!inBounds(board, x, y) || tileAt(board, x, y) !== undefined) return undefined // Reject or skip an invalid destination before placement.

  const polyId = board.nextPolyId++ // Reserve a fresh movable assembly ID.
  const tile: Tile = {
    id: board.nextTileId++, // Assign a persistent ID to the new tile.
    x,
    y,
    polyId,
    glues: [...glues] as Glues, // Copy the glue tuple so tiles can own their metadata.
    isConcrete: false, // A robot belongs to a movable group.
  }
  board.polyominoes.push({ id: polyId, tiles: [tile] }) // Register the new assembly on the mutable board.
  return tile
}

/**
 * Adds several tiles as one polyomino that moves as a unit. Returns undefined,
 * and adds nothing, when any cell is off the board or already taken.
 */
export function addPolyomino(
  board: Board, // Pass the live board or snapshot board into this operation.
  cells: { x: number; y: number; glues?: Glues }[], // Zero-based row measured from the top edge.
): Polyomino | undefined {
  if (cells.length === 0) return undefined // Avoid creating an empty assembly.

  const taken = occupancy(board) // Reuse existing occupancy while checking requested positions.
  for (const cell of cells) { // Validate all proposed positions before committing the assembly.
    if (!inBounds(board, cell.x, cell.y)) return undefined
    if (taken.has(cell.x + ',' + cell.y)) return undefined // Reject a position already held by a robot or wall.
  }

  const polyId = board.nextPolyId++ // Reserve a fresh movable assembly ID.
  const tiles: Tile[] = cells.map((cell) => ({ // Give every requested tile the same assembly ID.
    id: board.nextTileId++, // Assign a persistent ID to the new tile.
    x: cell.x,
    y: cell.y,
    polyId,
    glues: [...(cell.glues ?? NO_GLUES)] as Glues,
    isConcrete: false, // A robot belongs to a movable group.
  }))

  const poly: Polyomino = { id: polyId, tiles } // Group the newly created tiles into one movable object.
  board.polyominoes.push(poly) // Register the new assembly on the mutable board.
  return poly
}

/** Adds a fixed wall. Returns undefined when the position is off the board or taken. */
export function addConcrete(board: Board, x: number, y: number): Tile | undefined {
  if (!inBounds(board, x, y) || tileAt(board, x, y) !== undefined) return undefined // Reject or skip an invalid destination before placement.

  const tile: Tile = {
    id: board.nextTileId++, // Assign a persistent ID to the new tile.
    x,
    y,
    polyId: CONCRETE_POLY_ID, // Walls use the reserved ID outside the movable assemblies.
    glues: [...NO_GLUES] as Glues,
    isConcrete: true, // Mark the piece as a permanent movement obstacle.
  }
  board.concrete.push(tile) // Keep the wall separate from the movable groups.
  return tile
}


// ============================================================
// SECTION: BATCH PLACEMENT
// Purpose: Plan one occupancy map for the board and update it as each placement is accepted. With T
// existing tiles and P requested positions, expected time is O(T + P).
// ============================================================

/**
 * Adds a tile in a polyomino of its own at each free position, as repeated
 * addTile calls would, but builds the occupancy map once instead of once per
 * tile. Positions off the board, already taken, or repeated in the list are
 * skipped. Returns the tiles added, in order.
 */
export function addTiles(board: Board, positions: Position[], glues: Glues = NO_GLUES): Tile[] {
  const taken = occupancy(board) // Reuse existing occupancy while checking requested positions.
  const added: Tile[] = [] // Collect accepted pieces for the caller.

  for (const { x, y } of positions) {
    if (!inBounds(board, x, y) || taken.has(keyOf(x, y))) continue // Reject or skip an invalid destination before placement.

    const polyId = board.nextPolyId++ // Reserve a fresh movable assembly ID.
    const tile: Tile = {
      id: board.nextTileId++, // Assign a persistent ID to the new tile.
      x,
      y,
      polyId,
      glues: [...glues] as Glues, // Copy the glue tuple so tiles can own their metadata.
      isConcrete: false, // A robot belongs to a movable group.
    }
    board.polyominoes.push({ id: polyId, tiles: [tile] }) // Register the new assembly on the mutable board.
    taken.set(keyOf(x, y), tile) // Make this placement visible to later positions in the batch.
    added.push(tile)
  }

  return added // Return accepted pieces in placement order.
}

/** Adds a wall at each free position; the batch form of addConcrete. */
export function addConcretes(board: Board, positions: Position[]): Tile[] {
  const taken = occupancy(board) // Reuse existing occupancy while checking requested positions.
  const added: Tile[] = [] // Collect accepted pieces for the caller.

  for (const { x, y } of positions) {
    if (!inBounds(board, x, y) || taken.has(keyOf(x, y))) continue // Reject or skip an invalid destination before placement.

    const tile: Tile = {
      id: board.nextTileId++, // Assign a persistent ID to the new tile.
      x,
      y,
      polyId: CONCRETE_POLY_ID, // Walls use the reserved ID outside the movable assemblies.
      glues: [...NO_GLUES] as Glues,
      isConcrete: true, // Mark the piece as a permanent movement obstacle.
    }
    board.concrete.push(tile) // Keep the wall separate from the movable groups.
    taken.set(keyOf(x, y), tile) // Make this placement visible to later positions in the batch.
    added.push(tile)
  }

  return added // Return accepted pieces in placement order.
}


// ============================================================
// SECTION: COORDINATE CONVERSION
// Purpose: Row-major indexing counts y complete rows of cols cells, then advances x cells.
// board.test.ts checks the inverse for each cell.
// ============================================================

/** Converts a position to the flat cell index the interface uses. */
export function toIndex(position: Position, cols: number): number {
  // Example: (3, 2) on a five-column board maps to 2 * 5 + 3 = 13.
  return position.y * cols + position.x // Count complete rows, then add the column offset.
}

/** Converts a flat cell index from the interface back to a position. */
export function fromIndex(index: number, cols: number): Position {
  // For positive cols and valid indices, remainder recovers the column and floor division counts
  // complete rows. 13 gives (3, 2).
  return { x: index % cols, y: Math.floor(index / cols) } // Use remainder for the column and floor division for the row.
}
