// State management between Simulator.tsx and the mutable engine. App.tsx owns the current snapshot
// and undo list; Simulator calls these transitions. Edits return a fresh snapshot or the original
// object for a no-op.

import { activateGlues, addConcrete, addConcretes, addTile, addTiles, createBoard, fromIndex, step, tumble } from './engine' // Use the engine’s public model and board operations.
import type { Board, Direction, GlueFunction, Tile } from './engine' // Use the engine’s public model and board operations.
import type { RobotType, StickingRule } from './engine/types' // Share engine tile and type contracts with the editor.
import { configurationToBoard, serializeConfiguration } from './engine/xml' // Use the shared XML format and conversion helpers.
import type { Configuration } from './engine/xml' // Use the shared XML format and conversion helpers.


// ============================================================
// SECTION: SIMULATOR STATE
// Purpose: A snapshot holds the board, legacy glue strengths and the latest successful movement
// command.
// ============================================================

export interface SimulatorState {
  board: Board // Mutable engine board inside this snapshot.
  glueFunction: GlueFunction // Legacy glue strengths carried through import and export.
  commands: number // Count successful movement commands.
  lastCommand: Direction | null // Keep the latest successful compass direction for the status bar.
}

// Flatten fixed walls and all robots for editor operations that address tiles by position or stable
// ID.
export const allTiles = (board: Board): Tile[] => [...board.concrete, ...board.polyominoes.flatMap((p) => p.tiles)]


// ============================================================
// SECTION: BOARD INITIALIZATION AND XML LOADING
// Purpose: Create the initial editor snapshot or turn a parsed configuration into an editable board.
// ============================================================

export function initialState(): SimulatorState {
  const board = createBoard(15, 15) // Start with the editor's default grid dimensions.
  board.robotTypes = [{ id: 'default', label: 'Robot', color: '#111318' }] // Register the default placement type.
  board.stickingRules = [['default', 'default']] // Record the self-pair for the default type.
  board.bondingMode = 'same-type' // Use the simplified editor policy.
  return { board, glueFunction: {}, commands: 0, lastCommand: null } // Start with an empty command history and no imported strengths.
}

// Start a fresh command counter. Use explicit types when provided, derive compatible legacy color
// types when absent, and rebuild bonds using the editor policy.
export function loadState(config: Configuration): SimulatorState {
  const board = configurationToBoard(config) // Turn parsed XML records into live engine objects.
  if (!board.robotTypes?.length) board.robotTypes = [...initialState().board.robotTypes!, ...typesFromColors(board, config.glueFunction)] // Infer types only when the file supplies none.
  board.bondingMode = 'same-type' // Use the simplified editor policy.
  board.stickingRules = board.robotTypes!.map((type) => [type.id, type.id]) // Build one self-pair for each current type.
  const state = { board, glueFunction: { ...config.glueFunction }, commands: 0, lastCommand: null } // Package the imported board as a fresh editor snapshot.
  reassemble(state) // Rebuild assemblies using the editor's same-type policy.
  return state
}


// ============================================================
// SECTION: LEGACY IMPORT AND COLOR TYPES
// Purpose: Infer a type only for a color with a tile whose opposite sides share a listed glue.
// Imported directional labels still travel with the tiles and can be exported.
// ============================================================

/**
 * Files from the desktop app have no robot types. There, robots stick through matching glue
 * on the sides that face each other. A colour becomes a type only when two of its robots
 * would stick to each other there: their north and south glues match, or their east and
 * west glues do, and the file lists that glue. Same-type sticking then holds the
 * construction together, as in Cat. Colours that only stick to a different colour, like
 * Shuriken's two halves, and robots with no listed glue (Cat's tan "None" robots), stay
 * untyped and loose, since one type per colour would weld them into blocks that never
 * existed on the desktop.
 */
