// Editor React layer. App supplies SimulatorState and optionally undo history. This component
// converts user input into simulatorState.ts transitions, then renders the board, tools and status
// using Simulator.css and shared App.css rules.

import { useEffect, useRef, useState } from 'react' // Use hooks to store UI state and synchronize browser effects.
import type { CSSProperties, Dispatch, PointerEvent, SetStateAction } from 'react' // Type-check values passed to React’s inline style prop.
import type { Direction } from './engine' // Use the engine’s public model and board operations.
import type { RobotType } from './engine/types' // Share engine tile and type contracts with the editor.
import { parseConfiguration } from './engine/xml' // Use the shared XML format and conversion helpers.
import type { Configuration } from './engine/xml' // Use the shared XML format and conversion helpers.
import { MAX_CELL, cellSizeFor } from './boardLayout' // Use the viewport-to-cell sizing helper.



import {
  allTiles, assignType, exportState, initialState, loadState,
  moveSelectedTiles, moveState, place, pasteTiles, recordHistory, removeTiles, resize, selectCells,
  selectRegion, setTypes
} from './simulatorState' // Expose the simulator state transitions to callers.


import type { MoveMode, SimulatorState } from './simulatorState' // Use the state transitions that wrap the mutable engine.
import PresetGallery from './PresetGallery' // Show bundled boards in the editor library.
import TypeAppearanceEditor from './TypeAppearanceEditor' // Use the draft fields for robot type appearance.
import { bondGap, bondStyle } from './bondStyle' // Use the shared styling for bonded and separate robots.
import './Simulator.css' // Apply the editor-specific layout and overlays.


// ============================================================
// SECTION: TOOLBAR CONTROLS AND BOARD GUARDS
// Purpose: Map editor tools and movement keys. The board-area thresholds control the performance
// message and the large-board confirmation.
// ============================================================

type Tool = 'robot' | 'wall' | 'erase' | 'select' | 'pan'
const arrows: [Direction, string, string][] = [['N', '↑', 'up'], ['W', '←', 'left'], ['S', '↓', 'down'], ['E', '→', 'right']] // Pair compass directions with button glyphs and accessible wording.
const keys: Record<string, Direction> = { ArrowUp: 'N', ArrowLeft: 'W', ArrowDown: 'S', ArrowRight: 'E' } // Translate browser arrow keys to engine directions.
const toolKeys: Record<string, Tool> = { r: 'robot', w: 'wall', e: 'erase', v: 'select', h: 'pan' } // Map letter keys to the same tools shown in the toolbar.
const MIN_ZOOM = 0.5
/** Below this many pixels per cell the wall hatch blurs, so walls turn solid and grid lines drop. */
const COMPACT_CELL = 12
/** Boards with more squares than this get a note that drawing and dragging may be slow. */
const LARGE_BOARD_CELLS = 40_000
/** Boards with more squares than this ask first, so a mistyped size cannot freeze the tab. */
const CONFIRM_BOARD_CELLS = 1_000_000

/** There is no size cap; only a board big enough to freeze the tab asks for confirmation first. */
// Compare cols times rows to the confirmation threshold. Return whether the current action can
// proceed.
function confirmLargeBoard(cols: number, rows: number): boolean {
  if (cols * rows <= CONFIRM_BOARD_CELLS) return true // Confirm only for requests above the board-area threshold.
  return window.confirm(`A ${cols} × ${rows} board has ${(cols * rows).toLocaleString()} squares and may make this tab unresponsive. Continue?`)
}


// ============================================================
// SECTION: SIMULATOR STATE AND INPUTS
// Purpose: Receive the current snapshot and setters. Keep tool, zoom, selection, clipboard, pointer
// preview, forms and dialog state local to the editor.
// ============================================================

