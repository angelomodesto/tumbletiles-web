import type { Board, Glues, Polyomino, Position, Tile } from './types'

/** A tile with no glue on any side. */
export const NO_GLUES: Glues = ['', '', '', ''] // a tile with no glue on any side

/** Polyomino id used for concrete tiles, which belong to no polyomino. */
export const CONCRETE_POLY_ID = -1 // the group id given to walls, which belong to no group

/** Creates an empty board. cols is the width, rows is the height. */
export function createBoard(cols: number, rows: number): Board {
  return { // hand back a new, empty board
    cols, // width
    rows, // height
    polyominoes: [], // no robots yet
    concrete: [], // no walls yet
    nextTileId: 0, // tile ids start at 0
    nextPolyId: 0, // group ids start at 0
  } // end of the new board
}

/** True when the position is inside the board. */
export function inBounds(board: Board, x: number, y: number): boolean {
  return x >= 0 && x < board.cols && y >= 0 && y < board.rows // inside the left, right, top and bottom edges
}

/** Key for position lookups. */
function keyOf(x: number, y: number): string {
  return x + ',' + y // a square is looked up by the text "x,y"
}

/**
 * Builds a lookup from position to tile, covering both polyomino and concrete
 * tiles. This is the equivalent of coordToTile in tumbletiles.py.
 */
export function occupancy(board: Board): Map<string, Tile> {
  const map = new Map<string, Tile>() // square -> tile
  for (const poly of board.polyominoes) { // every group of robots
    for (const tile of poly.tiles) { // every robot in the group
      map.set(keyOf(tile.x, tile.y), tile) // record which robot is on this square
    } // end of the robots
  } // end of the groups
  for (const tile of board.concrete) { // every wall
    map.set(keyOf(tile.x, tile.y), tile) // record the wall on its square
  } // end of the walls
  return map // the finished lookup
}

/** The tile at a position, or undefined when the cell is empty. */
export function tileAt(board: Board, x: number, y: number): Tile | undefined {
  return occupancy(board).get(keyOf(x, y)) // build the lookup and read one square
}

/**
 * Adds a tile in a polyomino of its own. Returns undefined when the position is
 * off the board or already taken, which is how Board.Add in tumbletiles.py
 * handles a collision.
 */
export function addTile(
  board: Board,
  x: number,
  y: number,
  glues: Glues = NO_GLUES,
): Tile | undefined {
  // refuse a square that is off the board or already taken
  if (!inBounds(board, x, y) || tileAt(board, x, y) !== undefined) return undefined

  const polyId = board.nextPolyId++ // a new robot gets a group of its own
  const tile: Tile = { // build the robot
    id: board.nextTileId++, // next unused tile id
    x, // column
    y, // row
    polyId, // the group it belongs to
    glues: [...glues] as Glues, // copy the glues so two tiles never share one list
    isConcrete: false, // a robot, not a wall
  } // end of the robot
  board.polyominoes.push({ id: polyId, tiles: [tile] }) // add its group to the board
  return tile // return the new robot
}

/**
 * Adds several tiles as one polyomino that moves as a unit. Returns undefined,
 * and adds nothing, when any cell is off the board or already taken.
 */
export function addPolyomino(
  board: Board,
  cells: { x: number; y: number; glues?: Glues }[],
): Polyomino | undefined {
  if (cells.length === 0) return undefined // nothing to add

  const taken = occupancy(board) // what is already on the board
  for (const cell of cells) { // check every cell before adding any
    if (!inBounds(board, cell.x, cell.y)) return undefined // one is off the board: add nothing
    if (taken.has(cell.x + ',' + cell.y)) return undefined // one is taken: add nothing
  } // end of the checks

  const polyId = board.nextPolyId++ // one group id shared by all the cells
  const tiles: Tile[] = cells.map((cell) => ({ // make one robot per cell
    id: board.nextTileId++, // its own tile id
    x: cell.x, // column
    y: cell.y, // row
    polyId, // the same group for all of them
    glues: [...(cell.glues ?? NO_GLUES)] as Glues, // its glues, or none
    isConcrete: false, // robots, not walls
  })) // end of the robots

  const poly: Polyomino = { id: polyId, tiles } // the new group
  board.polyominoes.push(poly) // add it to the board
  return poly // return it
}

/** Adds a fixed wall. Returns undefined when the position is off the board or taken. */
export function addConcrete(board: Board, x: number, y: number): Tile | undefined {
  // refuse a square that is off the board or already taken
  if (!inBounds(board, x, y) || tileAt(board, x, y) !== undefined) return undefined

  const tile: Tile = { // build the wall
    id: board.nextTileId++, // next unused tile id
    x, // column
    y, // row
    polyId: CONCRETE_POLY_ID, // walls belong to no group
    glues: [...NO_GLUES] as Glues, // walls have no glue
    isConcrete: true, // marks it as a wall
  } // end of the wall
  board.concrete.push(tile) // add it to the wall list
  return tile // return the new wall
}

/**
 * Adds a tile in a polyomino of its own at each free position, as repeated
 * addTile calls would, but builds the occupancy map once instead of once per
 * tile. Positions off the board, already taken, or repeated in the list are
 * skipped. Returns the tiles added, in order.
 */
export function addTiles(board: Board, positions: Position[], glues: Glues = NO_GLUES): Tile[] {
  const taken = occupancy(board) // what is already on the board, built once
  const added: Tile[] = [] // robots added by this call

  for (const { x, y } of positions) { // go through the requested squares
    // skip squares that are off the board or taken
    if (!inBounds(board, x, y) || taken.has(keyOf(x, y))) continue

    const polyId = board.nextPolyId++ // a new group for this robot
    const tile: Tile = { // build the robot
      id: board.nextTileId++, // next unused tile id
      x, // column
      y, // row
      polyId, // its group
      glues: [...glues] as Glues, // a copy of the glues
      isConcrete: false, // not a wall
    } // end of the robot
    board.polyominoes.push({ id: polyId, tiles: [tile] }) // add its group to the board
    taken.set(keyOf(x, y), tile) // mark the square taken, so a repeated square is skipped
    added.push(tile) // remember what was added
  } // end of the squares

  return added // the robots actually added
}

/** Adds a wall at each free position; the batch form of addConcrete. */
export function addConcretes(board: Board, positions: Position[]): Tile[] {
  const taken = occupancy(board) // what is already on the board, built once
  const added: Tile[] = [] // walls added by this call

  for (const { x, y } of positions) { // go through the requested squares
    // skip squares that are off the board or taken
    if (!inBounds(board, x, y) || taken.has(keyOf(x, y))) continue

    const tile: Tile = { // build the wall
      id: board.nextTileId++, // next unused tile id
      x, // column
      y, // row
      polyId: CONCRETE_POLY_ID, // walls belong to no group
      glues: [...NO_GLUES] as Glues, // no glue
      isConcrete: true, // marks it as a wall
    } // end of the wall
    board.concrete.push(tile) // add it to the wall list
    taken.set(keyOf(x, y), tile) // mark the square taken
    added.push(tile) // remember what was added
  } // end of the squares

  return added // the walls actually added
}

/** Converts a position to the flat cell index the interface uses. */
export function toIndex(position: Position, cols: number): number {
  return position.y * cols + position.x // rows above times the width, plus the column
}

/** Converts a flat cell index from the interface back to a position. */
export function fromIndex(index: number, cols: number): Position {
  // column is the remainder, row is the whole number of widths
  return { x: index % cols, y: Math.floor(index / cols) }
}
