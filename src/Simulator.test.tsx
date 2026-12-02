// jsdom editor integration tests. A React harness provides board state while tests use pointer,
// keyboard, form and file events. Layout checks rely on mocked geometry and DOM structure.

import { afterEach, beforeAll, describe, expect, it } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react' // Exercise components through rendered DOM and user events.
import { useState } from 'react' // Keep local state and refresh the component when it changes.
import Simulator from './Simulator.tsx' // Use the interactive board editor.
import { initialState } from './simulatorState' // Use the state transitions that wrap the mutable engine.

// jsdom has no layout, so the board's ResizeObserver needs a stand-in.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  // Drag selection uses pointer events and pointer capture, which jsdom may lack.
  globalThis.PointerEvent ??= class extends MouseEvent {
    pointerId: number
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 1
    }
  } as unknown as typeof PointerEvent
  Element.prototype.setPointerCapture ??= () => {}
})

afterEach(cleanup)

// Mount Simulator with a real state setter and its local history fallback.
function Harness() {
  const [state, setState] = useState(initialState)
  return <Simulator state={state} setState={setState} />
}


// ============================================================
// SECTION: SIMULATOR ERRORS
// ============================================================

describe('Simulator errors', () => {

  // Trigger type validation and verify the alert follows the editor panel in the DOM, pinning the
  // reserved board area structure.
  it('render below the board, so showing one never moves it', () => {
    const { container } = render(<Harness />)
    const label = screen.getByLabelText('New type label')
    // "Robot" is the default type's label, so adding it again is refused.
    fireEvent.change(label, { target: { value: 'Robot' } }) // Update the rendered input the way the browser reports a user edit.
    fireEvent.submit(label.closest('form')!) // Send the form through its normal submit handler.

    const error = screen.getByRole('alert')
    const board = container.querySelector('.editor-board-panel')!
    expect(error.textContent).toBe('Choose a different type label.') // Verify the expected text appears in the rendered UI.
    expect(board.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

})

// With no layout in jsdom the board sits at 0,0. The cell size is read from the
// --cell value the board sets, so these points follow any change to the sizing.
// Translate test cell coordinates to pointer coordinates using the rendered cell size.
const at = (x: number, y: number) => {
  const size = parseFloat(screen.getByRole('group', { name: 'Simulation board' }).style.getPropertyValue('--cell'))
  return { clientX: (x + 0.5) * size, clientY: (y + 0.5) * size }
}

// Send a pointer-down, a series of moves and a release to model a drag gesture.
function drag(from: [number, number], to: [number, number][], shiftKey = false) {
  const board = screen.getByRole('group', { name: 'Simulation board' })
  fireEvent.pointerDown(board, { button: 0, pointerId: 1, shiftKey, ...at(...from) })
  for (const point of to) fireEvent.pointerMove(board, { pointerId: 1, shiftKey, ...at(...point) })
  fireEvent.pointerUp(board, { pointerId: 1 })
}

// Count styled board elements inside the editor grid.
const count = (selector: string) => document.querySelectorAll('.editor-grid ' + selector).length


// ============================================================
// SECTION: SIMULATOR SQUARE SELECTION
// ============================================================

describe('Simulator square selection', () => {

  // Drag a selection and switch to Robot. Expect only the tool to change, with no newly placed
  // robots.
  it('switching to the robot tool only switches tools, it does not fill', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([0, 0], [[2, 1]])
    expect(count('.selected-cell')).toBe(6) // Check the number of selected squares is 6.
    fireEvent.click(screen.getByRole('button', { name: 'robot' })) // Activate the robot control through a DOM event.
    expect(count('.board-cell.robot')).toBe(0) // Check the number of rendered robots is 0.
    expect(count('.selected-cell')).toBe(0) // Check the number of selected squares is 0.
  })

  // Open Select and check core actions are visible while Fill and glue controls are absent.
  it('keeps essential selection actions and removes glue and fill controls', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    for (const name of ['Copy', 'Paste', 'Move', 'Delete selected', 'Apply type', 'Deselect']) {
      expect(screen.getByRole('button', { name })).toBeTruthy() // Require the rendered element to be reachable by its accessible role or name.
    }
    for (const name of ['Use glues', 'Fill with walls', 'Fill with robots']) {
      expect(screen.queryByRole('button', { name })).toBeNull() // Check that the element is absent from the rendered markup.
    }
  })

  // Place a bonded pair, apply No type to a selected robot and undo. Check the visible bond
  // disappears and returns.
  it('applies No type to split a selected pair, and Undo restores the bond', () => {
    const { container } = render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Column 1, row 1: empty' })) // Activate the Column 1, row 1: empty control through a DOM event.
    fireEvent.click(screen.getByRole('button', { name: 'Column 2, row 1: empty' })) // Activate the Column 2, row 1: empty control through a DOM event.
    const status = () => container.querySelector('.status-bar')!.textContent
    expect(status()).toContain('Groups 1') // Check the result includes this expected entry.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([0, 0], [[1, 0]])
    fireEvent.change(screen.getByLabelText('Placement type'), { target: { value: '' } }) // Update the rendered input the way the browser reports a user edit.
    fireEvent.click(screen.getByRole('button', { name: 'Apply type' })) // Activate the Apply type control through a DOM event.
    expect(status()).toContain('Groups 2') // Check the result includes this expected entry.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' })) // Activate the Undo control through a DOM event.
    expect(status()).toContain('Groups 1') // Check the result includes this expected entry.
  })

  // Highlight a rectangle and press Escape, then highlight again and switch to Robot with R. Assert
  // neither keyboard action leaves highlighted cells.
  it('clears highlighted squares from the keyboard as well as the buttons', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([0, 0], [[1, 1]])
    fireEvent.keyDown(window, { key: 'Escape' }) // Send Escape through the editor’s keyboard handler.
    expect(count('.selected-cell')).toBe(0) // Check the number of selected squares is 0.
    drag([0, 0], [[1, 1]])
    fireEvent.keyDown(window, { key: 'r' }) // Send r through the editor’s keyboard handler.
    expect(screen.getByRole('button', { name: 'robot' }).getAttribute('aria-pressed')).toBe('true') // Check that the control exposes its active state to assistive technology.
    expect(count('.selected-cell')).toBe(0) // Check the number of selected squares is 0.
  })

  // Start a Shift drag from a prior selection, widen it, then drag it back. Check the transient
  // larger rectangle is discarded.
  it('lets a shift-drag shrink back instead of keeping every square it passed over', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([0, 0], [[2, 2]]) // 9 squares
    drag([5, 5], [[8, 8], [5, 5]], true) // out to 16 squares, then back to 1
    expect(count('.selected-cell')).toBe(10) // Check the number of selected squares is 10.
  })

})


