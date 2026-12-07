import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, Dispatch, PointerEvent, SetStateAction } from 'react'
import type { Direction } from './engine'
import type { RobotType } from './engine/types'
import { parseConfiguration } from './engine/xml'
import type { Configuration } from './engine/xml'
import { MAX_CELL, cellSizeFor, contentBounds } from './boardLayout'
import type { Bounds } from './boardLayout'



import {
  allTiles, assignType, colorName, exportState, initialState, loadState,
  moveSelectedTiles, moveState, place, pasteTiles, recordHistory, removeTiles, resize, selectCells,
  selectRegion, setTypes
} from './simulatorState'


import type { MoveMode, SimulatorState } from './simulatorState'
import PresetGallery from './PresetGallery'
import type { Preset } from './presets'
import { parseSequence } from './sequence'
import TypeAppearanceEditor from './TypeAppearanceEditor'
import { bondGap, bondStyle } from './bondStyle'
import './Simulator.css'

type Tool = 'robot' | 'wall' | 'erase' | 'select' | 'pan' // the editing tools in the side panel
/** Time between tilts while a sequence plays: slow enough to follow, fast enough for 45 tilts. */
const SEQUENCE_DELAY = 400 // 0.4 seconds

/** Black is kept for robots with no type, so a type can never look like one. */
const BLACK_IS_NO_TYPE = 'Black is for robots with no type, which never stick. Pick another color.'
// each arrow: direction, symbol, and its name for screen readers
const arrows: [Direction, string, string][] = [['N', '↑', 'up'], ['W', '←', 'left'], ['S', '↓', 'down'], ['E', '→', 'right']]
// arrow keys -> directions
const keys: Record<string, Direction> = { ArrowUp: 'N', ArrowLeft: 'W', ArrowDown: 'S', ArrowRight: 'E' }
// letter shortcuts for the tools
const toolKeys: Record<string, Tool> = { r: 'robot', w: 'wall', e: 'erase', v: 'select', h: 'pan' }
const MIN_ZOOM = 0.5 // the furthest you can zoom out: 50%
/** Below this many pixels per cell the wall hatch blurs, so walls turn solid and grid lines drop. */
const COMPACT_CELL = 12
/** Boards with more squares than this get a note that drawing and dragging may be slow. */
const LARGE_BOARD_CELLS = 40_000
/** Boards with more squares than this ask first, so a mistyped size cannot freeze the tab. */
const CONFIRM_BOARD_CELLS = 1_000_000

