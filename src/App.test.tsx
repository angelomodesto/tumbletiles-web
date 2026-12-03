import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import App from './App'

// jsdom has no layout, so the board's ResizeObserver needs a stand-in.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => window.history.replaceState(null, '', '/'))
afterEach(cleanup)

const header = (name: string) => screen.getAllByRole('button', { name }).find((b) => b.closest('header'))!
/** What the browser does on Back or Forward: the address changes, then popstate fires. */
const goBackTo = (hash: string) => act(() => {
  window.history.replaceState(null, '', hash || '/')
  window.dispatchEvent(new PopStateEvent('popstate'))
})
const board = () => screen.queryByRole('group', { name: 'Simulation board' })

describe('App navigation', () => {
  it('gives each page an address, so Back returns to the simulator instead of leaving the app', () => {
    render(<App />)
    fireEvent.click(header('Simulator'))
    expect(location.hash).toBe('#/simulator')
    fireEvent.click(header('Tutorial'))
    expect(location.hash).toBe('#/tutorial')
    expect(board()).toBeNull()
    goBackTo('#/simulator')
    expect(board()).not.toBeNull()
    goBackTo('')
    expect(board()).toBeNull()
  })

  it('opens the page the address names', () => {
    window.history.replaceState(null, '', '/#/simulator')
    render(<App />)
    expect(board()).not.toBeNull()
  })

  it('keeps the board and its undo history through a visit to the tutorial', () => {
    render(<App />)
    fireEvent.click(header('Simulator'))
    fireEvent.click(screen.getByRole('button', { name: 'Column 1, row 1: empty' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', false)
    fireEvent.click(header('Tutorial'))
    fireEvent.click(header('Simulator'))
    expect(screen.getByRole('button', { name: 'Column 1, row 1: robot' })).toBeTruthy()
    const undo = screen.getByRole('button', { name: 'Undo' })
    expect(undo).toHaveProperty('disabled', false)
    fireEvent.click(undo)
    expect(screen.getByRole('button', { name: 'Column 1, row 1: empty' })).toBeTruthy()
  })

  it('asks before leaving the site only once the board has been edited', () => {
    render(<App />)
    fireEvent.click(header('Simulator'))
    const leave = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented }
    expect(leave()).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Column 1, row 1: empty' }))
    expect(leave()).toBe(true)
  })
})

describe('Tutorial', () => {
  it('numbers the demo and the practice steps apart, and teaches sticking before the end', () => {
    const { container } = render(<App />)
    fireEvent.click(header('Tutorial'))
    expect(screen.getByText('Watch: step 1 of 6')).toBeTruthy()
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue →' }))
    expect(screen.getByText('Try it: step 1 of 7')).toBeTruthy()

    const cell = (n: number) => container.querySelectorAll<HTMLElement>('.tutorial-cell')[n]
    const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
    next()
    fireEvent.click(cell(63)); next() // a wall
    fireEvent.click(cell(0)); fireEvent.click(cell(1)) // two robots side by side
    // Robots placed here are black and have no type, so even side by side they are not stuck.
    expect(cell(0).style.backgroundColor).toBe('var(--color-robot)')
    expect(cell(0).style.boxShadow).toContain('inset -3px 0')
    expect(cell(1).style.boxShadow).toContain('inset 3px 0 0')
    next()
    fireEvent.click(cell(63)); next() // erase the wall
    fireEvent.click(screen.getByRole('button', { name: '↓' })); next()

    // Step 6 opens a prepared board: a blue pair with one type, a black pair with none, two ledges.
    expect(screen.getByText('Only robots with a type stick')).toBeTruthy()
    expect(screen.getByText(/Blue robots share a type. Black robots have no type./)).toBeTruthy()
    expect(container.querySelector('.tutorial-play .arrow-pad')).not.toBeNull()
    const robots = () => [...container.querySelectorAll('.tutorial-cell')].flatMap((c, i) => c.classList.contains('robot') ? [i] : [])
    expect(robots()).toEqual([2, 5, 18, 21])
    expect(cell(2).style.backgroundColor).toBe('rgb(53, 120, 212)')
    expect(cell(18).style.backgroundColor).toBe('var(--color-robot)')
    expect(screen.getByRole('button', { name: 'Next →' })).toHaveProperty('disabled', true)
    expect(container.querySelector('.tutorial-tools .active-tool')).toBeNull() // tools are locked, none looks selected

    fireEvent.click(screen.getByRole('button', { name: '→' }))
    expect(robots()).toEqual([6, 7, 22, 23])
    expect(cell(6).style.borderRightColor).not.toBe('') // blue pair: one piece
    expect(cell(22).style.boxShadow).toContain('inset -3px 0') // black pair: a gap
    expect(screen.getByRole('button', { name: 'Next →' })).toHaveProperty('disabled', true)

    fireEvent.click(screen.getByRole('button', { name: '↓' }))
    // The ledge holds the blue piece whole; the black robots come apart.
    expect(robots()).toEqual([6, 7, 23, 62])
    expect(screen.getByRole('button', { name: 'Next →' })).toHaveProperty('disabled', false)

    // The board is played with the arrows only, and Reset board puts the robots back.
    fireEvent.click(cell(0))
    expect(screen.getByText('On this step, use the arrows. Reset board puts the robots back.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reset board' }))
    expect(robots()).toEqual([2, 5, 18, 21])
    fireEvent.click(screen.getByRole('button', { name: '→' })); fireEvent.click(screen.getByRole('button', { name: '↓' }))
    next()
    expect(screen.getByText('Try it: step 7 of 7')).toBeTruthy()
    expect(screen.getByText(/New robots there are black and never stick, until you add a type/)).toBeTruthy()
  })
})