function typesFromColors(board: Board, glueFunction: GlueFunction): RobotType[] {
  const listed = (glue: string) => glue !== '' && Object.hasOwn(glueFunction, glue) // Check that the imported glue table explicitly names the label.
  const sticksToItself = ([n, e, s, w]: Tile['glues']) => (listed(n) && n === s) || (listed(e) && e === w) // Compare opposing compass faces on each axis.
  const robots = board.polyominoes.flatMap((p) => p.tiles).filter((tile) => tile.color) // Collect only movable tiles with usable colors.
  const selfSticking = new Set(robots.filter((tile) => sticksToItself(tile.glues)).map((tile) => tile.color!.toUpperCase())) // Track eligible colors once using case-normalized keys.
  const types = new Map<string, RobotType>() // Store one definition per inferred ID.
  for (const tile of robots) { // Assign eligible robots to their inferred type.
    const color = tile.color!.toUpperCase()
    if (!selfSticking.has(color)) continue
    const id = `color-${color.slice(1).toLowerCase()}`
    if (!types.has(id)) types.set(id, { id, label: uniqueName(colorName(color), types), color })
    tile.typeId = id // Link the tile to its color-derived type.
  }
  return [...types.values()]
}

/** A plain colour word for a hex colour, so imported types read "Blue", not "#85AFCD". */
export function colorName(hex: string): string {
  const value = parseInt(hex.replace('#', ''), 16) // Decode the six hexadecimal RGB digits.
  // Extract the three packed RGB bytes, then divide by 255 to get the 0-to-1 channels used in HSL.
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => c / 255) // Extract the red, green, and blue bytes.
  const max = Math.max(r, g, b), min = Math.min(r, g, b), lightness = (max + min) / 2 // Use the extreme RGB channels to compute lightness.
  const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lightness - 1)) // Measure color intensity relative to the lightness.
  if (lightness < 0.15) return 'Black'
  if (saturation < 0.15) return lightness < 0.2 ? 'Black' : lightness > 0.85 ? 'White' : 'Gray'
  const hue = max === r ? 60 * (((g - b) / (max - min)) % 6) : max === g ? 60 * ((b - r) / (max - min) + 2) : 60 * ((r - g) / (max - min) + 4) // Compute the hue sector from the largest RGB channel.
  // Hue can be negative in the red branch. Adding 360 and taking the remainder wraps it into the
  // range used by the name thresholds.
  const degrees = (hue + 360) % 360 // Wrap hue into the 0–359 degree range.
  const names: [number, string][] = [[15, 'Red'], [45, 'Orange'], [70, 'Yellow'], [160, 'Green'], [195, 'Teal'], [255, 'Blue'], [290, 'Purple'], [335, 'Pink'], [360, 'Red']]
  const name = names.find(([limit]) => degrees < limit)![1] // Choose the first hue band whose upper bound contains the color.
  return name === 'Orange' && lightness < 0.4 ? 'Brown' : name
}

/** "Blue", then "Blue 2", "Blue 3" for further colours with the same name. */
function uniqueName(name: string, types: Map<string, RobotType>): string {
  const taken = new Set([...types.values()].map((type) => type.label))
  if (!taken.has(name)) return name
  let n = 2
  while (taken.has(`${name} ${n}`)) n++
  return `${name} ${n}`
}


// ============================================================
// SECTION: GLOBAL AND ONE SQUARE MOVEMENT
// Purpose: Simulator.move calls moveState. The state layer clones the board, runs step plus
// activateGlues or tumble, and returns the snapshot Simulator commits through edit.
// ============================================================

/**
 * How far one command moves the robots: 'tilt' slides them until nothing can move, then
 * robots that touch stick. 'step' moves every robot one square, as one step in the paper's
 * model, then robots that touch stick.
 */
export type MoveMode = 'tilt' | 'step' // Expose this type through the engine’s public API.

