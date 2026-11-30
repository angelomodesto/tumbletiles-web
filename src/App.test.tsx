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
    expect(screen.getByRole('button', { name: 'Column 1, row 1: Robot' })).toBeTruthy()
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
