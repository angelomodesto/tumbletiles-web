/** The four commands that can be applied to the board. */
export type Direction = 'N' | 'E' | 'S' | 'W' // the only four commands a user can give

/** Movement offsets. y increases downward, so N is -1. */
// how far one square is in each direction
export const DELTA: Record<Direction, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 }, // north: one row up, because rows count downward
  E: { dx: 1, dy: 0 }, // east: one column to the right
  S: { dx: 0, dy: 1 }, // south: one row down
  W: { dx: -1, dy: 0 }, // west: one column to the left
} // end of the offsets

/** A cell on the board. x is the column, y is the row, and y grows downward. */
export interface Position {
  x: number // column, counted from the left edge
  y: number // row, counted from the top edge
}

/**
 * Glue labels for a tile, in N, E, S, W order. An empty string means the side
 * has no glue. Two tiles bond when the labels on the sides facing each other
 * are equal and non-empty.
 */
export type Glues = [string, string, string, string] // one glue label per side, in N, E, S, W order

/** Maps a glue label to its strength. Tiles join when the total reaches the temperature. */
export type GlueFunction = Record<string, number> // how strong each glue label is

export interface RobotType {
  id: string // the internal name that robots and rules point to
  label: string // the name shown to the user, like "Blue"
  color: string // the color robots of this type are drawn in
}

/** Unordered type pairs; omitted pairs never stick. */
export type StickingRule = [string, string] // a pair of types that stick to each other

/** A single square. Concrete tiles are fixed walls and never move or bond. */
export interface Tile {
  readonly id: number // never changes, so a robot can be followed across moves
  x: number // current column
  y: number // current row
  /** Id of the polyomino this tile belongs to. Concrete tiles use -1. */
  polyId: number // the group this tile belongs to (-1 for walls)
  glues: Glues // glue label on each side, used by desktop files
  isConcrete: boolean // true for a wall, which never moves
  typeId?: string // robot type; undefined means no type, so it never sticks
  color?: string // color read from a loaded file
  label?: string // text label read from a loaded file
}

/** A group of tiles that moves as one unit. */
export interface Polyomino {
  readonly id: number // the group's id
  tiles: Tile[] // the robots in the group, which always move together
}

/**
 * The full board state. Concrete tiles are kept apart from the polyominoes so
 * they can never be moved, which matches Board.ConcreteTiles in tumbletiles.py.
 */
export interface Board {
  readonly cols: number // board width in squares
  readonly rows: number // board height in squares
  polyominoes: Polyomino[] // every robot, grouped by what is stuck together
  concrete: Tile[] // every wall, kept apart so walls can never move
  nextTileId: number // the next unused tile id
  nextPolyId: number // the next unused group id
  robotTypes?: RobotType[] // the robot types the user has defined
  stickingRules?: StickingRule[] // which pairs of types stick
  /** Simplified editor policy; legacy engine boards retain directional glues. */
  bondingMode?: 'same-type' // when set, robots stick only to their own type (the app always sets it)
}
