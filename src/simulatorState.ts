import { activateGlues, addConcrete, addConcretes, addTile, addTiles, createBoard, fromIndex, step, tumble } from './engine'
import type { Board, Direction, GlueFunction, Tile } from './engine'
import type { RobotType, StickingRule } from './engine/types'
import { configurationToBoard, serializeConfiguration } from './engine/xml'
import type { Configuration } from './engine/xml'

export interface SimulatorState {
  board: Board // the squares, robots and walls
  glueFunction: GlueFunction // glue strengths from the loaded file
  commands: number // how many moves have counted
  lastCommand: Direction | null // the last direction pressed
}

// Every wall and robot in one list.
export const allTiles = (board: Board): Tile[] => [...board.concrete, ...board.polyominoes.flatMap((p) => p.tiles)]
export function initialState(): SimulatorState {
  // No types yet: new robots are black and have no type, so they never stick. Adding a
  // type (a label and a colour) is how robots come to stick to their own type.
  const board = createBoard(15, 15) // an empty 15 by 15 board
  board.robotTypes = [] // no robot types yet
  board.stickingRules = [] // so no sticking rules
  board.bondingMode = 'same-type' // only robots of the same type stick
  return { board, glueFunction: {}, commands: 0, lastCommand: null } // nothing has moved yet
}
export function loadState(config: Configuration): SimulatorState {
  const board = configurationToBoard(config) // build the board from the file
  // a file with no types: make types from its colors
  if (!board.robotTypes?.length) board.robotTypes = typesFromColors(board, config.glueFunction)
  board.bondingMode = 'same-type' // only robots of the same type stick
  // each type sticks to itself and nothing else
  board.stickingRules = board.robotTypes!.map((type) => [type.id, type.id])
  // the new simulator state
  const state = { board, glueFunction: { ...config.glueFunction }, commands: 0, lastCommand: null }
  reassemble(state) // regroup the robots under that rule
  return state // hand it to the screen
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
  // is this a real glue that the file lists?
  const listed = (glue: string) => glue !== '' && Object.hasOwn(glueFunction, glue)
  // would two such robots stick: north and south glues match, or east and west do?
  const sticksToItself = ([n, e, s, w]: Tile['glues']) => (listed(n) && n === s) || (listed(e) && e === w)
  // the robots that have a color
  const robots = board.polyominoes.flatMap((p) => p.tiles).filter((tile) => tile.color)
  // colors whose robots stick to each other
  const selfSticking = new Set(robots.filter((tile) => sticksToItself(tile.glues)).map((tile) => tile.color!.toUpperCase()))
  const types = new Map<string, RobotType>() // color -> type
  for (const tile of robots) { // go through the robots
    const color = tile.color!.toUpperCase() // compare colors ignoring case
    if (!selfSticking.has(color)) continue // this color stays untyped
    const id = `color-${color.slice(1).toLowerCase()}` // a type id made from the color
    // create one type per color
    if (!types.has(id)) types.set(id, { id, label: uniqueName(colorName(color), types), color })
    tile.typeId = id // give the robot that type
  } // end of the robots
  return [...types.values()] // the list of new types
}

/** A plain colour word for a hex colour, so imported types read "Blue", not "#85AFCD". */
export function colorName(hex: string): string {
  const value = parseInt(hex.replace('#', ''), 16) // the hex color as one number
  // split it into red, green and blue, each from 0 to 1
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => c / 255)
  // brightest, darkest and overall lightness
  const max = Math.max(r, g, b), min = Math.min(r, g, b), lightness = (max + min) / 2
  // how strong the color is (0 means gray)
  const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lightness - 1))
  if (lightness < 0.15) return 'Black' // very dark counts as black
  // weak colors are black, white or gray
  if (saturation < 0.15) return lightness < 0.2 ? 'Black' : lightness > 0.85 ? 'White' : 'Gray'
  // where it sits on the color wheel (the hue)
  const hue = max === r ? 60 * (((g - b) / (max - min)) % 6) : max === g ? 60 * ((b - r) / (max - min) + 2) : 60 * ((r - g) / (max - min) + 4)
  const degrees = (hue + 360) % 360 // turn it into 0 to 359 degrees
  // the upper limit of each color's slice of the wheel
  const names: [number, string][] = [[15, 'Red'], [45, 'Orange'], [70, 'Yellow'], [160, 'Green'], [195, 'Teal'], [255, 'Blue'], [290, 'Purple'], [335, 'Pink'], [360, 'Red']]
  const name = names.find(([limit]) => degrees < limit)![1] // the first slice the hue falls in
  return name === 'Orange' && lightness < 0.4 ? 'Brown' : name // dark orange is called brown
}

