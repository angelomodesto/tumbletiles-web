// Direction-vector unit tests for DELTA in types.ts. Assert the sign and axis represented by two
// compass commands.

import { describe, it, expect } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { DELTA } from './types' // Share the engine model and compass offsets.


// ============================================================
// SECTION: DIRECTION DELTAS
// ============================================================

describe('direction deltas', () => {

  // Read DELTA.N and check it decreases the screen row while leaving the column unchanged.
  it('treats N as decreasing y', () => {
    expect(DELTA.N).toEqual({ dx: 0, dy: -1 }) // Assert that north subtracts one from the row and leaves the column alone.
  })

  // Read DELTA.E and check it increases the column while leaving the row unchanged.
  it('treats E as increasing x', () => {
    expect(DELTA.E).toEqual({ dx: 1, dy: 0 }) // Assert that east adds one to the column and leaves the row alone.
  })

})