/** A command that moves nothing returns the same state, so it is not counted and takes no undo step. */
export function moveState(state: SimulatorState, direction: Direction, mode: MoveMode = 'tilt'): SimulatorState {
  const next = structuredClone(state) // Give the mutating engine a copy so undo can keep this snapshot.
  if (mode === 'step') { // Choose the one-square path for this command.
    step(next.board, direction) // Run one synchronous slide for all movable assemblies.
    activateGlues(next.board, next.glueFunction) // Apply bonding to contacts on the updated board.
  } else {
    tumble(next.board, direction, { glueFunction: next.glueFunction }) // Repeat movement to settlement before bonding.
  }
  const before = state.board.polyominoes.flatMap((p) => p.tiles) // Read all original robot positions for comparison.
  // Compare positions by stable tile ID because glue activation can change group membership and
  // iteration order.
  const after = new Map(next.board.polyominoes.flatMap((p) => p.tiles).map((tile) => [tile.id, tile])) // Index new robot positions by stable tile ID.
  if (before.every((tile) => after.get(tile.id)?.x === tile.x && after.get(tile.id)?.y === tile.y)) return state // Discard the speculative result if every position stayed the same.
  next.commands++ // Count the command only after a real move.
  next.lastCommand = direction // Update the direction shown in the status bar.
  return next // Hand the new snapshot back to the editor.
}


// ============================================================
// SECTION: ROBOT BONDING AND REASSEMBLY
// Purpose: Split the surviving robots into singleton groups, then recompute contacts. A bridge
// removal or type change can split a previously rigid group.
// ============================================================

/** Editing changes the construction: recompute connected assemblies from its current contacts. */
function reassemble(state: SimulatorState): void {
  state.board.polyominoes = state.board.polyominoes.flatMap((p) => p.tiles).map((tile) => { // Split existing groups into individual tiles before rebonding.
    const id = state.board.nextPolyId++ // Give each temporary singleton a unique assembly ID.
    tile.polyId = id // Keep the tile and group IDs in sync.
    return { id, tiles: [tile] }
  })
  activateGlues(state.board, state.glueFunction)
}


// ============================================================
// SECTION: ROBOT AND WALL PLACEMENT
// Purpose: Apply Robot, Wall or Erase to one cell. A placement is skipped on an occupied square and
// same-type robots can bond immediately.
// ============================================================

export function place(state: SimulatorState, x: number, y: number, tool: 'robot' | 'wall' | 'erase', typeId: string): SimulatorState {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= state.board.cols || y >= state.board.rows) return state // Reject fractional coordinates and positions outside the board.
  if (tool === 'erase') return removeTiles(state, allTiles(state.board).filter((t) => t.x === x && t.y === y).map((t) => t.id)) // Find the clicked tile and delegate deletion by ID.
  if (allTiles(state.board).some((t) => t.x === x && t.y === y)) return state // Keep a click from replacing an existing piece.
  const next = structuredClone(state) // Give the mutating engine a copy so undo can keep this snapshot.
  if (tool === 'wall') addConcrete(next.board, x, y) // Store the piece as a fixed obstacle.
  else {
    if (typeId && !next.board.robotTypes?.some((t) => t.id === typeId)) return state
    const tile = addTile(next.board, x, y)
    if (tile) tile.typeId = typeId || undefined
    activateGlues(next.board, next.glueFunction) // Apply bonding to contacts on the updated board.
  }
  return next // Hand the new snapshot back to the editor.
}


// ============================================================
// SECTION: MOVING SELECTED OBJECTS
// Purpose: Translate existing tile IDs to supplied destinations. Validate the group before cloning
// so a failed move leaves the original snapshot intact.
// ============================================================

/**
 * Moves the given robots and walls to new positions as one edit, then re-bonds
 * whatever now touches. The whole move is refused, never half done, when any
 * destination is off the board, under a piece that is not moving, or shared by
 * two pieces. Returns the same state when nothing would actually move.
 */