// ============================================================
// SECTION: SIMULATOR COPY PASTE AND MOVE
// ============================================================

describe('Simulator copy, paste and move', () => {
  const cell = (x: number, y: number, what: string) => screen.getByRole('button', { name: `Column ${x + 1}, row ${y + 1}: ${what}` })
  // Move the test pointer onto a square to update the placement preview.
  const hover = (x: number, y: number) => fireEvent.pointerMove(screen.getByRole('group', { name: 'Simulation board' }), { pointerId: 1, ...at(x, y) })

  // Copy a selected group with Ctrl+C, arm it with Ctrl+V, hover and click. Assert the preview shows
  // two cells and the total robot count doubles.
  it('copies with Ctrl+C, previews the paste under the pointer, and pastes on click', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(cell(0, 0, 'empty')) // Click cell (0, 0) with the current tool or placement mode.
    fireEvent.click(cell(1, 0, 'empty')) // Click cell (1, 0) with the current tool or placement mode.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([0, 0], [[1, 0]])
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true }) // Send c through the editor’s keyboard handler.
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true }) // Send v through the editor’s keyboard handler.
    hover(5, 5)
    expect(count('.preview-cell')).toBe(2) // Check the number of preview squares is 2.
    expect(count('.preview-blocked')).toBe(0) // Check the number of blocked preview squares is 0.
    fireEvent.click(cell(5, 5, 'empty')) // Click cell (5, 5) with the current tool or placement mode.
    expect(count('.board-cell.robot')).toBe(4) // Check the number of rendered robots is 4.
    expect(count('.preview-cell')).toBe(0) // Check the number of preview squares is 0.
  })

  // Hover the clipboard preview over an occupied destination and check the blocked style. Press
  // Escape and verify the preview clears.
  it('marks the preview as blocked over an occupied square', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(cell(0, 0, 'empty')) // Click cell (0, 0) with the current tool or placement mode.
    fireEvent.click(cell(3, 3, 'empty')) // Click cell (3, 3) with the current tool or placement mode.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([0, 0], [[0, 0]])
    fireEvent.click(screen.getByRole('button', { name: 'Copy' })) // Activate the Copy control through a DOM event.
    fireEvent.click(screen.getByRole('button', { name: 'Paste' })) // Activate the Paste control through a DOM event.
    hover(3, 3)
    expect(count('.preview-blocked')).toBe(1) // Check the number of blocked preview squares is 1.
    fireEvent.keyDown(window, { key: 'Escape' }) // Send Escape through the editor’s keyboard handler.
    expect(count('.preview-cell')).toBe(0) // Check the number of preview squares is 0.
  })

  // Arm Move, tilt the selected pieces, then place them. Verify the gesture uses the live post-tilt
  // positions of the same IDs.
  it('moves the pieces from where a tilt left them, not where they were picked up', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(screen.getByRole('button', { name: 'wall' })) // Activate the wall control through a DOM event.
    fireEvent.click(cell(0, 2, 'empty')) // Click cell (0, 2) with the current tool or placement mode.
    fireEvent.click(screen.getByRole('button', { name: 'robot' })) // Activate the robot control through a DOM event.
    fireEvent.click(cell(2, 2, 'empty')) // Click cell (2, 2) with the current tool or placement mode.
    fireEvent.click(cell(4, 2, 'empty')) // Click cell (4, 2) with the current tool or placement mode.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([2, 2], [[4, 2]])
    fireEvent.click(screen.getByRole('button', { name: 'Move' })) // Activate the Move control through a DOM event.
    fireEvent.keyDown(window, { key: 'ArrowLeft' }) // robots slide to x = 1 and x = 2, now one apart
    fireEvent.click(cell(5, 5, 'empty')) // Click cell (5, 5) with the current tool or placement mode.
    expect(cell(5, 5, 'Robot')).toBeTruthy() // Find the expected piece at (5, 5).
    expect(cell(6, 5, 'Robot')).toBeTruthy() // Find the expected piece at (6, 5).
    expect(count('.board-cell.robot')).toBe(2) // Check the number of rendered robots is 2.
  })

})


