// Engine data model. board.ts, step.ts, glue.ts and xml.ts share these shapes; engine/index.ts
// exposes them to the state layer and animated previews.


// ============================================================
// SECTION: DIRECTION VECTORS
// Purpose: Each command is a unit vector on screen coordinates. North adds (0, -1) because row
// numbers grow downward.
// ============================================================

/** The four commands that can be applied to the board. */
export type Direction = 'N' | 'E' | 'S' | 'W' // Expose this type through the engine’s public API.

/** Movement offsets. y increases downward, so N is -1. */
export const DELTA: Record<Direction, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 }, // North reduces the row without changing the column.
  E: { dx: 1, dy: 0 }, // East increases the column without changing the row.
  S: { dx: 0, dy: 1 }, // South increases the row without changing the column.
  W: { dx: -1, dy: 0 }, // West reduces the column without changing the row.
}


// ============================================================
// SECTION: BOARD POSITIONS AND TILE METADATA
// Purpose: Position carries a zero-based column and row. The glue tuple uses compass order and the
// type ID links a tile to its display metadata.
// ============================================================

/** A cell on the board. x is the column, y is the row, and y grows downward. */
export interface Position {
  x: number // Zero-based column measured from the left edge.
  y: number // Zero-based row measured from the top edge.
}

/**
 * Glue labels for a tile, in N, E, S, W order. An empty string means the side
 * has no glue. Legacy contacts compare opposing, nonempty labels and contribute
 * their strength toward the temperature. Editor mode uses matching type IDs.
 */
export type Glues = [string, string, string, string]

/** Maps a glue label to its strength. Tiles join when the total reaches the temperature. */
export type GlueFunction = Record<string, number>

export interface RobotType {
  id: string
  label: string
  color: string
}

/** Allowed unordered pairs for legacy typed bonding. Editor mode compares type IDs directly. */
export type StickingRule = [string, string]

/** A single square. Concrete tiles are fixed walls and never move or bond. */
export interface Tile {
  readonly id: number // Keep identity stable while positions and membership can change.
  x: number // Zero-based column measured from the left edge.
  y: number // Zero-based row measured from the top edge.
  /** Id of the polyomino this tile belongs to. Concrete tiles use -1. */
  polyId: number
  glues: Glues
  isConcrete: boolean // Identifies a fixed wall rather than a movable robot.
  typeId?: string // Optional reference to a robot type definition.
  color?: string
  label?: string
}


// ============================================================
// SECTION: ASSEMBLIES AND BOARD STORAGE
// Purpose: A polyomino owns its constituent robots. The board stores fixed walls separately and
// assigns stable tile IDs and fresh assembly IDs as pieces are added.
// ============================================================

/** A group of tiles that moves as one unit. */
export interface Polyomino {
  readonly id: number // Keep identity stable while positions and membership can change.
  tiles: Tile[]
}

/**
 * The full board state. Concrete tiles are kept apart from the polyominoes so
 * they can never be moved, which matches Board.ConcreteTiles in tumbletiles.py.
 */
export interface Board {
  readonly cols: number
  readonly rows: number
  polyominoes: Polyomino[] // Store movable assemblies separately from obstacles.
  concrete: Tile[] // Store fixed wall tiles outside the movement list.
  nextTileId: number // Supply a new ID when a robot or wall is placed.
  nextPolyId: number // Supply a fresh assembly ID when a group is created.
  robotTypes?: RobotType[]
  stickingRules?: StickingRule[]
  /** Simplified editor policy; legacy engine boards retain directional glues. */
  bondingMode?: 'same-type'
}
