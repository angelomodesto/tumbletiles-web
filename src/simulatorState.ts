import { activateGlues, addConcrete, addConcretes, addTile, addTiles, createBoard, fromIndex, step, tumble } from './engine'
import type { Board, Direction, GlueFunction, Tile } from './engine'
import type { RobotType, StickingRule } from './engine/types'
import { configurationToBoard, serializeConfiguration } from './engine/xml'
import type { Configuration } from './engine/xml'

export interface SimulatorState {
  board: Board
  glueFunction: GlueFunction
  commands: number
  lastCommand: Direction | null
}

export const allTiles = (board: Board): Tile[] => [...board.concrete, ...board.polyominoes.flatMap((p) => p.tiles)]
export function initialState(): SimulatorState {
  // No types yet: new robots are black and have no type, so they never stick. Adding a
  // type (a label and a colour) is how robots come to stick to their own type.
  const board = createBoard(15, 15)
  board.robotTypes = []
  board.stickingRules = []
  board.bondingMode = 'same-type'
  return { board, glueFunction: {}, commands: 0, lastCommand: null }
}
export function loadState(config: Configuration): SimulatorState {
  const board = configurationToBoard(config)
  if (!board.robotTypes?.length) board.robotTypes = typesFromColors(board, config.glueFunction)
  board.bondingMode = 'same-type'
  board.stickingRules = board.robotTypes!.map((type) => [type.id, type.id])
  const state = { board, glueFunction: { ...config.glueFunction }, commands: 0, lastCommand: null }
  reassemble(state)
  return state
}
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
  const listed = (glue: string) => glue !== '' && Object.hasOwn(glueFunction, glue)
  const sticksToItself = ([n, e, s, w]: Tile['glues']) => (listed(n) && n === s) || (listed(e) && e === w)
  const robots = board.polyominoes.flatMap((p) => p.tiles).filter((tile) => tile.color)
  const selfSticking = new Set(robots.filter((tile) => sticksToItself(tile.glues)).map((tile) => tile.color!.toUpperCase()))
  const types = new Map<string, RobotType>()
  for (const tile of robots) {
    const color = tile.color!.toUpperCase()
    if (!selfSticking.has(color)) continue
    const id = `color-${color.slice(1).toLowerCase()}`
    if (!types.has(id)) types.set(id, { id, label: uniqueName(colorName(color), types), color })
    tile.typeId = id
  }
  return [...types.values()]
}

/** A plain colour word for a hex colour, so imported types read "Blue", not "#85AFCD". */
export function colorName(hex: string): string {
  const value = parseInt(hex.replace('#', ''), 16)
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => c / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), lightness = (max + min) / 2
  const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lightness - 1))
  if (lightness < 0.15) return 'Black'
  if (saturation < 0.15) return lightness < 0.2 ? 'Black' : lightness > 0.85 ? 'White' : 'Gray'
  const hue = max === r ? 60 * (((g - b) / (max - min)) % 6) : max === g ? 60 * ((b - r) / (max - min) + 2) : 60 * ((r - g) / (max - min) + 4)
  const degrees = (hue + 360) % 360
  const names: [number, string][] = [[15, 'Red'], [45, 'Orange'], [70, 'Yellow'], [160, 'Green'], [195, 'Teal'], [255, 'Blue'], [290, 'Purple'], [335, 'Pink'], [360, 'Red']]
  const name = names.find(([limit]) => degrees < limit)![1]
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
/**
 * How far one command moves the robots: 'tilt' slides them until nothing can move, then
 * robots that touch stick. 'step' moves every robot one square, as one step in the paper's
 * model, then robots that touch stick.
 */
export type MoveMode = 'tilt' | 'step'

/** A command that moves nothing returns the same state, so it is not counted and takes no undo step. */
export function moveState(state: SimulatorState, direction: Direction, mode: MoveMode = 'tilt'): SimulatorState {
  const next = structuredClone(state)
  if (mode === 'step') {
    step(next.board, direction)
    activateGlues(next.board, next.glueFunction)
  } else {
    tumble(next.board, direction, { glueFunction: next.glueFunction })
  }
  const before = state.board.polyominoes.flatMap((p) => p.tiles)
  const after = new Map(next.board.polyominoes.flatMap((p) => p.tiles).map((tile) => [tile.id, tile]))
  if (before.every((tile) => after.get(tile.id)?.x === tile.x && after.get(tile.id)?.y === tile.y)) return state
  next.commands++
  next.lastCommand = direction
  return next
}

