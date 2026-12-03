import type { Board } from './engine'

/** Cell size the board uses when there is plenty of room. */
export const MAX_CELL = 30

/**
 * Largest square cell that fits the available space, capped at MAX_CELL.
 *
 * Prefer whole pixels, but allow subpixel cells in exceptionally small panels.
 * Fit has no minimum cell size; zooming in makes small cells easier to edit.
 */
export function cellSizeFor(
  cols: number,
  rows: number,
  availableWidth: number,
  availableHeight: number,
): number {
  if (cols <= 0 || rows <= 0) return MAX_CELL

  const byWidth = availableWidth / cols
  const byHeight = availableHeight / rows
  const fits = Math.min(byWidth, byHeight)

  if (!Number.isFinite(fits)) return MAX_CELL
  const size = Math.max(0, Math.min(MAX_CELL, fits))
  return size >= 1 ? Math.floor(size) : size
}

/** A rectangle of board squares: its top-left square and its size. */
export interface Bounds { x: number; y: number; cols: number; rows: number }

/**
 * The squares that hold walls or robots, with a one-square margin, kept inside the board.
 * Fit zooms to this, so a big board with a small construction (the 150 by 150 reset
 * boards use about 133 by 55) shows the construction rather than empty space. An empty
 * board gives the whole board.
 */
export function contentBounds(board: Board): Bounds {
  const tiles = [...board.concrete, ...board.polyominoes.flatMap((p) => p.tiles)]
  if (!tiles.length) return { x: 0, y: 0, cols: board.cols, rows: board.rows }
  const xs = tiles.map((t) => t.x), ys = tiles.map((t) => t.y)
  const x = Math.max(0, Math.min(...xs) - 1), y = Math.max(0, Math.min(...ys) - 1)
  const right = Math.min(board.cols - 1, Math.max(...xs) + 1), bottom = Math.min(board.rows - 1, Math.max(...ys) + 1)
  return { x, y, cols: right - x + 1, rows: bottom - y + 1 }
}
