import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import Simulator from './Simulator.tsx'
import { initialState } from './simulatorState'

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

/** Adds a robot type through the sidebar form; it becomes the placement type. */
function addType(label: string) {
  const input = screen.getByLabelText('New type label')
  fireEvent.change(input, { target: { value: label } })
  fireEvent.submit(input.closest('form')!)
}

function Harness() {
  const [state, setState] = useState(initialState)
  return <Simulator state={state} setState={setState} />
}

describe('Simulator errors', () => {
  it('render below the board, so showing one never moves it', () => {
    const { container } = render(<Harness />)
    // A label that is already taken is refused.
    addType('Blue')
    addType('Blue')

    const error = screen.getByRole('alert')
    const board = container.querySelector('.editor-board-panel')!
    expect(error.textContent).toBe('Choose a different type label.')
    expect(board.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

// With no layout in jsdom the board sits at 0,0. The cell size is read from the
// --cell value the board sets, so these points follow any change to the sizing.
const at = (x: number, y: number) => {
  const size = parseFloat(screen.getByRole('group', { name: 'Simulation board' }).style.getPropertyValue('--cell'))
  return { clientX: (x + 0.5) * size, clientY: (y + 0.5) * size }
}

function drag(from: [number, number], to: [number, number][], shiftKey = false) {
  const board = screen.getByRole('group', { name: 'Simulation board' })
  fireEvent.pointerDown(board, { button: 0, pointerId: 1, shiftKey, ...at(...from) })
  for (const point of to) fireEvent.pointerMove(board, { pointerId: 1, shiftKey, ...at(...point) })
  fireEvent.pointerUp(board, { pointerId: 1 })
}

const count = (selector: string) => document.querySelectorAll('.editor-grid ' + selector).length

describe('Simulator square selection', () => {
  it('switching to the robot tool only switches tools, it does not fill', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([0, 0], [[2, 1]])
    expect(count('.selected-cell')).toBe(6)
    fireEvent.click(screen.getByRole('button', { name: 'robot' }))
    expect(count('.board-cell.robot')).toBe(0)
    expect(count('.selected-cell')).toBe(0)
  })

  it('keeps essential selection actions and removes glue and fill controls', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    for (const name of ['Copy', 'Paste', 'Move', 'Delete selected', 'Apply type', 'Deselect']) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
    for (const name of ['Use glues', 'Fill with walls', 'Fill with robots']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })

  it('applies No type to split a selected pair, and Undo restores the bond', () => {
    const { container } = render(<Harness />)
    addType('Robot')
    fireEvent.click(screen.getByRole('button', { name: 'Column 1, row 1: empty' }))
    fireEvent.click(screen.getByRole('button', { name: 'Column 2, row 1: empty' }))
    const status = () => container.querySelector('.status-bar')!.textContent
    expect(status()).toContain('Groups 1')
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([0, 0], [[1, 0]])
    fireEvent.change(screen.getByLabelText('Placement type'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply type' }))
    expect(status()).toContain('Groups 2')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(status()).toContain('Groups 1')
  })

  it('clears highlighted squares from the keyboard as well as the buttons', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([0, 0], [[1, 1]])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(count('.selected-cell')).toBe(0)
    drag([0, 0], [[1, 1]])
    fireEvent.keyDown(window, { key: 'r' })
    expect(screen.getByRole('button', { name: 'robot' }).getAttribute('aria-pressed')).toBe('true')
    expect(count('.selected-cell')).toBe(0)
  })

  it('lets a shift-drag shrink back instead of keeping every square it passed over', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([0, 0], [[2, 2]]) // 9 squares
    drag([5, 5], [[8, 8], [5, 5]], true) // out to 16 squares, then back to 1
    expect(count('.selected-cell')).toBe(10)
  })
})

describe('Simulator copy, paste and move', () => {
  const cell = (x: number, y: number, what: string) => screen.getByRole('button', { name: `Column ${x + 1}, row ${y + 1}: ${what}` })
  const hover = (x: number, y: number) => fireEvent.pointerMove(screen.getByRole('group', { name: 'Simulation board' }), { pointerId: 1, ...at(x, y) })

  it('copies with Ctrl+C, previews the paste under the pointer, and pastes on click', () => {
    render(<Harness />)
    fireEvent.click(cell(0, 0, 'empty'))
    fireEvent.click(cell(1, 0, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([0, 0], [[1, 0]])
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true })
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true })
    hover(5, 5)
    expect(count('.preview-cell')).toBe(2)
    expect(count('.preview-blocked')).toBe(0)
    fireEvent.click(cell(5, 5, 'empty'))
    expect(count('.board-cell.robot')).toBe(4)
    expect(count('.preview-cell')).toBe(0)
  })

  it('marks the preview as blocked over an occupied square', () => {
    render(<Harness />)
    fireEvent.click(cell(0, 0, 'empty'))
    fireEvent.click(cell(3, 3, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([0, 0], [[0, 0]])
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }))
    hover(3, 3)
    expect(count('.preview-blocked')).toBe(1)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(count('.preview-cell')).toBe(0)
  })

  it('moves the pieces from where a tilt left them, not where they were picked up', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'wall' }))
    fireEvent.click(cell(0, 2, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'robot' }))
    fireEvent.click(cell(2, 2, 'empty'))
    fireEvent.click(cell(4, 2, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([2, 2], [[4, 2]])
    fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    fireEvent.keyDown(window, { key: 'ArrowLeft' }) // robots slide to x = 1 and x = 2, now one apart
    fireEvent.click(cell(5, 5, 'empty'))
    expect(cell(5, 5, 'robot')).toBeTruthy()
    expect(cell(6, 5, 'robot')).toBeTruthy()
    expect(count('.board-cell.robot')).toBe(2)
  })
})

