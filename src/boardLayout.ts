// Pure sizing utility called by Simulator.tsx after panel measurement. Converts board dimensions and
// available pixel extents to a cell size checked by boardLayout.test.ts.


// ============================================================
// SECTION: BOARD FIT CALCULATION
// Purpose: A single cell size must satisfy both horizontal and vertical space limits. For 10 columns
// in 220 px and 8 rows in 120 px, the lower quotient gives 15 px.
// ============================================================

/** Cell size the board uses when there is plenty of room. */
export const MAX_CELL = 30

/**
 * Given columns, rows and available pixels, return the largest fitting square
 * cell side up to MAX_CELL.
 *
 * Prefer whole pixels, but allow subpixel cells in exceptionally small panels.
 * Fit has no minimum cell size; zooming in makes small cells easier to edit.
 */
export function cellSizeFor(
  cols: number, // Number of columns in the board.
  rows: number, // Number of rows in the board.
  availableWidth: number, // Horizontal space in CSS pixels after layout reservations.
  availableHeight: number, // Vertical space in CSS pixels after layout reservations.
): number {
  if (cols <= 0 || rows <= 0) return MAX_CELL // Use the default before the grid has usable dimensions.

  const byWidth = availableWidth / cols // Divide horizontal pixels among columns.
  const byHeight = availableHeight / rows // Divide vertical pixels among rows.
  const fits = Math.min(byWidth, byHeight) // Use the tighter limit so the same size fits both axes.

  if (!Number.isFinite(fits)) return MAX_CELL // Use the default when the calculated limit is not finite.
  // Clamp to zero through MAX_CELL. Round sizes of at least one pixel down so the grid still fits.
  const size = Math.max(0, Math.min(MAX_CELL, fits)) // Keep the size between zero and the normal cell maximum.
  return size >= 1 ? Math.floor(size) : size // Round down once whole pixels fit and allow subpixels on smaller layouts.
}
