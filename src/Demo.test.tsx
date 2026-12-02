// jsdom regressions for Demo playback and captions using fake timers and the visible DOM. The
// assertions inspect caption exposure and progression.

import { afterEach, describe, expect, it, vi } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react' // Exercise components through rendered DOM and user events.
import Demo from './Demo' // Use the guided walkthrough component.

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})


// ============================================================
// SECTION: WALKTHROUGH CAPTIONS
// ============================================================

describe('walkthrough captions', () => {

  // Open the walkthrough and inspect current and reserved caption markup. Verify reserved captions
  // are hidden and future text is absent from the visible caption group.
  it('reserves wrapped caption space without exposing future instructions', () => {
    const { container } = render(<Demo onDone={() => {}} onSkip={() => {}} />)
    const reserves = container.querySelectorAll('.demo-caption-reserve')
    expect(reserves.length).toBe(6)
    for (const reserve of reserves) expect(reserve.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getAllByRole('paragraph').map((p) => p.textContent)).toEqual([ // Verify the expected text appears in the rendered UI.
      'This is the board. Robots move on it; walls do not.',
    ])

    const reservedText = [...reserves].map((group) => group.textContent)
    for (let step = 2; step <= 6; step++) {
      fireEvent.click(screen.getByRole('button', { name: 'Next →' })) // Activate the Next → control through a DOM event.
      expect(screen.getByText(`Watch: step ${step} of 6`)).toBeTruthy() // Verify the expected text appears in the rendered UI.
      expect([...container.querySelectorAll('.demo-caption-reserve')].map((group) => group.textContent)).toEqual(reservedText) // Verify the expected text appears in the rendered UI.
    }
    fireEvent.click(screen.getByRole('button', { name: '↻ Replay' })) // Activate the ↻ Replay control through a DOM event.
    expect(screen.getByText('Watch: step 1 of 6')).toBeTruthy() // Verify the expected text appears in the rendered UI.
  })

  // Advance command playback using the fake clock, then navigate Back. Check that animation reveals
  // its caption and earlier steps clear the later caption.
  it('still reveals captions as robots animate, then clears them on Back', () => {
    vi.useFakeTimers()
    const { container } = render(<Demo onDone={() => {}} onSkip={() => {}} />)
    for (let step = 2; step <= 4; step++) fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
    const current = () => container.querySelector('.demo-caption-current')!.textContent
    expect(current()).toBe('Command: left. Watch every robot move at once.')
    for (let frame = 0; frame < 20; frame++) act(() => { vi.runOnlyPendingTimers() })
    expect(current()).toContain('Every robot slides left.') // Check the result includes this expected entry.
    expect(current()).toContain('Each one stops at a wall, an edge, or another robot.') // Check the result includes this expected entry.
    fireEvent.click(screen.getByRole('button', { name: '← Back' })) // Activate the ← Back control through a DOM event.
    expect(current()).toBe('Now the robots. There is no way to move just one of them.')
  })

})
