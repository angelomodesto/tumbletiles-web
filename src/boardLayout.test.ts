import { describe, it, expect } from 'vitest'
import { MAX_CELL, cellSizeFor, contentBounds } from './boardLayout'
import { addConcrete, addTile, createBoard } from './engine'

describe('fitting the board to the window', () => {
  it('leaves a small board at the normal cell size', () => {
    expect(cellSizeFor(15, 15, 1200, 900)).toBe(MAX_CELL)
  })

  it('never grows cells beyond the normal size, however much room there is', () => {
    expect(cellSizeFor(5, 5, 4000, 4000)).toBe(MAX_CELL)
  })

  it('shrinks cells when the board is wider than the space', () => {
    const size = cellSizeFor(60, 10, 900, 900)
    expect(size).toBeLessThan(MAX_CELL)
    expect(size * 60).toBeLessThanOrEqual(900)
  })

  it('shrinks for height as well as width', () => {
    const size = cellSizeFor(10, 60, 900, 600)
    expect(size).toBeLessThan(MAX_CELL)
    expect(size * 60).toBeLessThanOrEqual(600)
  })

  it('uses whichever dimension is tighter, so cells stay square', () => {
    expect(cellSizeFor(40, 10, 800, 800)).toBe(cellSizeFor(40, 1, 800, 800))
  })

  it.each([[900, 700], [516, 277], [230, 210], [99, 75]])('fits a 100 by 100 board into %i by %i pixels', (width, height) => {
    const size = cellSizeFor(100, 100, width, height)
    expect(size).toBeGreaterThan(0)
    expect(size * 100).toBeLessThanOrEqual(width)
    expect(size * 100).toBeLessThanOrEqual(height)
  })

  it('returns a whole number of pixels', () => {
    expect(Number.isInteger(cellSizeFor(37, 23, 911, 733))).toBe(true)
  })

  it('copes with a board that has no cells yet', () => {
    expect(cellSizeFor(0, 0, 900, 700)).toBe(MAX_CELL)
  })
})

describe('the area Fit zooms to', () => {
  it('is the walls and robots plus a one-square margin', () => {
    const board = createBoard(150, 150)
    addConcrete(board, 10, 20)
    addTile(board, 40, 30)
    expect(contentBounds(board)).toEqual({ x: 9, y: 19, cols: 33, rows: 13 })
  })

  it('stays inside the board and is the whole board when the board is empty', () => {
    const board = createBoard(20, 10)
    expect(contentBounds(board)).toEqual({ x: 0, y: 0, cols: 20, rows: 10 })
    addTile(board, 0, 0); addTile(board, 19, 9)
    expect(contentBounds(board)).toEqual({ x: 0, y: 0, cols: 20, rows: 10 })
  })
})