/** Editing changes the construction: recompute connected assemblies from its current contacts. */
function reassemble(state: SimulatorState): void {
  state.board.polyominoes = state.board.polyominoes.flatMap((p) => p.tiles).map((tile) => {
    const id = state.board.nextPolyId++
    tile.polyId = id
    return { id, tiles: [tile] }
  })
  activateGlues(state.board, state.glueFunction)
}
export function place(state: SimulatorState, x: number, y: number, tool: 'robot' | 'wall' | 'erase', typeId: string): SimulatorState {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= state.board.cols || y >= state.board.rows) return state
  if (tool === 'erase') return removeTiles(state, allTiles(state.board).filter((t) => t.x === x && t.y === y).map((t) => t.id))
  if (allTiles(state.board).some((t) => t.x === x && t.y === y)) return state
  const next = structuredClone(state)
  if (tool === 'wall') addConcrete(next.board, x, y)
  else {
    if (typeId && !next.board.robotTypes?.some((t) => t.id === typeId)) return state
    const tile = addTile(next.board, x, y)
    if (tile) tile.typeId = typeId || undefined
    activateGlues(next.board, next.glueFunction)
  }
  return next
}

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
  const staying = new Set(allTiles(state.board).filter((tile) => !selectedIds.has(tile.id)).map((tile) => tile.y * cols + tile.x))
  const landing = new Set<number>()

  for (const tile of moving) {
    const to = destinationById.get(tile.id)
    if (!to) throw new Error('Every selected piece needs a destination.')
    const index = to.y * cols + to.x
    if (to.x < 0 || to.y < 0 || to.x >= cols || to.y >= rows || staying.has(index) || landing.has(index)) {
      throw new Error('Cannot move here. The area is occupied or outside the board.')
    }
    landing.add(index)
  }
  if (moving.every((tile) => destinationById.get(tile.id)?.x === tile.x && destinationById.get(tile.id)?.y === tile.y)) return state

  const next = structuredClone(state) // Creates a copy so the original board stays unchanged
  for (const tile of allTiles(next.board)) {
    const to = destinationById.get(tile.id)
    if (selectedIds.has(tile.id) && to) { tile.x = to.x; tile.y = to.y }
  }
  reassemble(next) // Rebuilds robot assemblies after their positions change
  return next
}


export function removeTiles(state: SimulatorState, ids: number[]): SimulatorState {
  if (!allTiles(state.board).some((t) => ids.includes(t.id))) return state
  const next = structuredClone(state)
  const selected = new Set(ids)
  next.board.concrete = next.board.concrete.filter((t) => !selected.has(t.id))
  next.board.polyominoes.forEach((p) => { p.tiles = p.tiles.filter((t) => !selected.has(t.id)) })
  reassemble(next)
  return next
}
export function assignType(state: SimulatorState, ids: number[], typeId?: string): SimulatorState {
  if (typeId !== undefined && !state.board.robotTypes?.some((t) => t.id === typeId)) return state
  if (!allTiles(state.board).some((t) => !t.isConcrete && ids.includes(t.id) && t.typeId !== typeId)) return state
  const next = structuredClone(state)
  const selected = new Set(ids)
  for (const tile of allTiles(next.board)) {
    if (!tile.isConcrete && selected.has(tile.id)) { tile.typeId = typeId }
  }
  reassemble(next)
  return next
}
export function setTypes(state: SimulatorState, types: RobotType[], _rules?: StickingRule[]): SimulatorState {
  const rules: StickingRule[] = types.map((type) => [type.id, type.id])
  if (JSON.stringify(state.board.robotTypes ?? []) === JSON.stringify(types)
    && JSON.stringify(state.board.stickingRules ?? []) === JSON.stringify(rules)) return state
  const next = structuredClone(state)
  next.board.robotTypes = structuredClone(types)
  next.board.stickingRules = structuredClone(rules)
  if (JSON.stringify(state.board.stickingRules ?? []) !== JSON.stringify(rules)) reassemble(next)
  return next
}
export function resize(state: SimulatorState, cols: number, rows: number): SimulatorState {
  if (![cols, rows].every((n) => Number.isInteger(n) && n >= 1)) throw new Error('Board dimensions must be whole numbers of at least 1.')
  if (cols === state.board.cols && rows === state.board.rows) return state
  if (allTiles(state.board).some((t) => t.x >= cols || t.y >= rows)) {
    throw new Error('Remove the tiles outside the new dimensions before shrinking. Your board has been kept intact.')
  }
  const next = structuredClone(state)
  next.board = { ...next.board, cols, rows }
  return next
}
export function selectRegion(board: Board, start: { x: number; y: number }, end: { x: number; y: number }): number[] {
  return allTiles(board).filter((t) => t.x >= Math.min(start.x, end.x) && t.x <= Math.max(start.x, end.x)
    && t.y >= Math.min(start.y, end.y) && t.y <= Math.max(start.y, end.y)).map((t) => t.id)
}