/** "Blue", then "Blue 2", "Blue 3" for further colours with the same name. */
function uniqueName(name: string, types: Map<string, RobotType>): string {
  const taken = new Set([...types.values()].map((type) => type.label)) // names already used
  if (!taken.has(name)) return name // free: use it as is
  let n = 2 // otherwise start numbering at 2
  while (taken.has(`${name} ${n}`)) n++ // count up until a number is free
  return `${name} ${n}` // the numbered name
}
/**
 * How far one command moves the robots: 'tilt' slides them until nothing can move, then
 * robots that touch stick. 'step' moves every robot one square, as one step in the paper's
 * model, then robots that touch stick.
 */
export type MoveMode = 'tilt' | 'step' // a full tilt, or a single step

/** A command that moves nothing returns the same state, so it is not counted and takes no undo step. */
export function moveState(state: SimulatorState, direction: Direction, mode: MoveMode = 'tilt'): SimulatorState {
  const next = structuredClone(state) // work on a copy, so undo can return to the old state
  if (mode === 'step') { // Single step mode
    step(next.board, direction) // move everything one step
    activateGlues(next.board, next.glueFunction) // then stick touching robots
  } else { // full tilt
    // slide until nothing can move, then stick
    tumble(next.board, direction, { glueFunction: next.glueFunction })
  } // end of the move
  const before = state.board.polyominoes.flatMap((p) => p.tiles) // every robot before the move
  // every robot after the move, looked up by id
  const after = new Map(next.board.polyominoes.flatMap((p) => p.tiles).map((tile) => [tile.id, tile]))
  // nothing changed place: return the old state, so no move is counted and no undo step is used
  if (before.every((tile) => after.get(tile.id)?.x === tile.x && after.get(tile.id)?.y === tile.y)) return state
  next.commands++ // count the move
  next.lastCommand = direction // remember the direction
  return next // the new state
}

/** Editing changes the construction: recompute connected assemblies from its current contacts. */
function reassemble(state: SimulatorState): void {
  // Split every group into single robots, then stick them again based on what touches now.
  state.board.polyominoes = state.board.polyominoes.flatMap((p) => p.tiles).map((tile) => {
    const id = state.board.nextPolyId++ // a new group id
    tile.polyId = id // point the robot at it
    return { id, tiles: [tile] } // a group of one
  }) // end of the split
  activateGlues(state.board, state.glueFunction) // stick touching robots that may stick
}
export function place(state: SimulatorState, x: number, y: number, tool: 'robot' | 'wall' | 'erase', typeId: string): SimulatorState {
  // ignore a square that is off the board
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= state.board.cols || y >= state.board.rows) return state
  // erase: remove whatever is on this square
  if (tool === 'erase') return removeTiles(state, allTiles(state.board).filter((t) => t.x === x && t.y === y).map((t) => t.id))
  // the square is taken: do nothing
  if (allTiles(state.board).some((t) => t.x === x && t.y === y)) return state
  const next = structuredClone(state) // copy before changing
  if (tool === 'wall') addConcrete(next.board, x, y) // place a wall
  else { // otherwise place a robot
    // ignore a type that doesn't exist
    if (typeId && !next.board.robotTypes?.some((t) => t.id === typeId)) return state
    const tile = addTile(next.board, x, y) // add the robot
    if (tile) tile.typeId = typeId || undefined // '' means no type
    activateGlues(next.board, next.glueFunction) // it may stick to a neighbour right away
  } // end of placing
  return next // the new state
}

/**
 * Moves the given robots and walls to new positions as one edit, then re-bonds
 * whatever now touches. The whole move is refused, never half done, when any
 * destination is off the board, under a piece that is not moving, or shared by
 * two pieces. Returns the same state when nothing would actually move.
 */