// ============================================================
// SECTION: SIMULATOR TOOLBAR AND BOARD SIZE
// ============================================================

describe('Simulator toolbar and board size', () => {
  // Populate and submit the size form with the supplied dimensions.
  function resizeTo(cols: number, rows: number) {
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: String(cols) } }) // Update the rendered input the way the browser reports a user edit.
    fireEvent.change(screen.getByLabelText('Height'), { target: { value: String(rows) } }) // Update the rendered input the way the browser reports a user edit.
    fireEvent.submit(screen.getByRole('form', { name: 'Board size' })) // Send the form through its normal submit handler.
  }

  // Check DOM ancestry of arrow controls and size inputs, which separate the board frame from the
  // toolbar.
  it('keeps the arrow pad in the board frame and the size inputs in the toolbar', () => {
    const { container } = render(<Harness />)
    const pad = screen.getByRole('group', { name: 'Tilt' })
    expect(pad.closest('.board-frame')).not.toBeNull() // Verify this control belongs to the expected layout container.
    expect(pad.className).toContain('arrow-pad') // Check the result includes this expected entry.
    expect([...pad.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')))
      .toEqual(['Move all robots up', 'Move all robots left', 'Move all robots down', 'Move all robots right'])
    const toolbar = container.querySelector('.view-controls')!
    expect(toolbar.contains(screen.getByLabelText('Width'))).toBe(true)
    expect(toolbar.contains(screen.getByLabelText('Height'))).toBe(true)
  })

  // Wide, short boards keep jsdom fast: thousands of squares are slow to render here.
  // The large-board note (over 40,000 squares) is checked in the browser instead.
  // Submit a board wider than 100 columns, then zoom out. Check the board resizes and uses compact
  // wall rendering.
  it('resizes past 100 wide and draws walls solid once squares are small', () => {
    render(<Harness />) // Mount the component before sending user events.
    const board = () => screen.getByRole('group', { name: 'Simulation board' })
    expect(board().classList.contains('compact')).toBe(false) // Check the board’s compact styling at this cell size.
    resizeTo(101, 10)
    expect(board().style.gridTemplateColumns).toMatch(/^repeat\(101, /) // Compare the relevant format or text against the expected pattern.
    expect(board().classList.contains('compact')).toBe(true) // Check the board’s compact styling at this cell size.
    expect(screen.queryByText('Large board: drawing and dragging may be slow.')).toBeNull() // Check that the element is absent from the rendered markup.
  })

  // Resize to a wide board and zoom repeatedly. Check the displayed scale can exceed 400 percent
  // when base cells are small.
  it('lets a board with small squares zoom in past the old 4x limit', () => {
    render(<Harness />) // Mount the component before sending user events.
    resizeTo(101, 10)
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' }) as HTMLButtonElement
    for (let i = 0; i < 7; i++) fireEvent.click(zoomIn) // 1.25^7 is about 4.8x
    expect(zoomIn.disabled).toBe(false)
  })

})


// ============================================================
// SECTION: BOARD FIT AND SCROLLBAR REGRESSION
// ============================================================

describe('Simulator board sizing', () => {

  // Simulate scrollbars while keeping the outer panel dimensions fixed. Check the grid's CSS cell
  // size remains stable.
  it('keeps the square size when a scrollbar appears, so zooming cannot jitter', () => {
    // Capture the panel's size observer so the test can fire it the way the browser would.
    const original = globalThis.ResizeObserver

    let notify: ResizeObserverCallback = () => {}
    let options: ResizeObserverOptions | undefined
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) { notify = callback }
      observe(_target: Element, opts?: ResizeObserverOptions) { options = opts }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
    try {
      const { container } = render(<Harness />)
      const panel = container.querySelector('.editor-board-panel')!
      // A 15 by 15 board in a 600 by 305 panel gets 20px squares (305 / 15, rounded down).
      panel.getBoundingClientRect = () => ({ width: 600, height: 305 }) as DOMRect
      const fire = (width: number, height: number) => act(() => notify([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver))
      const cell = () => screen.getByRole('group', { name: 'Simulation board' }).style.getPropertyValue('--cell')
      expect(options).toEqual({ box: 'border-box' })
      fire(600, 305)
      expect(cell()).toBe('20px')
      // A 15px scrollbar shrinks the space inside the panel but not its outer box.
      fire(585, 290)
      expect(cell()).toBe('20px')
    } finally {
      globalThis.ResizeObserver = original
    }
  })

})


// ============================================================
// SECTION: EDITOR VALIDATION REGRESSIONS
// ============================================================

describe('Simulator messages and guards from the break-it run', () => {
  const cell = (x: number, y: number, what: string) => screen.getByRole('button', { name: `Column ${x + 1}, row ${y + 1}: ${what}` })
  // Read the current error text if the editor is showing an alert.
  const alert = () => screen.queryByRole('alert')?.textContent ?? null

  // Set up an occupied paste destination and click it to trigger validation.
  function failedPaste() {
    fireEvent.click(cell(0, 0, 'empty')) // Click cell (0, 0) with the current tool or placement mode.
    fireEvent.click(cell(3, 3, 'empty')) // Click cell (3, 3) with the current tool or placement mode.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([0, 0], [[0, 0]])
    fireEvent.click(screen.getByRole('button', { name: 'Copy' })) // Activate the Copy control through a DOM event.
    fireEvent.click(screen.getByRole('button', { name: 'Paste' })) // Activate the Paste control through a DOM event.
    fireEvent.click(cell(3, 3, 'Robot')) // Click cell (3, 3) with the current tool or placement mode.
    expect(alert()).toMatch(/Cannot paste here/) // Check the editor explains the rejected action.
  }

  // Trigger a blocked paste and press Escape. Expect the alert to disappear when placement is
  // canceled.
  it('clears a "Cannot paste here" message when Escape cancels the paste', () => {
    render(<Harness />) // Mount the component before sending user events.
    failedPaste()
    fireEvent.keyDown(window, { key: 'Escape' }) // Send Escape through the editor’s keyboard handler.
    expect(alert()).toBeNull() // Confirm the previous alert has cleared.
  })

  // Trigger a blocked paste twice, then switch tools or edit the width field. Verify both actions
  // clear the stale alert.
  it('clears an old message on a tool switch or when the board size is edited', () => {
    render(<Harness />) // Mount the component before sending user events.
    failedPaste()
    fireEvent.click(screen.getByRole('button', { name: 'robot' })) // Activate the robot control through a DOM event.
    expect(alert()).toBeNull() // Confirm the previous alert has cleared.
    cleanup()
    render(<Harness />) // Mount the component before sending user events.
    failedPaste()
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '0' } }) // Update the rendered input the way the browser reports a user edit.
    expect(alert()).toBeNull() // Confirm the previous alert has cleared.
  })

  // Submit a blank new-type label and check the editor reports that a label is required.
  it('asks for a label when the new type name is blank', () => {
    render(<Harness />) // Mount the component before sending user events.
    const label = screen.getByLabelText('New type label')
    fireEvent.change(label, { target: { value: '   ' } }) // Update the rendered input the way the browser reports a user edit.
    fireEvent.submit(label.closest('form')!) // Send the form through its normal submit handler.
    expect(alert()).toBe('Enter a label for the new type.') // Check the editor explains the rejected action.
    fireEvent.change(label, { target: { value: 'Red' } }) // Update the rendered input the way the browser reports a user edit.
    expect(alert()).toBeNull() // Confirm the previous alert has cleared.
  })

  // Place and select a wall, then check Apply type is disabled for a wall-only selection.
  it('disables Apply type when only walls are selected', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(screen.getByRole('button', { name: 'wall' })) // Activate the wall control through a DOM event.
    fireEvent.click(cell(0, 0, 'empty')) // Click cell (0, 0) with the current tool or placement mode.
    fireEvent.click(screen.getByRole('button', { name: 'robot' })) // Activate the robot control through a DOM event.
    fireEvent.click(cell(1, 0, 'empty')) // Click cell (1, 0) with the current tool or placement mode.
    fireEvent.click(screen.getByRole('button', { name: 'select' })) // Activate the select control through a DOM event.
    drag([0, 0], [[0, 0]])
    expect(screen.getByRole('button', { name: 'Apply type' })).toHaveProperty('disabled', true) // Confirm the control prevents this action in the current state.
    drag([0, 0], [[1, 0]])
    expect(screen.getByRole('button', { name: 'Apply type' })).toHaveProperty('disabled', false) // Confirm this action is available in the current state.
  })

  // Import a fixture with an off-board robot and a conflict between a wall and a robot. Check the
  // skipped count and the two placed pieces.
  it('says how many pieces an import skipped', async () => {
    render(<Harness />) // Mount the component before sending user events.
    const tile = (x: number, y: number, concrete: boolean) =>
      `<Tile><Location x="${x}" y="${y}" /><Color>85AFCD</Color><Concrete>${concrete ? 'True' : 'False'}</Concrete></Tile>`
    // One tile off the board, and a robot on the same square as a wall.
    const xml = `<TileConfiguration><BoardSize height="5" width="5" /><TileData>${tile(9, 9, false)}${tile(1, 1, true)}${tile(1, 1, false)}${tile(2, 2, false)}</TileData></TileConfiguration>`
    fireEvent.change(screen.getByLabelText('Import XML'), { target: { files: [new File([xml], 'board.xml', { type: 'text/xml' })] } }) // Update the rendered input the way the browser reports a user edit.
    await screen.findByText('Loaded, but 2 pieces were skipped: outside the board or on a square that was already filled.')
    expect(count('.board-cell.wall')).toBe(1) // Check the number of rendered walls is 1.
    expect(count('.board-cell.robot')).toBe(1) // Check the number of rendered robots is 1.
  })

})