describe('Simulator toolbar and board size', () => {
  function resizeTo(cols: number, rows: number) {
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: String(cols) } })
    fireEvent.change(screen.getByLabelText('Height'), { target: { value: String(rows) } })
    fireEvent.submit(screen.getByRole('form', { name: 'Board size' }))
  }

  it('keeps the arrow pad in the board frame and the size inputs in the toolbar', () => {
    const { container } = render(<Harness />)
    const pad = screen.getByRole('group', { name: 'Tilt' })
    expect(pad.closest('.board-frame')).not.toBeNull()
    expect(pad.className).toContain('arrow-pad')
    expect([...pad.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')))
      .toEqual(['Move all robots up', 'Move all robots left', 'Move all robots down', 'Move all robots right'])
    const toolbar = container.querySelector('.view-controls')!
    expect(toolbar.contains(screen.getByLabelText('Width'))).toBe(true)
    expect(toolbar.contains(screen.getByLabelText('Height'))).toBe(true)
  })

  // Wide, short boards keep jsdom fast: thousands of squares are slow to render here.
  // The large-board note (over 40,000 squares) is checked in the browser instead.
  it('resizes past 100 wide and draws walls solid once squares are small', () => {
    render(<Harness />)
    const board = () => screen.getByRole('group', { name: 'Simulation board' })
    expect(board().classList.contains('compact')).toBe(false)
    resizeTo(101, 10)
    expect(board().style.gridTemplateColumns).toMatch(/^repeat\(101, /)
    expect(board().classList.contains('compact')).toBe(true)
    expect(screen.queryByText('Large board: drawing and dragging may be slow.')).toBeNull()
  })

  it('fits to the walls and robots, not the empty rest of a big board', () => {
    render(<Harness />)
    resizeTo(101, 10) // squares of 5px when the whole board fits the 550px test panel
    fireEvent.click(screen.getByRole('button', { name: 'Column 1, row 1: empty' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fit board' }))
    // The robot and a one-square margin are 2 by 2 squares, which fit at the 30px maximum.
    expect(screen.getByText('600%')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear board' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fit board' }))
    expect(screen.getByText('100%')).toBeTruthy() // an empty board fits whole
  })

  it('lets a board with small squares zoom in past the old 4x limit', () => {
    render(<Harness />)
    resizeTo(101, 10)
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' }) as HTMLButtonElement
    for (let i = 0; i < 7; i++) fireEvent.click(zoomIn) // 1.25^7 is about 4.8x
    expect(zoomIn.disabled).toBe(false)
  })
})

describe('Simulator board sizing', () => {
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

describe('Simulator messages and guards from the break-it run', () => {
  const cell = (x: number, y: number, what: string) => screen.getByRole('button', { name: `Column ${x + 1}, row ${y + 1}: ${what}` })
  const alert = () => screen.queryByRole('alert')?.textContent ?? null
  function failedPaste() {
    fireEvent.click(cell(0, 0, 'empty'))
    fireEvent.click(cell(3, 3, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([0, 0], [[0, 0]])
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }))
    fireEvent.click(cell(3, 3, 'robot'))
    expect(alert()).toMatch(/Cannot paste here/)
  }

  it('clears a "Cannot paste here" message when Escape cancels the paste', () => {
    render(<Harness />)
    failedPaste()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(alert()).toBeNull()
  })

  it('clears an old message on a tool switch or when the board size is edited', () => {
    render(<Harness />)
    failedPaste()
    fireEvent.click(screen.getByRole('button', { name: 'robot' }))
    expect(alert()).toBeNull()
    cleanup()
    render(<Harness />)
    failedPaste()
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '0' } })
    expect(alert()).toBeNull()
  })

  it('asks for a label when the new type name is blank', () => {
    render(<Harness />)
    const label = screen.getByLabelText('New type label')
    fireEvent.change(label, { target: { value: '   ' } })
    fireEvent.submit(label.closest('form')!)
    expect(alert()).toBe('Enter a label for the new type.')
    fireEvent.change(label, { target: { value: 'Red' } })
    expect(alert()).toBeNull()
  })

  it('disables Apply type when only walls are selected', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'wall' }))
    fireEvent.click(cell(0, 0, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'robot' }))
    fireEvent.click(cell(1, 0, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'select' }))
    drag([0, 0], [[0, 0]])
    expect(screen.getByRole('button', { name: 'Apply type' })).toHaveProperty('disabled', true)
    drag([0, 0], [[1, 0]])
    expect(screen.getByRole('button', { name: 'Apply type' })).toHaveProperty('disabled', false)
  })

  it('says how many pieces an import skipped', async () => {
    render(<Harness />)
    const tile = (x: number, y: number, concrete: boolean) =>
      `<Tile><Location x="${x}" y="${y}" /><Color>85AFCD</Color><Concrete>${concrete ? 'True' : 'False'}</Concrete></Tile>`
    // One tile off the board, and a robot on the same square as a wall.
    const xml = `<TileConfiguration><BoardSize height="5" width="5" /><TileData>${tile(9, 9, false)}${tile(1, 1, true)}${tile(1, 1, false)}${tile(2, 2, false)}</TileData></TileConfiguration>`
    fireEvent.change(screen.getByLabelText('Import XML'), { target: { files: [new File([xml], 'board.xml', { type: 'text/xml' })] } })
    await screen.findByText('Loaded, but 2 pieces were skipped: outside the board or on a square that was already filled.')
    expect(count('.board-cell.wall')).toBe(1)
    expect(count('.board-cell.robot')).toBe(1)
  })
})

