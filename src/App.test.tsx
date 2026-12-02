// App, SiteHeader and onboarding route integration in jsdom. Uses the browser history API, tutorial
// controls and the mounted editor to test route behavior and preservation of state.

import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react' // Exercise components through rendered DOM and user events.
import App from './App' // Bring in the application shell being mounted or tested.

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

// Find the named route button inside the persistent header.
const header = (name: string) => screen.getAllByRole('button', { name }).find((b) => b.closest('header'))!
/** What the browser does on Back or Forward: the address changes, then popstate fires. */
const goBackTo = (hash: string) => act(() => {
  window.history.replaceState(null, '', hash || '/')
  window.dispatchEvent(new PopStateEvent('popstate'))
})
// Return the current simulator board, or null when another page is visible.
const board = () => screen.queryByRole('group', { name: 'Simulation board' })


// ============================================================
// SECTION: APP NAVIGATION
// ============================================================

describe('App navigation', () => {

  // Open the simulator and tutorial through the header, simulate browser Back, then check that the
  // previous simulator address and board are restored.
  it('gives each page an address, so Back returns to the simulator instead of leaving the app', () => {
    render(<App />) // Mount the component before sending user events.
    fireEvent.click(header('Simulator'))
    expect(location.hash).toBe('#/simulator') // Match the URL fragment to the navigation destination.
    fireEvent.click(header('Tutorial'))
    expect(location.hash).toBe('#/tutorial') // Match the URL fragment to the navigation destination.
    expect(board()).toBeNull() // Confirm the simulator is absent on this route.
    goBackTo('#/simulator')
    expect(board()).not.toBeNull() // Confirm the simulator is visible on this route.
    goBackTo('')
    expect(board()).toBeNull() // Confirm the simulator is absent on this route.
  })

  // Set a simulator hash before mounting App. Verify the editor is rendered immediately from that
  // address.
  it('opens the page the address names', () => {
    window.history.replaceState(null, '', '/#/simulator')
    render(<App />) // Mount the component before sending user events.
    expect(board()).not.toBeNull() // Confirm the simulator is visible on this route.
  })

  // Place a robot, leave for tutorial, return and undo. Check both the retained robot and retained
  // history on the remounted editor.
  it('keeps the board and its undo history through a visit to the tutorial', () => {
    render(<App />) // Mount the component before sending user events.
    fireEvent.click(header('Simulator'))
    fireEvent.click(screen.getByRole('button', { name: 'Column 1, row 1: empty' })) // Activate the Column 1, row 1: empty control through a DOM event.
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveProperty('disabled', false) // Confirm this action is available in the current state.
    fireEvent.click(header('Tutorial'))
    fireEvent.click(header('Simulator'))
    expect(screen.getByRole('button', { name: 'Column 1, row 1: Robot' })).toBeTruthy() // Require the rendered element to be reachable by its accessible role or name.
    const undo = screen.getByRole('button', { name: 'Undo' })
    expect(undo).toHaveProperty('disabled', false) // Confirm this action is available in the current state.
    fireEvent.click(undo)
    expect(screen.getByRole('button', { name: 'Column 1, row 1: empty' })).toBeTruthy() // Require the rendered element to be reachable by its accessible role or name.
  })

  // Dispatch a cancelable beforeunload event before and after a board edit. Check prevention only
  // when undo history contains the edit.
  it('asks before leaving the site only once the board has been edited', () => {
    render(<App />) // Mount the component before sending user events.
    fireEvent.click(header('Simulator'))

    const leave = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented }
    expect(leave()).toBe(false) // Check a fresh board can be left without a prompt.
    fireEvent.click(screen.getByRole('button', { name: 'Column 1, row 1: empty' })) // Activate the Column 1, row 1: empty control through a DOM event.
    expect(leave()).toBe(true) // Confirm an edited board triggers the page-leave guard.
  })

})


// ============================================================
// SECTION: TUTORIAL
// ============================================================

describe('Tutorial', () => {

  // Move from the demo to practice and work through the lessons. Verify independent numbering and
  // the sticking lesson before completion.
  it('numbers the demo and the practice steps apart, and teaches sticking before the end', () => {
    const { container } = render(<App />)
    fireEvent.click(header('Tutorial'))
    expect(screen.getByText('Watch: step 1 of 6')).toBeTruthy() // Verify the expected text appears in the rendered UI.
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue →' })) // Activate the Continue → control through a DOM event.
    expect(screen.getByText('Try it: step 1 of 7')).toBeTruthy() // Verify the expected text appears in the rendered UI.

    const cell = (n: number) => container.querySelectorAll<HTMLElement>('.tutorial-cell')[n]
    const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
    next()
    fireEvent.click(cell(63)); next() // a wall
    fireEvent.click(cell(0)); fireEvent.click(cell(1)) // two robots side by side
    // The pair is stuck, so the line between them takes the robot colour and only the outer sides get a gap.
    expect(cell(0).style.borderRightColor).not.toBe('') // Check that the bonded inside seam is colored.
    expect(cell(0).style.boxShadow).not.toContain('inset -3px 0') // Check that this bonded edge has no inset gap.
    expect(cell(1).style.boxShadow).toContain('inset -3px 0') // Check that the unbonded edge keeps its inset gap.
    next()
    fireEvent.click(cell(63)); next() // erase the wall
    fireEvent.click(screen.getByRole('button', { name: '↓' })); next() // Activate the ↓ control through a DOM event.

    expect(screen.getByText('Touching robots stick')).toBeTruthy() // Verify the expected text appears in the rendered UI.
    expect(screen.getByText(/Every robot here is the same type/)).toBeTruthy() // Verify the expected text appears in the rendered UI.
    // The arrow pad sits beside the board, in one row, so Next stays on a short screen.
    expect(container.querySelector('.tutorial-play .arrow-pad')).not.toBeNull() // Confirm the element is present in the rendered markup.
    expect(screen.getByRole('button', { name: 'Next →' })).toHaveProperty('disabled', true) // Confirm the control prevents this action in the current state.
    fireEvent.click(screen.getByRole('button', { name: '→' })) // Activate the → control through a DOM event.
    expect(screen.getByRole('button', { name: 'Next →' })).toHaveProperty('disabled', false) // Confirm this action is available in the current state.
    // They slid right together, still side by side.
    expect(cell(62).classList.contains('robot') && cell(63).classList.contains('robot')).toBe(true)
    next()
    expect(screen.getByText('Try it: step 7 of 7')).toBeTruthy() // Verify the expected text appears in the rendered UI.
  })

})