export function moveSelectedTiles(state: SimulatorState, ids: number[], positions: Tile[]): SimulatorState {
  if (ids.length === 0 || positions.length === 0) return state // Stops if there are no tiles to move

  const { cols, rows } = state.board
  const selectedIds = new Set(ids) // Stores the IDs of the selected robots and walls
  const destinationById = new Map(positions.map((tile) => [tile.id, { x: tile.x, y: tile.y }])) // Each tile's new position
  const moving = allTiles(state.board).filter((tile) => selectedIds.has(tile.id))
  const staying = new Set(allTiles(state.board).filter((tile) => !selectedIds.has(tile.id)).map((tile) => tile.y * cols + tile.x)) // Index the cells occupied by pieces outside the moving group.
  // Check for overlap with stationary tiles separately from duplicate landing squares in the moving
  // group.
  const landing = new Set<number>() // Track cells claimed by the moved pieces to catch overlaps.

  for (const tile of moving) {
    const to = destinationById.get(tile.id) // Find this tile's proposed destination by its stable ID.
    if (!to) throw new Error('Every selected piece needs a destination.') // Treat a missing destination as an invalid move request.
    const index = to.y * cols + to.x // Flatten the destination for the two occupancy checks.
    if (to.x < 0 || to.y < 0 || to.x >= cols || to.y >= rows || staying.has(index) || landing.has(index)) {
      throw new Error('Cannot move here. The area is occupied or outside the board.')
    }
    landing.add(index) // Reserve the destination for this tile.
  }
  if (moving.every((tile) => destinationById.get(tile.id)?.x === tile.x && destinationById.get(tile.id)?.y === tile.y)) return state // Keep the old snapshot for a move that changes no coordinates.

  const next = structuredClone(state) // Creates a copy so the original board stays unchanged
  for (const tile of allTiles(next.board)) {
    const to = destinationById.get(tile.id) // Find this tile's proposed destination by its stable ID.
    if (selectedIds.has(tile.id) && to) { tile.x = to.x; tile.y = to.y }
  }
  reassemble(next) // Rebuilds robot assemblies after their positions change
  return next // Hand the new snapshot back to the editor.
}


// ============================================================
// SECTION: DELETING SELECTED OBJECTS
// Purpose: Erase a cell via place or delete an explicit selection from Simulator. Remove walls and
// robots, then recompute surviving robot groups.
// ============================================================

export function removeTiles(state: SimulatorState, ids: number[]): SimulatorState {
  if (!allTiles(state.board).some((t) => ids.includes(t.id))) return state
  const next = structuredClone(state) // Give the mutating engine a copy so undo can keep this snapshot.
  const selected = new Set(ids) // Give the edit constant-time selection lookups.
  next.board.concrete = next.board.concrete.filter((t) => !selected.has(t.id))
  next.board.polyominoes.forEach((p) => { p.tiles = p.tiles.filter((t) => !selected.has(t.id)) })
  reassemble(next) // Recompute contact groups after the edit.
  return next // Hand the new snapshot back to the editor.
}


// ============================================================
// SECTION: ROBOT TYPES AND STICKING RULES
// Purpose: Apply the chosen type to robots by ID, or clear it when undefined. Updating the type list
// derives self-pairs for the editor.
// ============================================================

export function assignType(state: SimulatorState, ids: number[], typeId?: string): SimulatorState {
  if (typeId !== undefined && !state.board.robotTypes?.some((t) => t.id === typeId)) return state
  if (!allTiles(state.board).some((t) => !t.isConcrete && ids.includes(t.id) && t.typeId !== typeId)) return state
  const next = structuredClone(state) // Give the mutating engine a copy so undo can keep this snapshot.
  const selected = new Set(ids) // Give the edit constant-time selection lookups.
  for (const tile of allTiles(next.board)) {
    if (!tile.isConcrete && selected.has(tile.id)) { tile.typeId = typeId }
  }
  reassemble(next) // Recompute contact groups after the edit.
  return next // Hand the new snapshot back to the editor.
}