describe('Bonds on the board', () => {
  const cell = (x: number, y: number, label: string) => screen.getByRole('button', { name: `Column ${x + 1}, row ${y + 1}: ${label}` })

  it('draws stuck robots as one piece and robots that only touch apart', () => {
    render(<Harness />)
    addType('Robot')
    fireEvent.click(cell(0, 0, 'empty')); fireEvent.click(cell(1, 0, 'empty'))
    fireEvent.change(screen.getByLabelText('Placement type'), { target: { value: '' } })
    fireEvent.click(cell(0, 2, 'empty')); fireEvent.click(cell(1, 2, 'empty'))

    // Same type: stuck. The shared line takes the robot colour and has no gap.
    expect(cell(0, 0, 'Robot').style.borderRightColor).not.toBe('')
    expect(cell(0, 0, 'Robot').style.boxShadow).not.toMatch(/inset -\d+px 0/)
    expect(cell(1, 0, 'Robot').style.boxShadow).not.toMatch(/inset \d+px 0 0/)
    // No type: they touch but are not stuck, so each keeps a gap on the shared side.
    expect(cell(0, 2, 'robot').style.borderRightColor).toBe('')
    expect(cell(0, 2, 'robot').style.boxShadow).toMatch(/inset -\d+px 0/)
    expect(cell(1, 2, 'robot').style.boxShadow).toMatch(/inset \d+px 0 0/)
    expect(screen.getByText('Groups').parentElement!.textContent).toBe('Groups 3')
  })

  it('moves one step per press while Single step is on', () => {
    render(<Harness />)
    const singleStep = screen.getByRole('button', { name: 'Single step' })
    expect(singleStep.closest('.view-controls')).not.toBeNull()
    expect(singleStep.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(cell(0, 0, 'empty'))
    fireEvent.click(singleStep)
    expect(singleStep.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Move all robots right' }).title).toBe('Move all robots right one step (→)')
    fireEvent.click(screen.getByRole('button', { name: 'Move all robots right' }))
    expect(cell(1, 0, 'robot')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(cell(2, 0, 'robot')).toBeTruthy()
    expect(screen.getByText('Commands').parentElement!.textContent).toBe('Commands 2')
    fireEvent.click(singleStep)
    expect(singleStep.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Move all robots right' }))
    expect(cell(14, 0, 'robot')).toBeTruthy()
  })

  it('places black robots with no type that never stick, and keeps black for them', () => {
    const { container } = render(<Harness />)
    expect((screen.getByLabelText('Placement type') as HTMLSelectElement).value).toBe('')
    fireEvent.click(cell(0, 0, 'empty')); fireEvent.click(cell(1, 0, 'empty'))
    expect(cell(0, 0, 'robot').style.backgroundColor).toBe('var(--color-robot)')
    expect(cell(0, 0, 'robot').style.boxShadow).toMatch(/inset -\d+px 0/) // a gap: not stuck
    expect(screen.getByText('Groups').parentElement!.textContent).toBe('Groups 2')
    fireEvent.change(screen.getByLabelText('New type color'), { target: { value: '#111318' } })
    addType('Night')
    expect(screen.getByRole('alert').textContent).toBe('Black is for robots with no type, which never stick. Pick another color.')
    expect(container.querySelectorAll('select[aria-label="Placement type"] option')).toHaveLength(1)
  })

  it('does not count a tilt that moves nothing', () => {
    render(<Harness />)
    fireEvent.click(cell(0, 0, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'Move all robots left' }))
    expect(screen.getByText('Commands').parentElement!.textContent).toBe('Commands 0')
    fireEvent.click(screen.getByRole('button', { name: 'Move all robots right' }))
    expect(screen.getByText('Commands').parentElement!.textContent).toBe('Commands 1')
  })
})


describe('The sequence player', () => {
  const cell = (x: number, y: number, label: string) => screen.getByRole('button', { name: `Column ${x + 1}, row ${y + 1}: ${label}` })
  const typeSequence = (text: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Tilt sequence' }), { target: { value: text } })
  const progress = () => document.querySelector('.sequence-progress')!.textContent
  afterEach(() => vi.useRealTimers())

  it('steps through a typed sequence with full tilts, and Start over puts the board back', () => {
    render(<Harness />)
    fireEvent.click(cell(0, 0, 'empty'))
    fireEvent.click(screen.getByRole('button', { name: 'Single step' })) // sequences ignore it
    typeSequence('e, s n')
    expect(progress()).toBe('0/3 next E')
    fireEvent.click(screen.getByRole('button', { name: 'Step' }))
    expect(cell(14, 0, 'robot')).toBeTruthy()
    expect(progress()).toBe('1/3 next S')
    fireEvent.click(screen.getByRole('button', { name: 'Step' }))
    expect(cell(14, 14, 'robot')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }))
    expect(cell(0, 0, 'robot')).toBeTruthy()
    expect(progress()).toBe('0/3 next E')
  })

  it('plays to the end on its own, one tilt at a time', () => {
    vi.useFakeTimers()
    render(<Harness />)
    fireEvent.click(cell(0, 0, 'empty'))
    typeSequence('ES')
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy()
    act(() => { vi.advanceTimersByTime(400) })
    expect(cell(14, 0, 'robot')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(400) })
    expect(cell(14, 14, 'robot')).toBeTruthy()
    expect(progress()).toBe('2/2 done')
    act(() => { vi.advanceTimersByTime(400) })
    expect(screen.getByRole('button', { name: 'Play' })).toHaveProperty('disabled', true)
    expect(screen.getByText('Commands').parentElement!.textContent).toBe('Commands 2')
  })

  it('refuses letters that are not directions', () => {
    render(<Harness />)
    typeSequence('NEX')
    expect(progress()).toBe('')
    fireEvent.submit(screen.getByRole('form', { name: 'Sequence player' }))
    expect(screen.getByRole('alert').textContent).toBe('A sequence uses only N, E, S and W. "X" is not a direction.')
  })
})