export function moveSelectedTiles(state: SimulatorState, ids: number[], positions: Tile[]): SimulatorState {
  if (ids.length === 0 || positions.length === 0) return state // Stops if there are no tiles to move

  const { cols, rows } = state.board // board size
  const selectedIds = new Set(ids) // Stores the IDs of the selected robots and walls
  const destinationById = new Map(positions.map((tile) => [tile.id, { x: tile.x, y: tile.y }])) // Each tile's new position
  const moving = allTiles(state.board).filter((tile) => selectedIds.has(tile.id)) // the tiles being moved
  // squares held by tiles that stay put
  const staying = new Set(allTiles(state.board).filter((tile) => !selectedIds.has(tile.id)).map((tile) => tile.y * cols + tile.x))
  const landing = new Set<number>() // squares the moved tiles will land on

  for (const tile of moving) { // check every moved tile's destination
    const to = destinationById.get(tile.id) // where it is going
    // every moved tile needs a destination
    if (!to) throw new Error('Every selected piece needs a destination.')
    const index = to.y * cols + to.x // that square as one number
    // refuse a square off the board, under a tile that stays, or already claimed
    if (to.x < 0 || to.y < 0 || to.x >= cols || to.y >= rows || staying.has(index) || landing.has(index)) {
      throw new Error('Cannot move here. The area is occupied or outside the board.') // refuse the whole move
    } // end of the check
    landing.add(index) // claim the square
  } // end of the checks
  // nothing actually moves: keep the same state
  if (moving.every((tile) => destinationById.get(tile.id)?.x === tile.x && destinationById.get(tile.id)?.y === tile.y)) return state

  const next = structuredClone(state) // Creates a copy so the original board stays unchanged
  for (const tile of allTiles(next.board)) { // every tile on the copy
    const to = destinationById.get(tile.id) // its destination, if it has one
    if (selectedIds.has(tile.id) && to) { tile.x = to.x; tile.y = to.y } // move the selected tiles
  } // end of the move
  reassemble(next) // Rebuilds robot assemblies after their positions change
  return next // the new state
}


