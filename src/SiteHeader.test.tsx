// jsdom tests of SiteHeader's semantic markup and its callback props. App.test.tsx checks actual
// routing.

import { afterEach, describe, expect, it, vi } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { cleanup, render, screen } from '@testing-library/react' // Exercise components through rendered DOM and user events.
import SiteHeader from './SiteHeader.tsx' // Share the navigation component or its route type.

afterEach(cleanup)

// Render the requested route with one mock callback per destination.
function renderHeader(current: 'home' | 'tutorial' | 'simulator') {
  const onHome = vi.fn()
  const onTutorial = vi.fn()
  const onSimulator = vi.fn()
  render(
    <SiteHeader
      current={current}
      onHome={onHome}
      onTutorial={onTutorial}
      onSimulator={onSimulator}
    />,
  )
  return { onHome, onTutorial, onSimulator }
}

// Find the named navigation control by its accessible label.
function button(name: string) {
  return screen.getByRole('button', { name })
}


// ============================================================
// SECTION: SITEHEADER
// ============================================================

describe('SiteHeader', () => {

  // Render each active route and look up buttons by their labels. Check aria-current identifies only
  // the supplied page.
  it('marks only the current page', () => {
    renderHeader('tutorial')
    expect(button('Tutorial').getAttribute('aria-current')).toBe('page') // Check that the active route is marked for assistive technology.
    expect(button('Simulator').getAttribute('aria-current')).toBeNull() // Check that the active route is marked for assistive technology.
    expect(button('Tumble Tiles').getAttribute('aria-current')).toBeNull() // Check that the active route is marked for assistive technology.
  })

  // Render the header with an active destination and inspect its active-tool class to pin the visual
  // state contract.
  it('gives the current destination the shared active-tool class', () => {
    renderHeader('simulator')
    // active-tool is used by five components, so it is the class most likely to
    // be broken by the coming per-page stylesheet split.
    expect(button('Simulator').classList.contains('active-tool')).toBe(true)
    expect(button('Tutorial').classList.contains('active-tool')).toBe(false)
  })

  // Click the wordmark and both destinations with mock callbacks. Verify each button calls its own
  // handler.
  it('routes each button to its own handler', () => {
    const { onHome, onTutorial, onSimulator } = renderHeader('home')
    button('Tutorial').click()
    button('Simulator').click()
    button('Tumble Tiles').click()
    expect(onTutorial).toHaveBeenCalledTimes(1) // Verify the control dispatches exactly the expected number of callbacks.
    expect(onSimulator).toHaveBeenCalledTimes(1) // Verify the control dispatches exactly the expected number of callbacks.
    expect(onHome).toHaveBeenCalledTimes(1) // Verify the control dispatches exactly the expected number of callbacks.
  })

})