// ============================================================
// SECTION: BONDS ON THE BOARD
// ============================================================

describe('Bonds on the board', () => {
  const cell = (x: number, y: number, label: string) => screen.getByRole('button', { name: `Column ${x + 1}, row ${y + 1}: ${label}` })

  // Place a same-type pair and an untyped pair. Compare the inline seams, gaps and number of engine
  // groups shown in the status.
  it('draws stuck robots as one piece and robots that only touch apart', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(cell(0, 0, 'empty')); fireEvent.click(cell(1, 0, 'empty')) // Click cell (0, 0) with the current tool or placement mode.
    fireEvent.change(screen.getByLabelText('Placement type'), { target: { value: '' } }) // Update the rendered input the way the browser reports a user edit.
    fireEvent.click(cell(0, 2, 'empty')); fireEvent.click(cell(1, 2, 'empty')) // Click cell (0, 2) with the current tool or placement mode.

    // Same type: stuck. The shared line takes the robot colour and has no gap.
    expect(cell(0, 0, 'Robot').style.borderRightColor).not.toBe('') // Check that the bonded inside seam is colored.
    expect(cell(0, 0, 'Robot').style.boxShadow).not.toMatch(/inset -\d+px 0/) // Check that this bonded edge has no inset gap.
    expect(cell(1, 0, 'Robot').style.boxShadow).not.toMatch(/inset \d+px 0 0/) // Check that this bonded edge has no inset gap.
    // No type: they touch but are not stuck, so each keeps a gap on the shared side.
    expect(cell(0, 2, 'robot').style.borderRightColor).toBe('') // Check that the separate robots keep their standard border.
    expect(cell(0, 2, 'robot').style.boxShadow).toMatch(/inset -\d+px 0/) // Check that the unbonded edge keeps its inset gap.
    expect(cell(1, 2, 'robot').style.boxShadow).toMatch(/inset \d+px 0 0/) // Check that the unbonded edge keeps its inset gap.
    expect(screen.getByText('Groups').parentElement!.textContent).toBe('Groups 3') // Verify the expected text appears in the rendered UI.
  })

  // Enable One square, click the right arrow, then send ArrowRight. Check the two positions and
  // command count, then toggle back and test full tilt.
  it('moves one square per press while One square is on', () => {
    render(<Harness />) // Mount the component before sending user events.
    // Arrange: verify initial toolbar state, place the robot at column zero, and enable the mode.
    const oneSquare = screen.getByRole('button', { name: 'One square' })
    expect(oneSquare.closest('.view-controls')).not.toBeNull() // Verify this control belongs to the expected layout container.
    expect(oneSquare.getAttribute('aria-pressed')).toBe('false') // Check that the control exposes its inactive state.
    fireEvent.click(cell(0, 0, 'empty')) // Click cell (0, 0) with the current tool or placement mode.
    fireEvent.click(oneSquare)
    // Assert the accessible mode and tooltip, then exercise both button and keyboard inputs.
    expect(oneSquare.getAttribute('aria-pressed')).toBe('true') // Check that the control exposes its active state to assistive technology.
    expect(screen.getByRole('button', { name: 'Move all robots right' }).title).toBe('Move all robots right one square (→)')
    fireEvent.click(screen.getByRole('button', { name: 'Move all robots right' })) // Activate the Move all robots right control through a DOM event.
    expect(cell(1, 0, 'Robot')).toBeTruthy() // Find the expected piece at (1, 0).
    fireEvent.keyDown(window, { key: 'ArrowRight' }) // Send ArrowRight through the editor’s keyboard handler.
    expect(cell(2, 0, 'Robot')).toBeTruthy() // Find the expected piece at (2, 0).
    // Assert the two movements count separately before turning the mode off.
    expect(screen.getByText('Commands').parentElement!.textContent).toBe('Commands 2') // Verify the expected text appears in the rendered UI.
    fireEvent.click(oneSquare)
    expect(oneSquare.getAttribute('aria-pressed')).toBe('false') // Check that the control exposes its inactive state.
    fireEvent.click(screen.getByRole('button', { name: 'Move all robots right' })) // Activate the Move all robots right control through a DOM event.
    expect(cell(14, 0, 'Robot')).toBeTruthy() // Find the expected piece at (14, 0).
  })

  // Command an already blocked robot and check the movement count remains unchanged.
  it('does not count a tilt that moves nothing', () => {
    render(<Harness />) // Mount the component before sending user events.
    fireEvent.click(cell(0, 0, 'empty')) // Click cell (0, 0) with the current tool or placement mode.
    fireEvent.click(screen.getByRole('button', { name: 'Move all robots left' })) // Activate the Move all robots left control through a DOM event.
    expect(screen.getByText('Commands').parentElement!.textContent).toBe('Commands 0') // Verify the expected text appears in the rendered UI.
    fireEvent.click(screen.getByRole('button', { name: 'Move all robots right' })) // Activate the Move all robots right control through a DOM event.
    expect(screen.getByText('Commands').parentElement!.textContent).toBe('Commands 1') // Verify the expected text appears in the rendered UI.
  })

})