// Update metadata for the given type list. The optional legacy rules parameter is ignored. Same-type
// mode compares live tile type IDs.
export function setTypes(state: SimulatorState, types: RobotType[], _rules?: StickingRule[]): SimulatorState {
  const rules: StickingRule[] = types.map((type) => [type.id, type.id]) // Derive self-pairs from the new type list.
  if (JSON.stringify(state.board.robotTypes ?? []) === JSON.stringify(types)
    && JSON.stringify(state.board.stickingRules ?? []) === JSON.stringify(rules)) return state
  const next = structuredClone(state) // Give the mutating engine a copy so undo can keep this snapshot.
  next.board.robotTypes = structuredClone(types)
  next.board.stickingRules = structuredClone(rules)
  if (JSON.stringify(state.board.stickingRules ?? []) !== JSON.stringify(rules)) reassemble(next)
  return next // Hand the new snapshot back to the editor.
}


// ============================================================
// SECTION: BOARD RESIZING
// Purpose: Accept positive integer dimensions. Reject a shrink that would cut off a piece and retain
// coordinates, IDs and existing groups on success.
// ============================================================

export function resize(state: SimulatorState, cols: number, rows: number): SimulatorState {
  if (![cols, rows].every((n) => Number.isInteger(n) && n >= 1)) throw new Error('Board dimensions must be whole numbers of at least 1.') // Validate both dimension inputs before changing the board.
  if (cols === state.board.cols && rows === state.board.rows) return state // Keep the same snapshot when the size is unchanged.
  if (allTiles(state.board).some((t) => t.x >= cols || t.y >= rows)) {
    throw new Error('Remove the tiles outside the new dimensions before shrinking. Your board has been kept intact.')
  }
  const next = structuredClone(state) // Give the mutating engine a copy so undo can keep this snapshot.
  next.board = { ...next.board, cols, rows } // Change dimensions while keeping tile IDs and positions.
  return next // Hand the new snapshot back to the editor.
}


// ============================================================
// SECTION: RECTANGULAR SELECTION
// Purpose: Select occupied IDs by inclusive min/max bounds. selectCells uses the same shape, clamps
// to the board and includes empty cells.
// ============================================================

export function selectRegion(board: Board, start: { x: number; y: number }, end: { x: number; y: number }): number[] {
  return allTiles(board).filter((t) => t.x >= Math.min(start.x, end.x) && t.x <= Math.max(start.x, end.x)
    && t.y >= Math.min(start.y, end.y) && t.y <= Math.max(start.y, end.y)).map((t) => t.id)
}

// Returns every square inside the dragged rectangle, including empty squares.
export function selectCells(
  board: Board, // Mutable engine board inside this snapshot.
  start: { x: number; y: number }, // Zero-based row measured from the top edge.
  end: { x: number; y: number } // Zero-based row measured from the top edge.
): number[] {
  const cells: number[] = [] // Stores the selected square positions

  const minX = Math.max(0, Math.min(start.x, end.x)) // Left boundary
  const maxX = Math.min(board.cols - 1, Math.max(start.x, end.x)) // Right boundary
  const minY = Math.max(0, Math.min(start.y, end.y)) // Top boundary
  const maxY = Math.min(board.rows - 1, Math.max(start.y, end.y)) // Bottom boundary

  // Visit each cell in row-major order. The rectangle's inclusive dimensions determine the time and
  // the length of the returned list.
  for (let y = minY; y <= maxY; y++) { // Goes through each row
    for (let x = minX; x <= maxX; x++) { // Goes through each column
      cells.push(y * board.cols + x) // Converts the square to its board index
    }
  }

  return cells // Returns all selected squares
}


// ============================================================
// SECTION: FILLING SELECTED CELLS
// Purpose: Batch-model operation exercised by simulatorState.test.ts. The current editor toolbar has
// no Fill action.
// ============================================================

/**
 * Fills the given board squares with robots of one type, or with walls, as a
 * single edit: one copy of the board and one glue pass, however many squares.
 * Occupied squares are skipped. Returns the same state when nothing is placed,
 * so an empty fill never becomes an undo step.
 */