/** There is no size cap; only a board big enough to freeze the tab asks for confirmation first. */
function confirmLargeBoard(cols: number, rows: number): boolean {
  if (cols * rows <= CONFIRM_BOARD_CELLS) return true // small enough: no need to ask
  // otherwise ask before making a huge board
  return window.confirm(`A ${cols} × ${rows} board has ${(cols * rows).toLocaleString()} squares and may make this tab unresponsive. Continue?`)
}
export default function Simulator({ state, setState, history: sharedHistory, setHistory: setSharedHistory }: {
  state: SimulatorState
  setState: Dispatch<SetStateAction<SimulatorState>>
  /** Undo history held by the parent, so it survives leaving the page. Optional: kept locally otherwise. */
  history?: SimulatorState[]
  setHistory?: Dispatch<SetStateAction<SimulatorState[]>>
}) {
  const [tool, setTool] = useState<Tool>('robot') // the tool in use
  const [typeId, setTypeId] = useState('') // New robots have no type (black) until a type is picked
  const [selection, setSelection] = useState<number[]>([]) // ids of the selected robots and walls
  const [selectedCells, setSelectedCells] = useState<number[]>([]) // Stores highlighted board squares, including empty ones
  const [copiedTiles, setCopiedTiles] = useState<typeof tiles>([]) // Stores copies of selected robots and walls
  const [isPasting, setIsPasting] = useState(false) // Tracks whether the user is choosing where to paste
  const [isMoving, setIsMoving] = useState(false) // Tracks whether the user is choosing where to move selected tiles
  // Ids, not copies: a tilt during Move Mode moves the pieces, and the move should follow them.
  const [movingIds, setMovingIds] = useState<number[]>([]) // The robots and walls chosen for moving
  const [hover, setHover] = useState<null | { x: number; y: number }>(null) // Square under the pointer while placing
  // undo history kept here when the parent doesn't keep it
  const [localHistory, setLocalHistory] = useState<SimulatorState[]>([])
  const history = sharedHistory ?? localHistory // use the parent's history if it has one
  const setHistory = setSharedHistory ?? setLocalHistory // and its setter
  const [error, setError] = useState('') // the message shown under the board
  const [zoom, setZoom] = useState(1) // zoom level: 1 means the whole board fits
  const [moveMode, setMoveMode] = useState<MoveMode>('tilt') // All the way, or one step per press
  // the board area's size in pixels, measured below
  const [panelSize, setPanelSize] = useState({ width: 550, height: 520 })
  const pendingFit = useRef<Bounds | null>(null) // The area Fit is centring, until it has rendered
  const [shortcuts, setShortcuts] = useState(false) // is the keyboard shortcuts list open?
  // The sequence player: the tilts typed or loaded, how many have been played, and the
  // board as it was before the first one, so Start over can put it back.
  const [sequenceText, setSequenceText] = useState('') // the sequence as typed or loaded
  const [sequencePos, setSequencePos] = useState(0) // how many tilts have played
  const [playing, setPlaying] = useState(false) // is the sequence playing?
  const sequenceStart = useRef<SimulatorState | null>(null) // the board before the first tilt, for Start over
  const [library, setLibrary] = useState(false) // is the preset library open?
  const [width, setWidth] = useState(String(state.board.cols)) // the width box in the toolbar
  const [height, setHeight] = useState(String(state.board.rows)) // the height box
  const [newLabel, setNewLabel] = useState('') // name for a new type
  const [newColor, setNewColor] = useState('#3578d4') // color for a new type
  const panel = useRef<HTMLDivElement>(null) // the scrolling board area
  const grid = useRef<HTMLDivElement>(null) // the grid of squares
  const message = useRef<HTMLParagraphElement>(null) // the message line under the board
  const dialog = useRef<HTMLDialogElement>(null) // the preset library dialog
  // the Browse button, focused again after the library closes
  const libraryButton = useRef<HTMLButtonElement>(null)
  // an ongoing drag: selecting a rectangle or panning the view
  const drag = useRef<null | { start: { x: number; y: number }; base: number[]; baseCells: number[]; pan: boolean; clientX: number; clientY: number; left: number; top: number }>(null)
  // the dragged selection rectangle, drawn on the board
  const [region, setRegion] = useState<null | { x: number; y: number; width: number; height: number }>(null)
  const types = state.board.robotTypes ?? [] // the board's robot types
  // the type new robots get; undefined means no type
  const activeType = typeId === '' ? undefined : types.find((t) => t.id === typeId) ?? types[0]
  const tiles = allTiles(state.board) // every robot and wall
  // square number -> tile, for fast lookups
  const cells = new Map(tiles.map((tile) => [tile.y * state.board.cols + tile.x, tile]))
  const selected = new Set(selection) // selected ids, as a set
  const tilesToCopy = tiles.filter((tile) => selected.has(tile.id)) // Keeps only robots and walls that are selected
  const tilesToMove = tiles.filter((tile) => movingIds.includes(tile.id)) // Where those pieces are now
  const placing = isPasting || isMoving // Paste or Move Mode: the next board click places the group
  const highlightedCells = new Set(selectedCells) // NEW: Tracks highlighted board positions
  // pixels per square when the whole board fits
  const baseSize = cellSizeFor(state.board.cols, state.board.rows, panelSize.width, panelSize.height)
  const cellSize = baseSize * zoom // pixels per square at the current zoom
  // Zoom in far enough to edit any board: at least 4x, or until cells reach their full size.
  const maxZoom = baseSize > 0 ? Math.max(4, MAX_CELL / baseSize) : 4
  // big boards get a note that editing may be slow
  const largeBoard = state.board.cols * state.board.rows > LARGE_BOARD_CELLS
  const gap = bondGap(cellSize) // the gap that shows bonds between stuck robots
  /** Whether the robot at (x, y) is bonded to a robot one square away: same group means stuck together. */
  const bondedTo = (x: number, y: number, dx: number, dy: number, polyId: number) => {
    const nx = x + dx, ny = y + dy // the neighbouring square
    // off the board: not bonded
    if (nx < 0 || ny < 0 || nx >= state.board.cols || ny >= state.board.rows) return false
    const other = cells.get(ny * state.board.cols + nx) // the tile there, if any
    // bonded if it is a robot in the same group
    return other !== undefined && !other.isConcrete && other.polyId === polyId
  }

  // Every change to the board goes through here: it records an undo step and shows any error.
  function edit(action: (current: SimulatorState) => SimulatorState) {
    try { // try the change
      const next = action(state) // the board after the change
      if (next === state) { setError(''); return } // nothing changed: no undo step
      setHistory((items) => recordHistory(items, state, next)) // save the old board for undo
      setState(next) // show the new board
      setError('') // clear any old message
    // show why the change was refused
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update the board.') }
  }
  function undo() {
    const previous = history.at(-1) // the last saved board
    if (!previous) return // nothing to undo
    setState(previous) // go back to it
    // put its size back in the size boxes
    setWidth(String(previous.board.cols)); setHeight(String(previous.board.rows))
    setHistory((items) => items.slice(0, -1)) // Removes the last history entry
    setSelection([]) // Clears selected robots and walls
    setSelectedCells([]) // Clears highlighted board squares
    setError('') // Clears error messages
  }
  let sequence: Direction[] = [] // the parsed sequence
  let sequenceError = '' // why it couldn't be read, if so
  // read the typed sequence; a typo shows a message instead of playing
  try { sequence = parseSequence(sequenceText) } catch (e) { sequenceError = e instanceof Error ? e.message : 'Not a sequence.' }

  /** Replaces the sequence and rewinds the player, as typing or loading a board does. */
  function setSequence(text: string) {
    setSequenceText(text) // the new text
    setSequencePos(0) // rewind to the start
    setPlaying(false) // stop playing
    sequenceStart.current = null // forget the old starting board
  }
  /**
   * Plays the next tilt. Sequences are always full tilts, as in the papers and the desktop
   * app, even while Single step is on. Each tilt is an ordinary command, so Undo still works.
   */
  function stepSequence() {
    // stop at the end, or if the sequence has a typo
    if (sequenceError || sequencePos >= sequence.length) { setPlaying(false); return }
    if (sequencePos === 0) sequenceStart.current = state // remember the board before the first tilt
    edit((current) => moveState(current, sequence[sequencePos], 'tilt')) // play the next tilt as a full tilt
    setSelectedCells([]) // clear highlighted squares
    setSequencePos(sequencePos + 1) // move on to the next letter
  }
  /** Puts back the board from before the first tilt, as one undoable change. */
  function startSequenceOver() {
    setPlaying(false) // stop playing
    const start = sequenceStart.current // the board from before the first tilt
    if (start) edit(() => start) // put it back, as one undo step
    sequenceStart.current = null // forget it
    setSequencePos(0) // rewind
  }
  // While playing, one tilt every SEQUENCE_DELAY ms. Each tilt changes the board and the
  // position, which schedules the next one with the current board; reaching the end stops
  // the player. Hover and other re-renders do not restart the timer, so moving the mouse
  // over the board never stalls playback.
  useEffect(() => {
    if (!playing) return // only while playing
    const timer = setTimeout(stepSequence, SEQUENCE_DELAY) // play the next tilt after the delay
    return () => clearTimeout(timer) // cancel it if anything changes first
  }, [playing, sequencePos, state]) // eslint-disable-line react-hooks/exhaustive-deps

  function move(direction: Direction) {
    edit((current) => moveState(current, direction, moveMode)) // Moves the robots all the way, or one step
    setSelectedCells([]) // Squares are positions, so they no longer match the robots that moved
  }

  // Buttons and keyboard shortcuts both switch tools here, so leaving Select
  // always clears the selection the same way.
  function chooseTool(name: Tool) {
    if (name !== 'select') {
      setSelectedCells([]) // Removes the highlighted squares
      setSelection([]) // Clears selected robots and walls
    }
    endPlacing() // Switching tools cancels Paste Mode and Move Mode
    setError('') // An old message would otherwise outlive what it was about
    setTool(name) // then switch
  }

  function clearSelection() {
    setSelection([]) // Clears selected robots and walls
    setSelectedCells([]) // Clears highlighted squares
  }

  // Leaves Paste or Move Mode, so board clicks go back to the current tool.
  function endPlacing() {
    setIsPasting(false) // leave Paste Mode
    setIsMoving(false) // leave Move Mode
    setMovingIds([]) // forget what was being moved
    setHover(null) // remove the preview
  }

  // The Paste button and Ctrl/Cmd+V both start here; pasting happens in the Select panel.
  function startPasting() {
    if (copiedTiles.length === 0) return // nothing copied
    clearSelection() // Removes the selection outlines so the preview reads clearly
    setMovingIds([]) // not moving anything
    setIsMoving(false) // leave Move Mode
    setTool('select') // pasting happens with the Select tool
    setIsPasting(true) // enter Paste Mode
  }

  function startMoving() {
    if (tilesToCopy.length === 0) return // nothing selected
    setMovingIds(tilesToCopy.map((tile) => tile.id)) // remember which pieces to move
    setIsPasting(false) // leave Paste Mode
    setHover(null) // no preview yet
    setIsMoving(true) // enter Move Mode
  }

  
  function movingOrigin() {
    if (tilesToMove.length === 0) return null // Stops if no tiles were selected for moving

    return {
      x: Math.min(...tilesToMove.map((tile) => tile.x)), // Finds the leftmost selected tile
      y: Math.min(...tilesToMove.map((tile) => tile.y)) // Finds the highest selected tile
    }
  }

  
  function getMovePositions(x: number, y: number) {
    const origin = movingOrigin() // Finds the original top-left position

    if (!origin) return [] // Stops if no tiles were selected

    return tilesToMove.map((tile) => ({
      ...tile, // Keeps the tile's existing properties
      x: x + (tile.x - origin.x), // Calculates the new column
      y: y + (tile.y - origin.y) // Calculates the new row
    }))
  }

  
  function canMoveAt(x: number, y: number) {
    const positions = getMovePositions(x, y) // Calculates where the selected tiles would move

    if (positions.length === 0) return false // Stops if nothing is selected

    return positions.every((tile) => {
      const insideBoard =
        tile.x >= 0 && tile.x < state.board.cols && // Checks the left and right boundaries
        tile.y >= 0 && tile.y < state.board.rows // Checks the top and bottom boundaries

      const existingTile = cells.get(tile.y * state.board.cols + tile.x) // Finds any tile at the destination
      const spaceAvailable = !existingTile || tilesToMove.some((moving) => moving.id === existingTile.id) // Allows empty squares or squares occupied by the moving group

      return insideBoard && spaceAvailable // Every destination square must be valid
    })
  }




  function copiedOrigin() {
    if (copiedTiles.length === 0) return null // Stops when nothing has been copied

    return {
      x: Math.min(...copiedTiles.map((tile) => tile.x)), // Finds the leftmost copied tile
      y: Math.min(...copiedTiles.map((tile) => tile.y)) // Finds the topmost copied tile
    }
  }


  
  function getPastePositions(x: number, y: number) {
    const origin = copiedOrigin() // Finds the copied group's original starting position

    if (!origin) return [] // Stops if nothing has been copied

    return copiedTiles.map((tile) => ({
      ...tile, // Keeps the robot or wall's original properties
      x: x + (tile.x - origin.x), // Calculates its new column
      y: y + (tile.y - origin.y) // Calculates its new row
    }))
  }

  
  function canPasteAt(x: number, y: number) {
    const positions = getPastePositions(x, y) // Calculates the destination squares

    if (positions.length === 0) return false // Nothing copied

    return positions.every((tile) => {
      const insideBoard =
        tile.x >= 0 && tile.x < state.board.cols && // Checks horizontal boundaries
        tile.y >= 0 && tile.y < state.board.rows // Checks vertical boundaries

      const squareIsEmpty =
        !cells.has(tile.y * state.board.cols + tile.x) // Checks for existing tiles

      return insideBoard && squareIsEmpty // Every destination must be valid
    })
  }


  
  function copySelection() {
    if (tilesToCopy.length === 0) return // Stops if nothing is selected

    setCopiedTiles(
      structuredClone(tilesToCopy) // Saves independent copies of the selected robots and walls
    )

    setError('') // Clears previous error messages
  }



  function load(config: Configuration, preset?: Preset) {
    let next: SimulatorState // the loaded board
    // read the file into a board, or show why it can't be loaded
    try { next = loadState(config) } catch (e) { setError(e instanceof Error ? e.message : 'Could not load that board.'); return }
    edit(() => next) // show it, as one undo step
    // Pieces outside the board, or on a square another piece already holds, cannot be placed.
    // count the pieces that couldn't be placed
    const skipped = (config.skipped ?? 0) + config.tiles.length - allTiles(next.board).length
    // and say so under the board
    if (skipped > 0) setError(`Loaded, but ${skipped} ${skipped === 1 ? 'piece was' : 'pieces were'} skipped: outside the board or on a square that was already filled.`)
    setTypeId('') // Back to No type, so a loaded board never makes new robots sticky by surprise
    setSequence(preset?.sequence ?? '') // A preset's own tilt sequence, ready to play
    setSelection([]) // Clears selected robots and walls
    setSelectedCells([]) // Clears highlighted board squares
    setWidth(String(config.cols)) // the size boxes show the new width
    setHeight(String(config.rows)) // and height
    fit(next.board) // zoom to what's on the board
    setLibrary(false) // close the library
  }
  /**
   * Zooms to the walls and robots (see contentBounds) and scrolls them into the middle.
   * It never zooms out past the whole-board view, so a board that is mostly full looks
   * the same as before. The scroll waits for the new square size to render.
   */
  function fit(board = state.board) {
    const box = contentBounds(board) // the area with walls and robots
    // square size when the whole board fits
    const whole = cellSizeFor(board.cols, board.rows, panelSize.width, panelSize.height)
    // square size when just that area fits
    const content = cellSizeFor(box.cols, box.rows, panelSize.width, panelSize.height)
    // zoom in to the area, never out past the whole board
    setZoom(whole > 0 ? Math.max(1, content / whole) : 1)
    pendingFit.current = box // centre it once the new size has rendered
    // start from the top-left corner
    if (panel.current) { panel.current.scrollLeft = 0; panel.current.scrollTop = 0 }
  }
  // After Fit, centre the fitted area once the squares have their new size.
  useEffect(() => {
    const box = pendingFit.current // the area waiting to be centred
    if (!box || !panel.current || !grid.current) return // nothing waiting, or not drawn yet
    pendingFit.current = null // only centre it once
    // the scroll area and where the grid sits in it
    const view = panel.current, outer = view.getBoundingClientRect(), inner = grid.current.getBoundingClientRect()
    // where the grid starts inside the scroll area
    const left = inner.left - outer.left + view.scrollLeft, top = inner.top - outer.top + view.scrollTop
    // scroll so the area is centred across
    view.scrollLeft = Math.max(0, left + box.x * cellSize - (view.clientWidth - box.cols * cellSize) / 2)
    // and down
    view.scrollTop = Math.max(0, top + box.y * cellSize - (view.clientHeight - box.rows * cellSize) / 2)
  }, [cellSize, state])
  // zoom, kept between 50% and the maximum
  function changeZoom(value: number) { setZoom(Math.max(MIN_ZOOM, Math.min(maxZoom, value))) }
  function updateType(type: RobotType) {
    // a type can't be black, which means no type
    if (colorName(type.color) === 'Black') { setError(BLACK_IS_NO_TYPE); return }
    // save the changed type
    edit((current) => setTypes(current, types.map((t) => t.id === type.id ? type : t), current.board.stickingRules ?? []))
  }
  function cellAt(event: PointerEvent): { x: number; y: number } {
    const rect = grid.current!.getBoundingClientRect() // where the grid is on screen
    // the square under the pointer, kept on the board
    return { x: Math.max(0, Math.min(state.board.cols - 1, Math.floor((event.clientX - rect.left) / cellSize))),
      y: Math.max(0, Math.min(state.board.rows - 1, Math.floor((event.clientY - rect.top) / cellSize))) }
  }
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    
  if (isPasting || isMoving) return // Prevents dragging while Paste Mode or Move Mode is active
    if (event.button !== 0 && event.button !== 1) return // only the left or middle mouse button
    const pan = tool === 'pan' || event.button === 1 // the Pan tool, or the middle button, pans
    if (!pan && tool !== 'select') return // only Select and Pan drag
    event.preventDefault() // stop the browser's own drag behaviour
    event.currentTarget.setPointerCapture(event.pointerId) // keep getting pointer events while dragging
    // Shift keeps what was selected when the drag began; the rectangle is added to that.
    drag.current = { start: cellAt(event), base: event.shiftKey ? selection : [], baseCells: event.shiftKey ? selectedCells : [], pan,
      clientX: event.clientX, clientY: event.clientY, left: panel.current!.scrollLeft, top: panel.current!.scrollTop }

    if (!pan) { // selecting, not panning:
      const start = drag.current.start // Gets the square where the mouse was pressed
      // select the robot or wall under the pointer
      setSelection([...new Set([...drag.current.base, ...selectRegion(state.board, start, start)])])
      // highlight that square
      setSelectedCells([...new Set([...drag.current.baseCells, ...selectCells(state.board, start, start)])])
    }
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (placing) { setHover(cellAt(event)); return } // The preview follows the pointer
    const current = drag.current // the drag in progress
    if (!current) return // no drag: nothing to do
    if (current.pan) { // panning:
      // scroll across with the pointer
      panel.current!.scrollLeft = current.left - event.clientX + current.clientX
      panel.current!.scrollTop = current.top - event.clientY + current.clientY // and up and down
    } else { // selecting:
      const end = cellAt(event) // Gets the square currently under the mouse
      setRegion({
        x: Math.min(end.x, current.start.x), // Left edge
        y: Math.min(end.y, current.start.y), // Top edge
        width: Math.abs(end.x - current.start.x) + 1, // Rectangle width
        height: Math.abs(end.y - current.start.y) + 1 // Rectangle height
      })
      // Both start again from the snapshot, so dragging back in shrinks the selection.
      setSelection([...new Set([...current.base, ...selectRegion(state.board, current.start, end)])])
      setSelectedCells([...new Set([...current.baseCells, ...selectCells(state.board, current.start, end)])])
    }
  }


  function clickCell(x: number, y: number, shift = false) {


    if (isMoving) { // Checks whether Move Mode is active
    if (!canMoveAt(x, y)) { // Checks whether the selected tiles fit at the destination
      setError('Cannot move here. The area is occupied or outside the board.') // Shows why the move is invalid
      return // Stops the move without changing the board
    }

    
    edit((current) => moveSelectedTiles(
      current, // Uses the current simulator state
      tilesToMove.map((tile) => tile.id), // Gets the IDs of the selected robots and walls
      getMovePositions(x, y) // Calculates their new positions
    ))

    endPlacing() // Exits Move Mode after moving
    clearSelection() // Clears the selected robots, walls and highlighted squares
    return // Stops clickCell from running the normal selection logic
  }

    if (isPasting) {
      if (!canPasteAt(x, y)) { // Checks whether the copied group fits
        setError('Cannot paste here. The area is occupied or outside the board.') // Explains why pasting failed
        return // Stops an invalid paste
      }
      edit((current) => pasteTiles(current, getPastePositions(x, y))) // Places copied tiles at the clicked position
      endPlacing() // Exits Paste Mode after placing the tiles
      return
    }


    if (tool === 'pan') return // the Pan tool doesn't edit
    if (tool === 'select') { // Select: pick the piece under the pointer
      const tile = cells.get(y * state.board.cols + x) // what is on this square
      // an empty square clears the selection, unless Shift is held
      if (!tile) { if (!shift) setSelection([]); return }
      // Shift adds or removes this piece; otherwise select just this one
      setSelection(shift ? selection.includes(tile.id) ? selection.filter((id) => id !== tile.id) : [...selection, tile.id] : [tile.id])
    // any other tool edits the board: place or erase
    } else edit((current) => place(current, x, y, tool, activeType?.id ?? ''))
  }

  useEffect(() => {
    const observer = new ResizeObserver(() => { // re-measure whenever the board area changes size
      if (!panel.current || !grid.current || !message.current) return // wait until everything is on the page
      const panelStyle = getComputedStyle(panel.current) // styles of the board area
      const gridStyle = getComputedStyle(grid.current) // styles of the grid
      const messageStyle = getComputedStyle(message.current) // styles of the message line
      // adds up the given CSS sizes in pixels
      const px = (style: CSSStyleDeclaration, ...names: string[]) => names.reduce((sum, name) => sum + (parseFloat(style.getPropertyValue(name)) || 0), 0)
      // Size from the panel's outer box, which scrollbars do not change. Sizing from the
      // space inside the scrollbars made zooming jitter: a scrollbar appeared, the squares
      // shrank to fit, the scrollbar went away, the squares grew back, and so on.
      const outer = panel.current.getBoundingClientRect() // the panel's outer size
      const inner = {
        width: outer.width - px(panelStyle, 'padding-left', 'padding-right', 'border-left-width', 'border-right-width'),
        height: outer.height - px(panelStyle, 'padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width'),
      }
      // Reserve the grid border and the message's full height, margins and flex gap.
      setPanelSize({ // save the space the squares can use
        width: Math.max(0, inner.width - px(gridStyle, 'border-left-width', 'border-right-width')),
        height: Math.max(0, inner.height - message.current.getBoundingClientRect().height
          - px(messageStyle, 'margin-top', 'margin-bottom') - px(panelStyle, 'row-gap')
          - px(gridStyle, 'border-top-width', 'border-bottom-width')),
      })
    })
    // Watch the outer box only, so a scrollbar coming or going does not resize the board.
    if (panel.current) observer.observe(panel.current, { box: 'border-box' })
    return () => observer.disconnect() // stop watching when the page closes
  }, [])
  useEffect(() => {
    if (library) dialog.current?.showModal() // open the library as a dialog
    // close it and put focus back on Browse
    else if (dialog.current?.open) { dialog.current.close(); libraryButton.current?.focus() }
  }, [library])
  // Reattach with current state so shortcuts and clicks use the same transition path.
  useEffect(() => {
    const handle = (event: KeyboardEvent) => { // runs on every key press
      const target = event.target as HTMLElement // where the key was pressed
      // typing in a text box?
      const inField = target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)
      // Ctrl/Cmd+C copies the selected pieces and Ctrl/Cmd+V starts pasting them. Typing in a
      // field, or copying text selected on the page, is left to the browser.
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !library && !inField && !window.getSelection()?.toString()) {
        const key = event.key.toLowerCase() // the letter pressed
        // Ctrl/Cmd+C: copy the selection
        if (key === 'c' && tilesToCopy.length) { event.preventDefault(); copySelection(); return }
        // Ctrl/Cmd+V: start pasting
        if (key === 'v' && copiedTiles.length) { event.preventDefault(); startPasting(); return }
      }
      // leave other keys alone while typing or in the library
      if (library || event.ctrlKey || event.metaKey || event.altKey || inField) return
      // arrow keys tilt the board
      if (keys[event.key]) { event.preventDefault(); move(keys[event.key]); return }
      // letter keys pick a tool
      if (toolKeys[event.key.toLowerCase()]) { event.preventDefault(); chooseTool(toolKeys[event.key.toLowerCase()]); return }
      if (event.key === '?') setShortcuts((value) => !value) // ? shows or hides the shortcuts
      if (event.key === 'Escape') { // Escape cancels:
        clearSelection() // Clears selected robots, walls, and highlighted squares
        endPlacing() // Cancels Paste Mode and Move Mode
        setError('') // Cancelling also dismisses a "Cannot paste/move here" message
      }
      // Delete or Backspace removes the selection
      if ((event.key === 'Delete' || event.key === 'Backspace') && selection.length) {
        // remove it, then clear the selection
        event.preventDefault(); edit((current) => removeTiles(current, selection)); clearSelection()
      }
    }
    window.addEventListener('keydown', handle) // listen for key presses
    return () => window.removeEventListener('keydown', handle) // stop listening before the next render
  })

  // Where the group would land if the square under the pointer were clicked, and whether it fits.
  const previewPositions = placing && hover ? (isMoving ? getMovePositions(hover.x, hover.y) : getPastePositions(hover.x, hover.y)) : []
  // and whether it fits there
  const previewFits = placing && hover !== null && (isMoving ? canMoveAt(hover.x, hover.y) : canPasteAt(hover.x, hover.y))
  const previewCells = new Set(previewPositions // the squares the preview covers
    // only squares on the board
    .filter((tile) => tile.x >= 0 && tile.y >= 0 && tile.x < state.board.cols && tile.y < state.board.rows)
    .map((tile) => tile.y * state.board.cols + tile.x)) // as square numbers

  return <div className="simulator-page simulator-editor">
    <div className="simulator-layout">
      {/* Left side: the tool panels */}
      <aside className="simulator-controls">
        {/* Tools: robot, wall, erase, select and pan, plus Select's actions */}
        <section className="control-panel">
          <h2>Tools</h2>
          <div className="control-row">{(['robot', 'wall', 'erase', 'select', 'pan'] as Tool[]).map((name) => <button type="button" key={name}
            aria-pressed={tool === name} className={tool === name ? 'active-tool' : ''} onClick={() => chooseTool(name)}>{name}</button>)}</div>
          {tool === 'select' && <>
            {/* Same two-line slot in every mode, so switching modes never moves the panels below. */}
            <p className="control-hint">{isPasting ? 'Click a square to paste the group. Esc cancels.'
              : isMoving ? 'Click a square to move the group. Esc cancels.'
              : 'Drag a rectangle. Shift adds to selection.'}</p>
            {/* Counts get a short line of their own, so no number is long enough to wrap and move what is below. */}
            <p className="control-hint">{selection.length} selected</p>
            <div className="control-row">
              
              <button
                type="button"
                disabled={!selection.length} // Disables Copy when no tiles are selected
                onClick={copySelection} // Saves the selected robots and walls
              >
                Copy
              </button>

              
              <button
                type="button"
                className={isPasting ? 'active-tool' : ''} // Highlights Paste while Paste Mode is active
                disabled={copiedTiles.length === 0} // Disables Paste until something has been copied
                onClick={startPasting} // Activates Paste Mode
              >
                Paste
              </button> 

              
              <button
                type="button" // Makes this a regular button
                className={isMoving ? 'active-tool' : ''} // Highlights Move Mode when active
                disabled={selection.length === 0} // Requires at least one selected robot or wall
                onClick={startMoving} // Activates Move Mode
              >
                Move
              </button>



              <button disabled={!selection.length} onClick={() => { edit((s) => removeTiles(s, selection)); clearSelection() }}>Delete selected</button>
              <button disabled={!tilesToCopy.some((tile) => !tile.isConcrete)} title="Give the selected robots the placement type (walls have no type)" onClick={() => edit((s) => assignType(s, selection, activeType?.id))}>Apply type</button>
              <button disabled={!selection.length && !selectedCells.length} onClick={clearSelection}>Deselect</button></div>
          </>}
          {tool === 'pan' && <p className="control-hint">Drag the board to pan. Zoom in for more room.</p>}
        </section>
        {/* Robot types: pick a type for new robots, edit one, or add one */}
        <section className="control-panel">
          <h2>Robot types</h2>
          <label className="field-label">Placement type<select aria-label="Placement type" value={activeType?.id ?? ''} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">No type (moves separately)</option>
            {types.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
          </select></label>
          <p className="control-hint">Only same types stick. Black robots have no type.</p>
          {activeType && <details className="type-editor"><summary>Edit type</summary>
            <TypeAppearanceEditor key={`${activeType.id}:${activeType.label}:${activeType.color}`} type={activeType} onCommit={updateType} />
          </details>}
          <details><summary>Add a type</summary><form className="type-form" onSubmit={(e) => {
            e.preventDefault()
            const label = newLabel.trim()
            if (!label) { setError('Enter a label for the new type.'); return }
            if (types.some((t) => t.label.toLowerCase() === label.toLowerCase())) { setError('Choose a different type label.'); return }
            if (colorName(newColor) === 'Black') { setError(BLACK_IS_NO_TYPE); return }
            const id = crypto.randomUUID()
            edit((s) => setTypes(s, [...types, { id, label, color: newColor }], s.board.stickingRules ?? []))
            setTypeId(id); setNewLabel('')
          }}>
            <label className="field-label">Label<input aria-label="New type label" required maxLength={60} value={newLabel} onChange={(e) => { setNewLabel(e.target.value); setError('') }} /></label>
            <label className="field-label">Color<input aria-label="New type color" type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} /></label>
            <button type="submit">Add type</button>
          </form></details>
        </section>
        {/* Configurations: browse the presets, import a file, export this board */}
        <section className="control-panel">
          <h2>Configurations</h2>
          {/* One row: the full names live in each control's label and tooltip. */}
          <div className="control-row config-row"><button ref={libraryButton} title="Browse the bundled configurations" onClick={() => setLibrary(true)}>Browse</button>
            <label className="import-button" title="Import a board from an XML file">Import<input type="file" accept=".xml" className="file-input" aria-label="Import XML"
            onChange={async (e) => {
              const file = e.target.files?.[0]; e.target.value = ''
              if (!file) return
              try {
                const config = parseConfiguration(await file.text())
                if (confirmLargeBoard(config.cols, config.rows)) load(config)
              } catch (e) { setError(e instanceof Error ? e.message : 'Could not read that file.') }
            }} /></label>
            <button className="import-button" aria-label="Export XML" title="Export this board as XML. Robot types are saved for this web simulator; desktop tools may ignore them." onClick={() => {
              const url = URL.createObjectURL(new Blob([exportState(state)], { type: 'application/xml' }))
              const link = document.createElement('a'); link.href = url; link.download = 'tumbletiles-board.xml'; link.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            }}>Export</button></div>
        </section>
        {/* Clear board, which asks first */}
        <div className="control-danger">
          <button onClick={() => {
            edit((s) => ({
              ...initialState(),
              board: { ...s.board, polyominoes: [], concrete: [] }
            })) // Clears the board while keeping its dimensions and settings

            setSelection([]) // Clears selected robots and walls
            setSelectedCells([]) // Clears highlighted squares
          }}>
            Clear board
          </button>
        </div>

      </aside>
      <main className="simulator-stage">
        <p className="narrow-note">This screen is narrow for a board. The board scrolls inside its panel; a wider screen is easier. The tutorial reads well at this size.</p>
        {/* One toolbar for the view and the board size, so the sidebar fits on one screen. */}
        {/* Toolbar above the board: zoom, fit, undo, Single step and resize */}
        <div className="view-controls control-row" aria-label="Board view">
          <div className="toolbar-group" role="group" aria-label="Zoom">
            <button aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => changeZoom(zoom / 1.25)}>−</button>
            <span aria-live="polite">{Math.round(zoom * 100)}%</span>
            <button aria-label="Zoom in" disabled={zoom >= maxZoom} onClick={() => changeZoom(zoom * 1.25)}>+</button>
          </div>
          <button title="Zoom to the walls and robots" onClick={() => fit()}>Fit board</button>
          <button disabled={!history.length} onClick={undo}>Undo</button>
          {/* On: each arrow moves robots one step, a single step of the tilt model, and robots
              that touch stick after each one. Off: they slide all the way. */}
          <button type="button" aria-pressed={moveMode === 'step'} className={moveMode === 'step' ? 'active-tool' : ''}
            title={moveMode === 'step' ? 'Arrows move robots one step. Click to slide them all the way.' : 'Arrows slide robots all the way. Click to move them one step at a time.'}
            onClick={() => setMoveMode(moveMode === 'step' ? 'tilt' : 'step')}>Single step</button>
          <form className="toolbar-group board-size" aria-label="Board size" onSubmit={(e) => {
            e.preventDefault() // Prevents the page from refreshing
            const newWidth = Number(width) // Gets the requested width
            const newHeight = Number(height) // Gets the requested height
            if (!confirmLargeBoard(newWidth, newHeight)) return
            try {
              const next = resize(state, newWidth, newHeight) // Validates and resizes the board
              if (next !== state) {
                edit(() => next) // Saves the resize in undo history
                setSelection([]) // Clears selected robots and walls
                setSelectedCells([]) // Clears highlighted squares
              }
            } catch (error) {
              setError(error instanceof Error ? error.message : 'Could not resize the board.')
            }
          }}>
            <input aria-label="Width" type="number" min="1" required value={width} onChange={(e) => { setWidth(e.target.value); setError('') }} />
            <span aria-hidden="true">×</span>
            <input aria-label="Height" type="number" min="1" required value={height} onChange={(e) => { setHeight(e.target.value); setError('') }} />
            <button type="submit">Resize</button>
          </form>
        </div>
        {/* The board panel plus the arrow pad, which floats in its bottom-right corner. */}
        {/* The board itself, with the arrow pad in its corner */}
        <div className="board-frame">
          <div ref={panel} className={`board-panel editor-board-panel ${tool === 'pan' ? 'pan-tool' : ''}`}>
          <div ref={grid} className={`board-grid editor-grid ${cellSize < COMPACT_CELL ? 'compact' : ''}`} aria-label="Simulation board" role="group"
            onPointerDown={pointerDown} onPointerMove={pointerMove}
            onPointerUp={() => { drag.current = null; setRegion(null) }} onPointerCancel={() => { drag.current = null; setRegion(null) }}
            onPointerLeave={() => setHover(null)}
            style={{ '--cell': `${cellSize}px`, gridTemplateColumns: `repeat(${state.board.cols}, ${cellSize}px)`, gridTemplateRows: `repeat(${state.board.rows}, ${cellSize}px)` } as CSSProperties}>
            {Array.from({ length: state.board.cols * state.board.rows }, (_, index) => {
              const x = index % state.board.cols, y = Math.floor(index / state.board.cols)
              const tile = cells.get(index)
              const type = types.find((t) => t.id === tile?.typeId)
              const label = tile?.isConcrete ? 'wall' : tile ? type?.label ?? tile.label ?? 'robot' : 'empty'
              return <div key={index} role="button" tabIndex={0} aria-label={`Column ${x + 1}, row ${y + 1}: ${label}`}
                aria-pressed={tile ? selected.has(tile.id) : false}
                title={label === 'empty' ? undefined : label}
                className={`board-cell ${tile ? tile.isConcrete ? 'wall' : 'robot' : ''} ${
                  (tile && selected.has(tile.id)) || highlightedCells.has(index)
                    ? 'selected-cell' // Highlights selected robots, walls, AND empty squares
                    : ''
                } ${previewCells.has(index) ? previewFits ? 'preview-cell' : 'preview-cell preview-blocked' : ''}`}
                onFocus={() => { if (placing) setHover({ x, y }) }} // Keyboard users get the same preview
                // Selected and preview squares keep their own rings; every other robot shows its bonds.
                style={tile && !tile.isConcrete ? (selected.has(tile.id) || previewCells.has(index)
                  ? { backgroundColor: type?.color ?? tile.color ?? 'var(--color-robot)' }
                  : bondStyle(type?.color ?? tile.color ?? 'var(--color-robot)', {
                    n: bondedTo(x, y, 0, -1, tile.polyId), e: bondedTo(x, y, 1, 0, tile.polyId),
                    s: bondedTo(x, y, 0, 1, tile.polyId), w: bondedTo(x, y, -1, 0, tile.polyId),
                  }, gap)) : undefined}
                
                onClick={() => {             
                  if (tool !== 'select' || isPasting || isMoving) clickCell(x, y) // Allows board clicks during Paste Mode or Move Mode
                }}

                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); clickCell(x, y, e.shiftKey) }
                }} />
            })}
            {region && <div className="selection-region" style={{ left: region.x * cellSize, top: region.y * cellSize, width: region.width * cellSize, height: region.height * cellSize }} />}
          </div>
          <p ref={message} className="board-message board-message-empty">{largeBoard ? 'Large board: drawing and dragging may be slow.'
            : !tiles.length ? 'Empty board. Pick a tool and click a square, or load a configuration.' : ''}</p>
        </div>
          <div className="arrow-pad board-arrows" role="group" aria-label="Tilt">{arrows.map(([direction, glyph, name]) => <button type="button" key={direction}
            title={`Move all robots ${name}${moveMode === 'step' ? ' one step' : ''} (${glyph})`} aria-label={`Move all robots ${name}`} onClick={() => move(direction)}>{glyph}</button>)}</div>
        </div>
        {error && <p className="board-error" role="alert">{error}</p>}
        {/* Status bar: tool, size and counts under the board */}
        <div className="status-bar" aria-live="polite">
          <span><b>Tool</b> {tool}</span><span><b>Board</b> {state.board.cols} × {state.board.rows}</span>
          <span><b>Robots</b> {tiles.length - state.board.concrete.length}</span><span><b>Walls</b> {state.board.concrete.length}</span>
          <span><b>Groups</b> {state.board.polyominoes.length}</span><span><b>Commands</b> {state.commands}</span><span><b>Last</b> {arrows.find(([d]) => d === state.lastCommand)?.[2] ?? '—'}</span>
        </div>
        {/* Plays a tilt sequence: typed, pasted from a paper, or one that came with a preset. */}
        {/* Sequence player: type or load a tilt sequence and play it */}
        <div className="sequence-row">
          <form className="sequence-player" aria-label="Sequence player" onSubmit={(e) => {
            e.preventDefault()
            if (sequenceError) { setError(sequenceError); return }
            setPlaying(!playing)
          }}>
            <input aria-label="Tilt sequence" placeholder="Tilts, e.g. NESW" spellCheck={false} value={sequenceText}
              title="Letters N, E, S and W. Each one is a full tilt, even with Single step on."
              onChange={(e) => { setSequence(e.target.value); setError('') }} />
            <button type="submit" disabled={!sequence.length || (!playing && sequencePos >= sequence.length)}>{playing ? 'Pause' : 'Play'}</button>
            <button type="button" disabled={playing || !sequence.length || sequencePos >= sequence.length}
              onClick={() => { if (sequenceError) setError(sequenceError); else stepSequence() }}>Step</button>
            <button type="button" disabled={sequencePos === 0} onClick={startSequenceOver}>Start over</button>
            <span className="sequence-progress" aria-live="polite">{sequence.length > 0 && !sequenceError
              ? sequencePos < sequence.length ? `${sequencePos}/${sequence.length} next ${sequence[sequencePos]}` : `${sequence.length}/${sequence.length} done` : ''}</span>
          </form>
        <button className="shortcuts-toggle" onClick={() => setShortcuts(!shortcuts)}>{shortcuts ? 'Hide shortcuts' : 'Keyboard shortcuts (?)'}</button>
        </div>
        {shortcuts && <dl className="shortcuts"><dt>↑ ← ↓ →</dt><dd>Move every robot</dd><dt>R / W / E</dt><dd>Robot / wall / erase</dd>
          <dt>V / H</dt><dd>Select / pan</dd><dt>Delete</dt><dd>Delete selected</dd><dt>Escape</dt><dd>Deselect</dd><dt>?</dt><dd>Hide this list</dd></dl>}
      </main>
    </div>
    {/* The preset library, opened with Browse */}
    <dialog ref={dialog} className="configuration-dialog" aria-labelledby="library-heading" onCancel={() => setLibrary(false)}>
      <div className="library-heading"><h2 id="library-heading">Configurations</h2><button onClick={() => setLibrary(false)}>Close library</button></div>
      {library && <PresetGallery onLoad={load} />}
    </dialog>
  </div>
}
