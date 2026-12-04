/** The four commands that can be applied to the board. */
export type Direction = 'N' | 'E' | 'S' | 'W'

/** Movement offsets. y increases downward, so N is -1. */
// How far one square of movement shifts a robot in each direction.
export const DELTA: Record<Direction, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 }, // up: one row less
  E: { dx: 1, dy: 0 }, // right: one column more
  S: { dx: 0, dy: 1 }, // down: one row more
  W: { dx: -1, dy: 0 }, // left: one column less
}

/** A cell on the board. x is the column, y is the row, and y grows downward. */
export interface Position {
  x: number // column, counted from the left
  y: number // row, counted from the top
}

/**
 * Glue labels for a tile, in N, E, S, W order. An empty string means the side
 * has no glue. Two tiles bond when the labels on the sides facing each other
 * are equal and non-empty.
 */
// The app itself sticks by robot type; glue labels matter when reading desktop files.
export type Glues = [string, string, string, string]

/** Maps a glue label to its strength. Tiles join when the total reaches the temperature. */
export type GlueFunction = Record<string, number>

export interface RobotType {
  id: string // internal name that robots and rules refer to
  label: string // name shown to the user
  color: string // colour the robot is drawn in
}

/** Unordered type pairs; omitted pairs never stick. */
export type StickingRule = [string, string]

/** A single square. Concrete tiles are fixed walls and never move or bond. */
export interface Tile {
  readonly id: number // never changes, so the same robot can be followed across moves
  x: number // current column
  y: number // current row
  /** Id of the polyomino this tile belongs to. Concrete tiles use -1. */
  polyId: number
  glues: Glues // one glue label per side: N, E, S, W
  isConcrete: boolean // true for a wall
  typeId?: string // robot type; undefined means no type, so it never sticks
  color?: string // colour kept from a loaded file
  label?: string // text label kept from a loaded file
}

/** A group of tiles that moves as one unit. */
export interface Polyomino {
  readonly id: number // name of this group of stuck robots
  tiles: Tile[] // the robots in the group
}

/**
 * The full board state. Concrete tiles are kept apart from the polyominoes so
 * they can never be moved, which matches Board.ConcreteTiles in tumbletiles.py.
 */
export interface Board {
  readonly cols: number // board width in squares
  readonly rows: number // board height in squares
  polyominoes: Polyomino[] // every robot, grouped by what is stuck together
  concrete: Tile[] // every wall
  nextTileId: number // next unused tile id
  nextPolyId: number // next unused group id
  robotTypes?: RobotType[] // the types the user can give robots
  stickingRules?: StickingRule[] // which pairs of types stick
  /** Simplified editor policy; legacy engine boards retain directional glues. */
  bondingMode?: 'same-type' // when set, robots stick only to their own type; the app always sets it
}