export default function Simulator({ state, setState, history: sharedHistory, setHistory: setSharedHistory }: {
  state: SimulatorState // Snapshot supplied by App or by a component test harness.
  setState: Dispatch<SetStateAction<SimulatorState>> // Publish committed simulator snapshots to the owner.
  /** Undo history held by the parent, so it survives leaving the page. Optional: kept locally otherwise. */
  history?: SimulatorState[]
  setHistory?: Dispatch<SetStateAction<SimulatorState[]>> // Share the undo setter when the parent supplies one.
}) {
  const [tool, setTool] = useState<Tool>('robot') // Start the editor in robot placement mode.
  const [typeId, setTypeId] = useState(state.board.robotTypes?.[0]?.id ?? 'default') // Default to the first registered type when possible.
  // Keep stable tile IDs for editing and flat cell indices for highlighting. Dragging selects both
  // kinds of data.
  const [selection, setSelection] = useState<number[]>([]) // Store IDs for edit actions, independently of square highlighting.
  const [selectedCells, setSelectedCells] = useState<number[]>([]) // Stores highlighted board squares, including empty ones
  const [copiedTiles, setCopiedTiles] = useState<typeof tiles>([]) // Stores copies of selected robots and walls
  const [isPasting, setIsPasting] = useState(false) // Tracks whether the user is choosing where to paste
  const [isMoving, setIsMoving] = useState(false) // Tracks whether the user is choosing where to move selected tiles
  // Ids, not copies: a tilt during Move Mode moves the pieces, and the move should follow them.
  const [movingIds, setMovingIds] = useState<number[]>([]) // The robots and walls chosen for moving
  const [hover, setHover] = useState<null | { x: number; y: number }>(null) // Square under the pointer while placing
  const [localHistory, setLocalHistory] = useState<SimulatorState[]>([]) // Hold fallback history for a standalone Simulator.
  const history = sharedHistory ?? localHistory // Prefer the history that App keeps across navigation.
  const setHistory = setSharedHistory ?? setLocalHistory // Pair history reads with the corresponding setter.
  const [error, setError] = useState('') // Store the feedback text rendered below the board.
  const [zoom, setZoom] = useState(1) // Use the fitted cell size at a zoom factor of one.
  const [moveMode, setMoveMode] = useState<MoveMode>('tilt') // All the way, or one square per press
  const [panelSize, setPanelSize] = useState({ width: 550, height: 520 }) // Use a provisional pixel budget before the observer measures.
  const [shortcuts, setShortcuts] = useState(false) // Track whether to show the keyboard shortcut list.
  const [library, setLibrary] = useState(false) // Track whether the configuration dialog is open.
  const [width, setWidth] = useState(String(state.board.cols)) // Keep form drafts as strings until Resize is submitted.
  const [height, setHeight] = useState(String(state.board.rows)) // Reflect the current row count in the size form.
  const [newLabel, setNewLabel] = useState('') // Hold the draft label for a new type.
  const [newColor, setNewColor] = useState('#3578d4') // Give the new-type form a starting color.
  const panel = useRef<HTMLDivElement>(null) // Access the scrollable board viewport.
  const grid = useRef<HTMLDivElement>(null) // Measure the grid's position for pointer conversion.
  const message = useRef<HTMLParagraphElement>(null) // Measure the status slot when calculating remaining space.
  const dialog = useRef<HTMLDialogElement>(null) // Call the native modal dialog methods.
  const libraryButton = useRef<HTMLButtonElement>(null) // Restore keyboard focus to Browse after closing the library.
  // A ref holds the gesture's starting position, selection and scroll offsets across pointer events.
  const drag = useRef<null | { start: { x: number; y: number }; base: number[]; baseCells: number[]; pan: boolean; clientX: number; clientY: number; left: number; top: number }>(null)
  const [region, setRegion] = useState<null | { x: number; y: number; width: number; height: number }>(null) // Keep the drag rectangle in cells for its overlay.


  // ============================================================
  // SECTION: BOARD RENDERING DATA
  // Purpose: Build row-major occupancy and selection lookups for cell styling and interaction. The
  // current board dimensions determine the conversion.
  // ============================================================

  const types = state.board.robotTypes ?? []
  const activeType = typeId === '' ? undefined : types.find((t) => t.id === typeId) ?? types[0] // Honor No type and fall back to the first type if needed.
  const tiles = allTiles(state.board)
  const cells = new Map(tiles.map((tile) => [tile.y * state.board.cols + tile.x, tile])) // Key occupied cells by row-major index for rendering and hit tests.
  const selected = new Set(selection) // Look up selected tile IDs during each cell render.
  const tilesToCopy = tiles.filter((tile) => selected.has(tile.id)) // Keeps only robots and walls that are selected
  const tilesToMove = tiles.filter((tile) => movingIds.includes(tile.id)) // Where those pieces are now
  const placing = isPasting || isMoving // Paste or Move Mode: the next board click places the group
  const highlightedCells = new Set(selectedCells) // Check whether a drawn square belongs to the rectangle
  // Fit square cells using boardLayout.ts, then multiply by the current zoom. Tiny cells use compact
  // board styling.
  const baseSize = cellSizeFor(state.board.cols, state.board.rows, panelSize.width, panelSize.height) // Fit square cells using the current viewport budget.
  const cellSize = baseSize * zoom // Scale the fitted size by the requested zoom factor.
  // Zoom in far enough to edit any board: at least 4x, or until cells reach their full size.
  const maxZoom = baseSize > 0 ? Math.max(4, MAX_CELL / baseSize) : 4 // Allow at least 4× zoom and more when base cells are tiny.
  const largeBoard = state.board.cols * state.board.rows > LARGE_BOARD_CELLS // Decide when to show the large-board performance message.
  const gap = bondGap(cellSize) // Adjust the unbonded edge gap to the drawn square size.

  // Compare the adjacent robot assembly ID for one compass side. Bounds checking prevents flat-index
  // wrapping.
  /** Whether the robot at (x, y) is bonded to a robot one square away: same group means stuck together. */
  const bondedTo = (x: number, y: number, dx: number, dy: number, polyId: number) => {
    const nx = x + dx, ny = y + dy
    if (nx < 0 || ny < 0 || nx >= state.board.cols || ny >= state.board.rows) return false
    const other = cells.get(ny * state.board.cols + nx) // Read the neighboring piece without scanning the board.
    return other !== undefined && !other.isConcrete && other.polyId === polyId // Close the seam only when both pieces belong to the same movable group.
  }


  // ============================================================
  // SECTION: UNDO HISTORY
  // Purpose: Execute a state transition. A new snapshot records the previous board with
  // recordHistory and is sent back to App; an error is displayed below the board.
  // ============================================================

  function edit(action: (current: SimulatorState) => SimulatorState) {
    try {
      const next = action(state) // Evaluate the transition before committing history.
      if (next === state) { setError(''); return } // Treat an unchanged snapshot as a no-op.
      setHistory((items) => recordHistory(items, state, next)) // Save the old board before publishing its replacement.
      setState(next) // Make React render the updated board.
      setError('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update the board.') } // Render a useful error without committing a failed transition.
  }

  // Restore the newest snapshot and its size fields, drop one history entry, and clear selection and
  // feedback.
  function undo() {
    const previous = history.at(-1) // Read the latest undo snapshot.
    if (!previous) return // Ignore Undo when there is no saved snapshot.
    setState(previous) // Restore the selected history snapshot.
    setWidth(String(previous.board.cols)); setHeight(String(previous.board.rows)) // Synchronize the size fields with the restored dimensions.
    setHistory((items) => items.slice(0, -1)) // Removes the last history entry
    setSelection([]) // Clears selected robots and walls
    setSelectedCells([]) // Clears highlighted board squares
    setError('') // Clears error messages
  }


  // ============================================================
  // SECTION: GLOBAL AND ONE SQUARE MOVEMENT
  // Purpose: Arrow buttons and keyboard shortcuts call move, then edit calls moveState. The engine
  // translates eligible assemblies and React renders the returned board.
  // ============================================================

  function move(direction: Direction) {
    edit((current) => moveState(current, direction, moveMode)) // Moves the robots all the way, or one square
    setSelectedCells([]) // Squares are positions, so they no longer match the robots that moved
  }


  // ============================================================
  // SECTION: TOOL SWITCHING AND CLEARING SELECTION
  // Purpose: Use a single tool-switch handler for buttons and keys. Cancel pending placement and
  // clear tile and cell selections when leaving Select.
  // ============================================================

  // Buttons and keyboard shortcuts both switch tools here, so leaving Select
  // always clears the selection the same way.
  function chooseTool(name: Tool) {
    if (name !== 'select') { // Leave tile selection and square highlights behind when changing tools.
      setSelectedCells([]) // Removes the highlighted squares
      setSelection([]) // Clears selected robots and walls
    }
    endPlacing() // Switching tools cancels Paste Mode and Move Mode
    setError('') // An old message would otherwise outlive what it was about
    setTool(name)
  }

  // Clear both selection representations used by toolbar actions and board highlights.
  function clearSelection() {
    setSelection([]) // Clears selected robots and walls
    setSelectedCells([]) // Clears highlighted squares
  }

  // Leaves Paste or Move Mode, so board clicks go back to the current tool.
  function endPlacing() {
    setIsPasting(false) // Disarm the clipboard placement mode.
    setIsMoving(false) // Disarm live-group placement.
    setMovingIds([]) // Clear any captured move selection.
    setHover(null) // Remove the current placement preview anchor.
  }


  // ============================================================
  // SECTION: COPY PASTE AND MOVE PREVIEWS
  // Purpose: Paste uses a clipboard snapshot; Move tracks live tile IDs so it follows pieces that
  // tilt after Move is armed. Both wait for a destination click.
  // ============================================================

  // The Paste button and Ctrl/Cmd+V both start here; pasting happens in the Select panel.
  function startPasting() {
    if (copiedTiles.length === 0) return // Leave Paste disabled until a clipboard snapshot exists.
    clearSelection() // Removes the selection outlines so the preview reads clearly
    setMovingIds([]) // Clear any captured move selection.
    setIsMoving(false) // Disarm live-group placement.
    setTool('select') // Expose the placement controls with the Select tool.
    setIsPasting(true) // Make the next board click choose the clipboard destination.
  }

  // Capture selected IDs and arm the pointer preview for a move.
  function startMoving() {
    if (tilesToCopy.length === 0) return
    setMovingIds(tilesToCopy.map((tile) => tile.id)) // Capture IDs so Move can follow later simulation commands.
    setIsPasting(false) // Disarm the clipboard placement mode.
    setHover(null) // Remove the current placement preview anchor.
    setIsMoving(true) // Treat the next board click as a group destination.
  }

  // Return the top-left corner of the live selection's bounding rectangle.
  function movingOrigin() {
    if (tilesToMove.length === 0) return null // Stops if no tiles were selected for moving

    return {
      x: Math.min(...tilesToMove.map((tile) => tile.x)), // Finds the leftmost selected tile
      y: Math.min(...tilesToMove.map((tile) => tile.y)) // Finds the highest selected tile
    }
  }

  // Translate the whole group by destination minus origin, keeping its shape. A tile two columns
  // right of the origin lands two columns right of the click.
  function getMovePositions(x: number, y: number) {
    const origin = movingOrigin() // Finds the original top-left position

    if (!origin) return [] // Stops if no tiles were selected

    return tilesToMove.map((tile) => ({
      ...tile, // Keeps the tile's existing properties
      x: x + (tile.x - origin.x), // Calculates the new column
      y: y + (tile.y - origin.y) // Calculates the new row
    }))
  }

  // Return whether every destination is on the board and empty or occupied by the moving group.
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

  // Measure the top-left corner of the copy as it existed when Copy was pressed.
  function copiedOrigin() {
    if (copiedTiles.length === 0) return null // Stops when nothing has been copied

    return {
      x: Math.min(...copiedTiles.map((tile) => tile.x)), // Finds the leftmost copied tile
      y: Math.min(...copiedTiles.map((tile) => tile.y)) // Finds the topmost copied tile
    }
  }

  // Translate the clipboard shape to the supplied destination anchor.
  function getPastePositions(x: number, y: number) {
    const origin = copiedOrigin() // Finds the copied group's original starting position

    if (!origin) return [] // Stops if nothing has been copied

    return copiedTiles.map((tile) => ({
      ...tile, // Keeps the robot or wall's original properties
      x: x + (tile.x - origin.x), // Calculates its new column
      y: y + (tile.y - origin.y) // Calculates its new row
    }))
  }

  // Return whether the translated copies fit on empty squares.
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

  // Clone selected tiles into the editor's in-memory clipboard so later commands cannot change their
  // saved positions.
  function copySelection() {
    if (tilesToCopy.length === 0) return // Stops if nothing is selected

    setCopiedTiles(
      structuredClone(tilesToCopy) // Saves independent copies of the selected robots and walls
    )

    setError('') // Clears previous error messages
  }


  // ============================================================
  // SECTION: PRESET LOADING AND XML IMPORT
  // Purpose: Both parsed file imports and gallery cards reach load. Create an editable state before
  // committing it, count skipped pieces, then update size, zoom and selection.
  // ============================================================

  function load(config: Configuration) {
    let next: SimulatorState
    try { next = loadState(config) } catch (e) { setError(e instanceof Error ? e.message : 'Could not load that board.'); return }
    edit(() => next)
    // Pieces outside the board, or on a square another piece already holds, cannot be placed.
    const skipped = (config.skipped ?? 0) + config.tiles.length - allTiles(next.board).length // Combine parse skips with conflicts discovered while placing pieces.
    if (skipped > 0) setError(`Loaded, but ${skipped} ${skipped === 1 ? 'piece was' : 'pieces were'} skipped: outside the board or on a square that was already filled.`)
    setTypeId(config.robotTypes?.[0]?.id ?? 'default')
    setSelection([]) // Clears selected robots and walls
    setSelectedCells([]) // Clears highlighted board squares
    setWidth(String(config.cols))
    setHeight(String(config.rows))
    fit()
    setLibrary(false)
  }


  // ============================================================
  // SECTION: ZOOM CONTROLS
  // Purpose: Fit resets the scale and scroll origin. changeZoom applies the scale limits used by the
  // view toolbar.
  // ============================================================

  function fit() {
    setZoom(1)
    if (panel.current) { panel.current.scrollLeft = 0; panel.current.scrollTop = 0 }
  }

  // Clamp the requested scale between the minimum and board-dependent maximum.
  function changeZoom(value: number) { setZoom(Math.max(MIN_ZOOM, Math.min(maxZoom, value))) }


  // ============================================================
  // SECTION: ROBOT TYPE APPEARANCE
  // Purpose: Use the type ID to replace display metadata without reassigning tile types.
  // ============================================================

  function updateType(type: RobotType) {
    edit((current) => setTypes(current, types.map((t) => t.id === type.id ? type : t), current.board.stickingRules ?? []))
  }


  // ============================================================
  // SECTION: POINTER COORDINATES AND RECTANGULAR SELECTION
  // Purpose: Subtract the grid origin and divide by cell size to get a zero-based column and row.
  // Floor to enter the containing cell, then clamp to board edges.
  // ============================================================

  function cellAt(event: PointerEvent): { x: number; y: number } {
    const rect = grid.current!.getBoundingClientRect() // Use the grid bounds as the origin of pointer coordinates.
    return { x: Math.max(0, Math.min(state.board.cols - 1, Math.floor((event.clientX - rect.left) / cellSize))),
      y: Math.max(0, Math.min(state.board.rows - 1, Math.floor((event.clientY - rect.top) / cellSize))) }
  }

  // Capture the pointer for Select or Pan and preserve the starting selection for Shift-drag.
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    
  if (isPasting || isMoving) return // Prevents dragging while Paste Mode or Move Mode is active
    if (event.button !== 0 && event.button !== 1) return
    const pan = tool === 'pan' || event.button === 1 // Allow the Pan tool or a middle-button drag to scroll the panel.
    if (!pan && tool !== 'select') return
    event.preventDefault() // Prevent the browser’s default action for this handled event.
    event.currentTarget.setPointerCapture(event.pointerId) // Keep receiving pointer events when the drag leaves the grid.
    // Shift keeps what was selected when the drag began; the rectangle is added to that.
    drag.current = { start: cellAt(event), base: event.shiftKey ? selection : [], baseCells: event.shiftKey ? selectedCells : [], pan,
      clientX: event.clientX, clientY: event.clientY, left: panel.current!.scrollLeft, top: panel.current!.scrollTop }

    if (!pan) {
      const start = drag.current.start // Gets the square where the mouse was pressed
      setSelection([...new Set([...drag.current.base, ...selectRegion(state.board, start, start)])])
      setSelectedCells([...new Set([...drag.current.baseCells, ...selectCells(state.board, start, start)])])
    }
  }

  // Update the placement anchor, scroll by the drag delta, or derive the inclusive selection
  // rectangle from its start and current end.
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (placing) { setHover(cellAt(event)); return } // The preview follows the pointer
    const current = drag.current // Read the current gesture from its ref.
    if (!current) return
    if (current.pan) {
      panel.current!.scrollLeft = current.left - event.clientX + current.clientX // Translate horizontal pointer displacement into board scrolling.
      panel.current!.scrollTop = current.top - event.clientY + current.clientY // Translate vertical pointer displacement into board scrolling.
    } else {
      const end = cellAt(event) // Gets the square currently under the mouse
      setRegion({
        x: Math.min(end.x, current.start.x), // Left edge
        y: Math.min(end.y, current.start.y), // Top edge
        width: Math.abs(end.x - current.start.x) + 1, // Rectangle width
        height: Math.abs(end.y - current.start.y) + 1 // Rectangle height
      })
      // Both start again from the snapshot, so dragging back in shrinks the selection.
      setSelection([...new Set([...current.base, ...selectRegion(state.board, current.start, end)])]) // Recompute selected IDs from the start snapshot and current rectangle.
      setSelectedCells([...new Set([...current.baseCells, ...selectCells(state.board, current.start, end)])]) // Recompute cell highlights without retaining cells from a wider drag.
    }
  }


  // ============================================================
  // SECTION: ROBOT PLACEMENT WALL PLACEMENT AND EDITING
  // Purpose: Commit the active Move or Paste preview, or dispatch to the current tool. Normal board
  // edits go through place; erase delegates to removeTiles in the model.
  // ============================================================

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


    if (tool === 'pan') return // A pan click has no board edit to apply.
    if (tool === 'select') {
      const tile = cells.get(y * state.board.cols + x)
      if (!tile) { if (!shift) setSelection([]); return }
      setSelection(shift ? selection.includes(tile.id) ? selection.filter((id) => id !== tile.id) : [...selection, tile.id] : [tile.id])
    } else edit((current) => place(current, x, y, tool, activeType?.id ?? ''))
  }


  // ============================================================
  // SECTION: BOARD FIT AND SCROLLBAR BEHAVIOR
  // Purpose: ResizeObserver measures the panel border box and reserves borders, padding and the
  // message slot. Scrollbar appearance does not change the measurement basis.
  // ============================================================

  useEffect(() => {
    const observer = new ResizeObserver(() => { // Recalculate the fit budget when the outer panel changes size.
      if (!panel.current || !grid.current || !message.current) return
      const panelStyle = getComputedStyle(panel.current)
      const gridStyle = getComputedStyle(grid.current)
      const messageStyle = getComputedStyle(message.current)
      // Sum numeric CSS pixel values; empty or non-numeric computed values contribute zero.
      const px = (style: CSSStyleDeclaration, ...names: string[]) => names.reduce((sum, name) => sum + (parseFloat(style.getPropertyValue(name)) || 0), 0)
      // Size from the panel's outer box, which scrollbars do not change. Sizing from the
      // space inside the scrollbars made zooming jitter: a scrollbar appeared, the squares
      // shrank to fit, the scrollbar went away, the squares grew back, and so on.
      const outer = panel.current.getBoundingClientRect() // Measure the panel border box so scrollbar changes do not affect the budget.
      // Subtract padding and borders from the outer bounds before reserving the board message and
      // grid border.
      const inner = {
        width: outer.width - px(panelStyle, 'padding-left', 'padding-right', 'border-left-width', 'border-right-width'),
        height: outer.height - px(panelStyle, 'padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width'),
      }
      // Reserve the grid border and the message's full height, margins and flex gap.
      setPanelSize({
        width: Math.max(0, inner.width - px(gridStyle, 'border-left-width', 'border-right-width')),
        height: Math.max(0, inner.height - message.current.getBoundingClientRect().height
          - px(messageStyle, 'margin-top', 'margin-bottom') - px(panelStyle, 'row-gap')
          - px(gridStyle, 'border-top-width', 'border-bottom-width')),
      })
    })
    // Watch the outer box only, so a scrollbar coming or going does not resize the board.
    if (panel.current) observer.observe(panel.current, { box: 'border-box' })
    return () => observer.disconnect()
  }, [])


  // ============================================================
  // SECTION: CONFIGURATION LIBRARY DIALOG
  // Purpose: Synchronize the library flag with the native modal and restore focus to Browse on
  // close.
  // ============================================================

  useEffect(() => {
    if (library) dialog.current?.showModal() // Open the native modal when the editor’s library flag is set.
    else if (dialog.current?.open) { dialog.current.close(); libraryButton.current?.focus() }
  }, [library])


  // ============================================================
  // SECTION: KEYBOARD SHORTCUTS
  // Purpose: Dispatch commands through the same handlers as buttons. Respect form focus, the modal
  // and normal browser text copying.
  // ============================================================

  // Reattach with current state so shortcuts and clicks use the same transition path.
  useEffect(() => {
    // Interpret arrow and tool keys, clipboard shortcuts, Escape and deletion with the current board
    // state.
    const handle = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      const inField = target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) // Leave shortcuts to native editing when a form field has focus.
      // Ctrl/Cmd+C copies the selected pieces and Ctrl/Cmd+V starts pasting them. Typing in a
      // field, or copying text selected on the page, is left to the browser.
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !library && !inField && !window.getSelection()?.toString()) {
        const key = event.key.toLowerCase()
        if (key === 'c' && tilesToCopy.length) { event.preventDefault(); copySelection(); return }
        if (key === 'v' && copiedTiles.length) { event.preventDefault(); startPasting(); return }
      }
      if (library || event.ctrlKey || event.metaKey || event.altKey || inField) return // Leave browser modifiers and form editing outside the simulator shortcuts.
      if (keys[event.key]) { event.preventDefault(); move(keys[event.key]); return } // Send movement shortcuts through the same handler as the arrow pad.
      if (toolKeys[event.key.toLowerCase()]) { event.preventDefault(); chooseTool(toolKeys[event.key.toLowerCase()]); return } // Share tool switching between keyboard and on-screen controls.
      if (event.key === '?') setShortcuts((value) => !value)
      if (event.key === 'Escape') { // Dismiss both selection and active placement using Escape.
        clearSelection() // Clears selected robots, walls, and highlighted squares
        endPlacing() // Cancels Paste Mode and Move Mode
        setError('') // Cancelling also dismisses a "Cannot paste/move here" message
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selection.length) {
        event.preventDefault(); edit((current) => removeTiles(current, selection)); clearSelection() // Prevent the browser’s default action for this handled event.
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle) // Remove this subscription when the effect is cleaned up.
  })


  // ============================================================
  // SECTION: SIMULATOR BOARD RENDERING
  // Purpose: Convert preview destinations to a set for cell-by-cell rendering. CSS distinguishes
  // valid and blocked destinations.
  // ============================================================

  // Where the group would land if the square under the pointer were clicked, and whether it fits.
  const previewPositions = placing && hover ? (isMoving ? getMovePositions(hover.x, hover.y) : getPastePositions(hover.x, hover.y)) : [] // Compute hypothetical destinations only while a placement is armed.
  const previewFits = placing && hover !== null && (isMoving ? canMoveAt(hover.x, hover.y) : canPasteAt(hover.x, hover.y)) // Choose normal or blocked styling using the same destination checks as a click.
  const previewCells = new Set(previewPositions // Collect on-board destination indices for fast cell highlighting.
    .filter((tile) => tile.x >= 0 && tile.y >= 0 && tile.x < state.board.cols && tile.y < state.board.rows)
    .map((tile) => tile.y * state.board.cols + tile.x))

  return <div className="simulator-page simulator-editor">
    <div className="simulator-layout">
      <aside className="simulator-controls">
        <section className="control-panel">
          <h2>Tools</h2>
          <div className="control-row">{(['robot', 'wall', 'erase', 'select', 'pan'] as Tool[]).map((name) => <button type="button" key={name}
            aria-pressed={/* Expose the current toggle or selected state. */ tool === name} className={tool === name ? 'active-tool' : ''} onClick={() => chooseTool(name)}>{name}</button>)}</div>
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
        <section className="control-panel">
          <h2>Robot types</h2>
          <label className="field-label">Placement type<select aria-label="Placement type" value={activeType?.id ?? ''} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">No type (moves separately)</option>
            {types.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
          </select></label>
          <p className="control-hint">Only same types stick.</p>
          {activeType && <details className="type-editor"><summary>Edit type</summary>
            <TypeAppearanceEditor key={`${activeType.id}:${activeType.label}:${activeType.color}`} type={activeType} onCommit={updateType} />
          </details>}
          <details><summary>Add a type</summary><form className="type-form" onSubmit={(e) => {
            e.preventDefault()
            const label = newLabel.trim() // Reject whitespace-only labels before adding a type.
            if (!label) { setError('Enter a label for the new type.'); return }
            if (types.some((t) => t.label.toLowerCase() === label.toLowerCase())) { setError('Choose a different type label.'); return }


            // ============================================================
            // SECTION: ROBOT TYPE CREATION
            // Purpose: Assign a stable ID separate from the user-editable label and color.
            // ============================================================

            const id = crypto.randomUUID() // Identify the type independently of its editable label.
            edit((s) => setTypes(s, [...types, { id, label, color: newColor }], s.board.stickingRules ?? []))
            setTypeId(id); setNewLabel('')
          }}>
            <label className="field-label">Label<input aria-label="New type label" required maxLength={60} value={newLabel} onChange={(e) => { setNewLabel(e.target.value); setError('') }} /></label>
            <label className="field-label">Color<input aria-label="New type color" type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} /></label>
            <button type="submit">Add type</button>
          </form></details>
        </section>
        <section className="control-panel">
          <h2>Configurations</h2>
          {/* One row: the full names live in each control's label and tooltip. */}
          <div className="control-row config-row"><button ref={libraryButton} title="Browse the bundled configurations" onClick={() => setLibrary(true)}>Browse</button>
            <label className="import-button" title="Import a board from an XML file">Import<input type="file" accept=".xml" className="file-input" aria-label="Import XML"
            onChange={async (e) => { // Send input changes back to the component that owns the value.
              // Read the selected file as text and parse it before publishing any new board state.
              const file = e.target.files?.[0]; e.target.value = '' // Read the chosen file and reset the input so it can select the same file again.
              if (!file) return
              try {
                const config = parseConfiguration(await file.text()) // Validate the file before attempting to replace the board.
                if (confirmLargeBoard(config.cols, config.rows)) load(config) // Ask for confirmation if this input would create an exceptionally large grid.
              } catch (e) { setError(e instanceof Error ? e.message : 'Could not read that file.') } // Render a useful error without committing a failed transition.
            }} /></label>
            <button className="import-button" aria-label="Export XML" title="Export this board as XML. Robot types are saved for this web simulator; desktop tools may ignore them." onClick={() => {


              // ============================================================
              // SECTION: XML EXPORT
              // Purpose: Turn exportState’s XML string into a temporary download URL.
              // ============================================================

              const url = URL.createObjectURL(new Blob([exportState(state)], { type: 'application/xml' })) // Give the generated XML a browser-downloadable URL.
              // Trigger a browser download with a temporary anchor, then revoke the object URL.
              const link = document.createElement('a'); link.href = url; link.download = 'tumbletiles-board.xml'; link.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000) // Release the temporary URL after triggering the download.
            }}>Export</button></div>
        </section>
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
        <div className="view-controls control-row" aria-label="Board view">
          <div className="toolbar-group" role="group" aria-label="Zoom">
            <button aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => changeZoom(zoom / 1.25)}>−</button>
            <span aria-live="polite">{Math.round(zoom * 100)}%</span>
            <button aria-label="Zoom in" disabled={zoom >= maxZoom} onClick={() => changeZoom(zoom * 1.25)}>+</button>
          </div>
          <button onClick={fit}>Fit board</button>
          <button disabled={!history.length} onClick={undo}>Undo</button>
          {/* On: each arrow moves robots one square, a single step of the tilt model, and robots
              that touch stick after each one. Off: they slide all the way. */}
          <button type="button" aria-pressed={moveMode === 'step'} className={moveMode === 'step' ? 'active-tool' : ''}
            title={moveMode === 'step' ? 'Arrows move robots one square. Click to slide them all the way.' : 'Arrows slide robots all the way. Click to move them one square at a time.'}
            onClick={/* Dispatch this control through its click handler. */ () => setMoveMode(moveMode === 'step' ? 'tilt' : 'step')}>One square</button>
          <form className="toolbar-group board-size" aria-label="Board size" onSubmit={(e) => {
            e.preventDefault() // Prevents the page from refreshing


            // ============================================================
            // SECTION: BOARD RESIZING
            // Purpose: Convert both fields to numbers and call resize before recording an undo
            // entry.
            // ============================================================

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
        <div className="board-frame">
          <div ref={panel} className={`board-panel editor-board-panel ${tool === 'pan' ? 'pan-tool' : ''}`}>
          <div ref={grid} className={`board-grid editor-grid ${cellSize < COMPACT_CELL ? 'compact' : ''}`} aria-label="Simulation board" role="group"
            onPointerDown={/* Start pointer tracking, selection, or panning. */ pointerDown} onPointerMove={pointerMove}
            onPointerUp={/* Finish the current pointer gesture. */ () => { drag.current = null; setRegion(null) }} onPointerCancel={() => { drag.current = null; setRegion(null) }}
            onPointerLeave={() => setHover(null)}
            style={{ '--cell': `${cellSize}px`, gridTemplateColumns: `repeat(${state.board.cols}, ${cellSize}px)`, gridTemplateRows: `repeat(${state.board.rows}, ${cellSize}px)` } as CSSProperties}>
            {Array.from({ length: state.board.cols * state.board.rows }, (_, index) => {
              // Reverse the flat index. The accessible label adds one because user-facing row and
              // column numbers start at one.
              const x = index % state.board.cols, y = Math.floor(index / state.board.cols) // Recover the column by remainder and the row by floor division.
              const tile = cells.get(index) // Look up the piece drawn on this board cell.
              // Look up the current type so renaming or recoloring it affects every associated
              // robot.
              const type = types.find((t) => t.id === tile?.typeId) // Resolve the current appearance through the piece's type ID.
              const label = tile?.isConcrete ? 'wall' : tile ? type?.label ?? tile.label ?? 'robot' : 'empty' // Name this position for the accessible board-cell label.
              return <div key={index} role="button" tabIndex={0} aria-label={`Column ${x + 1}, row ${y + 1}: ${label}`}
                aria-pressed={/* Expose the current toggle or selected state. */ tile ? selected.has(tile.id) : false}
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
                
                onClick={() => { // Dispatch this control through its click handler.
                  if (tool !== 'select' || isPasting || isMoving) clickCell(x, y) // Allows board clicks during Paste Mode or Move Mode
                }}

                onKeyDown={(e) => { // Route keyboard input through this control’s handler.
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); clickCell(x, y, e.shiftKey) }
                }} />
            })}
            {region && <div className="selection-region" style={{ left: region.x * cellSize, top: region.y * cellSize, width: region.width * cellSize, height: region.height * cellSize }} />}
          </div>
          <p ref={message} className="board-message board-message-empty">{largeBoard ? 'Large board: drawing and dragging may be slow.'
            : !tiles.length ? 'Empty board. Pick a tool and click a square, or load a configuration.' : ''}</p>
        </div>
          <div className="arrow-pad board-arrows" role="group" aria-label="Tilt">{arrows.map(([direction, glyph, name]) => <button type="button" key={direction}
            title={`Move all robots ${name}${moveMode === 'step' ? ' one square' : ''} (${glyph})`} aria-label={`Move all robots ${name}`} onClick={() => move(direction)}>{glyph}</button>)}</div>
        </div>
        {error && <p className="board-error" role="alert">{error}</p>}
        <div className="status-bar" aria-live="polite">
          <span><b>Tool</b> {tool}</span><span><b>Board</b> {state.board.cols} × {state.board.rows}</span>
          <span><b>Robots</b> {tiles.length - state.board.concrete.length}</span><span><b>Walls</b> {state.board.concrete.length}</span>
          <span><b>Groups</b> {state.board.polyominoes.length}</span><span><b>Commands</b> {state.commands}</span><span><b>Last</b> {arrows.find(([d]) => d === state.lastCommand)?.[2] ?? '—'}</span>
        </div>
        {shortcuts && <dl className="shortcuts"><dt>↑ ← ↓ →</dt><dd>Move every robot</dd><dt>R / W / E</dt><dd>Robot / wall / erase</dd>
          <dt>V / H</dt><dd>Select / pan</dd><dt>Delete</dt><dd>Delete selected</dd><dt>Escape</dt><dd>Deselect</dd><dt>?</dt><dd>Hide this list</dd></dl>}
        <button className="shortcuts-toggle" onClick={() => setShortcuts(!shortcuts)}>{shortcuts ? 'Hide shortcuts' : 'Keyboard shortcuts (?)'}</button>
      </main>
    </div>
    <dialog ref={dialog} className="configuration-dialog" aria-labelledby="library-heading" onCancel={() => setLibrary(false)}>
      <div className="library-heading"><h2 id="library-heading">Configurations</h2><button onClick={() => setLibrary(false)}>Close library</button></div>
      {library && <PresetGallery onLoad={load} />}
    </dialog>
  </div>
}