export function fillCells(state: SimulatorState, cells: number[], tool: 'robot' | 'wall', typeId: string): SimulatorState {
  if (tool === 'robot' && !state.board.robotTypes?.some((t) => t.id === typeId)) return state
  const positions = cells.map((index) => fromIndex(index, state.board.cols)) // Convert selected indices to the engine's column and row pairs.
  const next = structuredClone(state) // Give the mutating engine a copy so undo can keep this snapshot.
  if (tool === 'wall') return addConcretes(next.board, positions).length ? next : state
  const added = addTiles(next.board, positions) // Place robots in free selected cells with one occupancy pass.
  if (!added.length) return state // Avoid an undo entry when nothing fits.
  for (const tile of added) tile.typeId = typeId // Give each new robot the requested placement type.
  activateGlues(next.board, next.glueFunction) // Apply bonding to contacts on the updated board.
  return next // Hand the new snapshot back to the editor.
}


// ============================================================
// SECTION: COPY AND PASTE
// Purpose: Simulator supplies translated copies. Allocate fresh IDs and preserve robot metadata and
// directional labels. Publish only when the whole group fits.
// ============================================================

/**
 * Places copies of robots and walls at the positions given, as one edit. Each
 * robot keeps its type, colour, label and glue labels, and robots that now
 * touch bond straight away, as placing and filling do. The whole paste is
 * refused, never half done, when any square is taken or off the board.
 */
export function pasteTiles(
  state: SimulatorState,
  tiles: Tile[]
): SimulatorState {
  if (tiles.length === 0) return state // Stops if there is nothing to paste

  const next = structuredClone(state) // Copies the board so the original stays unchanged
  const robots = tiles.filter((tile) => !tile.isConcrete) // Gets only the copied robots
  const walls = tiles.filter((tile) => tile.isConcrete) // Gets only the copied walls
  const refused = 'Cannot paste here. The area is occupied or outside the board.'

  const addedWalls = addConcretes(next.board, walls.map((wall) => ({ x: wall.x, y: wall.y })))
  if (addedWalls.length !== walls.length) throw new Error(refused) // Prevents an incomplete paste from being saved

  const addedRobots = addTiles(next.board, robots.map((robot) => ({ x: robot.x, y: robot.y })))
  if (addedRobots.length !== robots.length) throw new Error(refused) // Require every copied robot to have a valid destination.

  // addTiles keeps the order it was given, so each added robot lines up with its original.
  addedRobots.forEach((robot, index) => {
    const original = robots[index] // Match each new tile to its corresponding source tile.
    if (!original) return
    robot.typeId = original.typeId // Keeps the original robot type
    robot.color = original.color // Keeps the original color
    robot.label = original.label // Keeps the original label
    robot.glues = [...original.glues] // Keeps the glue labels, so copies bond like the originals
  })

  activateGlues(next.board, next.glueFunction) // Bonds pasted robots that touch, as placing does
  return next // Hand the new snapshot back to the editor.
}


// ============================================================
// SECTION: XML EXPORT
// Purpose: Resolve effective type colors and labels; serialize tile positions, legacy glues and
// current assembly IDs for Simulator's download.
// ============================================================

export function exportState(state: SimulatorState): string {
  const { board } = state
  return serializeConfiguration(board.cols, board.rows, allTiles(board).map((t) => {
    const type = board.robotTypes?.find((type) => type.id === t.typeId)
    return { ...t, cell: t.y * board.cols + t.x, color: type?.color ?? t.color,
      label: type?.label ?? t.label, assembly: t.isConcrete ? undefined : t.polyId }
  }), board.cols, state.glueFunction, board.robotTypes, board.stickingRules)
}


// ============================================================
// SECTION: UNDO HISTORY
// Purpose: Use reference identity to skip no-ops and retain at most 30 previous snapshots.
// Simulator.undo restores the latest one and updates the size fields.
// ============================================================

/** No-op edits must not evict meaningful actions from the bounded undo stack. */
export function recordHistory(history: SimulatorState[], current: SimulatorState, next: SimulatorState): SimulatorState[] {
  return next === current ? history : [...history.slice(-29), current] // Hand the new snapshot back to the editor.
}
