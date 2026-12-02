// Pure unit tests of cellSizeFor. Provide board dimensions and pixel budgets and assert square-cell
// sizes without depending on DOM measurements.

import { describe, it, expect } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { MAX_CELL, cellSizeFor } from './boardLayout' // Use the viewport-to-cell sizing helper.


// ============================================================
// SECTION: BOARD FIT CALCULATION
// ============================================================

describe('fitting the board to the window', () => {

  // Use a small board with ample space and expect the standard maximum cell size.
  it('leaves a small board at the normal cell size', () => {
    expect(cellSizeFor(15, 15, 1200, 900)).toBe(MAX_CELL) // Check the cell size calculated for these board dimensions and pixel limits.
  })

  // Use a large pixel budget to check the result remains capped at MAX_CELL.
  it('never grows cells beyond the normal size, however much room there is', () => {
    expect(cellSizeFor(5, 5, 4000, 4000)).toBe(MAX_CELL) // Check the cell size calculated for these board dimensions and pixel limits.
  })

  // Make width the tighter constraint and assert its quotient limits the cell size.
  it('shrinks cells when the board is wider than the space', () => {
    const size = cellSizeFor(60, 10, 900, 900) // Measure the fit using both axis budgets.
    expect(size).toBeLessThan(MAX_CELL) // Require shrinking when the available space is too tight.
    expect(size * 60).toBeLessThanOrEqual(900) // Check all 60 columns fit within the width limit.
  })

  // Make height the tighter constraint and assert it sets the cell size.
  it('shrinks for height as well as width', () => {
    const size = cellSizeFor(10, 60, 900, 600) // Measure the fit using both axis budgets.
    expect(size).toBeLessThan(MAX_CELL) // Require shrinking when the available space is too tight.
    expect(size * 60).toBeLessThanOrEqual(600) // Check all 60 rows fit within the height limit.
  })

  // Compare width and height limits on a rectangular board and expect the smaller available square.
  it('uses whichever dimension is tighter, so cells stay square', () => {
    expect(cellSizeFor(40, 10, 800, 800)).toBe(cellSizeFor(40, 1, 800, 800)) // Check the cell size calculated for these board dimensions and pixel limits.
  })

  // Check each of four pixel budgets for a 100-by-100 board. Multiplying the returned size by 100
  // must fit both dimensions.
  it.each([[900, 700], [516, 277], [230, 210], [99, 75]])('fits a 100 by 100 board into %i by %i pixels', (width, height) => {
    const size = cellSizeFor(100, 100, width, height) // Measure the fit using both axis budgets.
    expect(size).toBeGreaterThan(0) // Require the layout to retain a positive cell size.
    expect(size * 100).toBeLessThanOrEqual(width) // Check that the columns fit without horizontal overflow.
    expect(size * 100).toBeLessThanOrEqual(height) // Check that the rows fit without vertical overflow.
  })

  // Provide non-divisible pixel dimensions and assert fit rounds down to a whole pixel.
  it('returns a whole number of pixels', () => {
    expect(Number.isInteger(cellSizeFor(37, 23, 911, 733))).toBe(true) // Require rounding to whole pixels for this pixel budget.
  })

  // Pass empty dimensions and expect the default size while the board has no cells.
  it('copes with a board that has no cells yet', () => {
    expect(cellSizeFor(0, 0, 900, 700)).toBe(MAX_CELL) // Check the cell size calculated for these board dimensions and pixel limits.
  })

})