// Returns every square inside the dragged rectangle, including empty squares.
export function selectCells(
  board: Board,
  start: { x: number; y: number },
  end: { x: number; y: number }
): number[] {
  const cells: number[] = [] // Stores the selected square positions

  const minX = Math.max(0, Math.min(start.x, end.x)) // Left boundary
  const maxX = Math.min(board.cols - 1, Math.max(start.x, end.x)) // Right boundary
  const minY = Math.max(0, Math.min(start.y, end.y)) // Top boundary
  const maxY = Math.min(board.rows - 1, Math.max(start.y, end.y)) // Bottom boundary

  for (let y = minY; y <= maxY; y++) { // Goes through each row
    for (let x = minX; x <= maxX; x++) { // Goes through each column
      cells.push(y * board.cols + x) // Converts the square to its board index
    }
  }

  return cells // Returns all selected squares
}


/**
 * Fills the given board squares with robots of one type, or with walls, as a
 * single edit: one copy of the board and one glue pass, however many squares.
 * Occupied squares are skipped. Returns the same state when nothing is placed,
 * so an empty fill never becomes an undo step.
 */
export function fillCells(state: SimulatorState, cells: number[], tool: 'robot' | 'wall', typeId: string): SimulatorState {
  if (tool === 'robot' && !state.board.robotTypes?.some((t) => t.id === typeId)) return state
  const positions = cells.map((index) => fromIndex(index, state.board.cols))
  const next = structuredClone(state)
  if (tool === 'wall') return addConcretes(next.board, positions).length ? next : state
  const added = addTiles(next.board, positions)
  if (!added.length) return state
  for (const tile of added) tile.typeId = typeId
  activateGlues(next.board, next.glueFunction)
  return next
}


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
  if (addedRobots.length !== robots.length) throw new Error(refused)

  // addTiles keeps the order it was given, so each added robot lines up with its original.
  addedRobots.forEach((robot, index) => {
    const original = robots[index]
    if (!original) return
    robot.typeId = original.typeId // Keeps the original robot type
    robot.color = original.color // Keeps the original color
    robot.label = original.label // Keeps the original label
    robot.glues = [...original.glues] // Keeps the glue labels, so copies bond like the originals
  })

  activateGlues(next.board, next.glueFunction) // Bonds pasted robots that touch, as placing does
  return next
}


export function exportState(state: SimulatorState): string {
  const { board } = state
  return serializeConfiguration(board.cols, board.rows, allTiles(board).map((t) => {
    const type = board.robotTypes?.find((type) => type.id === t.typeId)
    return { ...t, cell: t.y * board.cols + t.x, color: type?.color ?? t.color,
      label: type?.label ?? t.label, assembly: t.isConcrete ? undefined : t.polyId }
  }), board.cols, state.glueFunction, board.robotTypes, board.stickingRules)
}

/** No-op edits must not evict meaningful actions from the bounded undo stack. */
export function recordHistory(history: SimulatorState[], current: SimulatorState, next: SimulatorState): SimulatorState[] {
  return next === current ? history : [...history.slice(-29), current]
}