export function removeTiles(state: SimulatorState, ids: number[]): SimulatorState {
  // none of these ids exist: nothing to do
  if (!allTiles(state.board).some((t) => ids.includes(t.id))) return state
  const next = structuredClone(state) // copy before changing
  const selected = new Set(ids) // the ids to remove
  next.board.concrete = next.board.concrete.filter((t) => !selected.has(t.id)) // remove the walls
  // remove the robots from their groups
  next.board.polyominoes.forEach((p) => { p.tiles = p.tiles.filter((t) => !selected.has(t.id)) })
  reassemble(next) // regroup, since removing a robot can split a group
  return next // the new state
}
export function assignType(state: SimulatorState, ids: number[], typeId?: string): SimulatorState {
  // ignore a type that doesn't exist
  if (typeId !== undefined && !state.board.robotTypes?.some((t) => t.id === typeId)) return state
  // every chosen robot already has it: nothing to do
  if (!allTiles(state.board).some((t) => !t.isConcrete && ids.includes(t.id) && t.typeId !== typeId)) return state
  const next = structuredClone(state) // copy before changing
  const selected = new Set(ids) // the chosen ids
  for (const tile of allTiles(next.board)) { // every tile
    // set the type on chosen robots; walls are skipped
    if (!tile.isConcrete && selected.has(tile.id)) { tile.typeId = typeId }
  } // end of the tiles
  reassemble(next) // regroup under the new types
  return next // the new state
}
export function setTypes(state: SimulatorState, types: RobotType[], _rules?: StickingRule[]): SimulatorState {
  // whatever rules are passed in are ignored: each type sticks only to itself
  const rules: StickingRule[] = types.map((type) => [type.id, type.id])
  if (JSON.stringify(state.board.robotTypes ?? []) === JSON.stringify(types) // same types as before
    // and the same rules: nothing to do
    && JSON.stringify(state.board.stickingRules ?? []) === JSON.stringify(rules)) return state
  const next = structuredClone(state) // copy before changing
  next.board.robotTypes = structuredClone(types) // save the new types
  next.board.stickingRules = structuredClone(rules) // save the matching rules
  // regroup only if the rules changed, not for a rename or a new color
  if (JSON.stringify(state.board.stickingRules ?? []) !== JSON.stringify(rules)) reassemble(next)
  return next // the new state
}
export function resize(state: SimulatorState, cols: number, rows: number): SimulatorState {
  // the size must be whole numbers, at least 1
  if (![cols, rows].every((n) => Number.isInteger(n) && n >= 1)) throw new Error('Board dimensions must be whole numbers of at least 1.')
  if (cols === state.board.cols && rows === state.board.rows) return state // same size: nothing to do
  // would anything end up outside the new size?
  if (allTiles(state.board).some((t) => t.x >= cols || t.y >= rows)) {
    // refuse rather than delete it
    throw new Error('Remove the tiles outside the new dimensions before shrinking. Your board has been kept intact.')
  } // end of the check
  const next = structuredClone(state) // copy before changing
  next.board = { ...next.board, cols, rows } // set the new width and height
  return next // the new state
}
export function selectRegion(board: Board, start: { x: number; y: number }, end: { x: number; y: number }): number[] {
  // Ids of the tiles inside the dragged rectangle, whichever corner the drag started from.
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
  // a robot fill needs a type that exists (the screens don't call this function)
  if (tool === 'robot' && !state.board.robotTypes?.some((t) => t.id === typeId)) return state
  const positions = cells.map((index) => fromIndex(index, state.board.cols)) // cell numbers to x and y
  const next = structuredClone(state) // copy before changing
  // walls: keep the copy only if one was added
  if (tool === 'wall') return addConcretes(next.board, positions).length ? next : state
  const added = addTiles(next.board, positions) // add the robots
  if (!added.length) return state // nothing was free: keep the same state
  for (const tile of added) tile.typeId = typeId // give them the type
  activateGlues(next.board, next.glueFunction) // stick the ones that touch
  return next // the new state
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
  // the message for a refused paste
  const refused = 'Cannot paste here. The area is occupied or outside the board.'

  // add the walls first
  const addedWalls = addConcretes(next.board, walls.map((wall) => ({ x: wall.x, y: wall.y })))
  if (addedWalls.length !== walls.length) throw new Error(refused) // Prevents an incomplete paste from being saved

  // then the robots
  const addedRobots = addTiles(next.board, robots.map((robot) => ({ x: robot.x, y: robot.y })))
  // all or nothing: refuse if any robot didn't fit
  if (addedRobots.length !== robots.length) throw new Error(refused)

  // addTiles keeps the order it was given, so each added robot lines up with its original.
  addedRobots.forEach((robot, index) => { // pair each new robot with its original
    const original = robots[index] // the original robot
    if (!original) return // safety check
    robot.typeId = original.typeId // Keeps the original robot type
    robot.color = original.color // Keeps the original color
    robot.label = original.label // Keeps the original label
    robot.glues = [...original.glues] // Keeps the glue labels, so copies bond like the originals
  }) // end of the pairing

  activateGlues(next.board, next.glueFunction) // Bonds pasted robots that touch, as placing does
  return next // the new state
}


export function exportState(state: SimulatorState): string {
  const { board } = state // the board being saved
  // write the XML for every wall and robot
  return serializeConfiguration(board.cols, board.rows, allTiles(board).map((t) => {
    const type = board.robotTypes?.find((type) => type.id === t.typeId) // the robot's type, if any
    // its cell number, and its color from the type
    return { ...t, cell: t.y * board.cols + t.x, color: type?.color ?? t.color,
      // its label, and its group so it reloads stuck the same way
      label: type?.label ?? t.label, assembly: t.isConcrete ? undefined : t.polyId }
  // plus the board width, glue strengths, types and rules
  }), board.cols, state.glueFunction, board.robotTypes, board.stickingRules)
}

/** No-op edits must not evict meaningful actions from the bounded undo stack. */
export function recordHistory(history: SimulatorState[], current: SimulatorState, next: SimulatorState): SimulatorState[] {
  // keep at most 30 undo steps; a no-op edit adds none
  return next === current ? history : [...history.slice(-29), current]
}
