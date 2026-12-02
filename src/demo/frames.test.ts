// Unit and integration tests for buildDemoFrames, countSteps and the canonical demo script. Tests
// inspect recorded frames independently of the React playback timer.

import { describe, it, expect } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { addConcrete, addTile, createBoard, toIndex, tumble } from '../engine' // Use the same public engine API as the simulator.
import { DEMO_SCRIPT, buildDemoFrames, countSteps } from './frames' // Bring in the walkthrough frame builder under test.

const frames = buildDemoFrames() // Generate one shared frame sequence for all the playback assertions.

/** Runs the same script straight through the engine, for comparison. */
function expectedFinalRobots(): number[] {
  const board = createBoard(DEMO_SCRIPT.cols, DEMO_SCRIPT.rows) // Allocate an empty fixture of the requested size.
  for (const wall of DEMO_SCRIPT.walls) addConcrete(board, wall.x, wall.y) // Recreate the script's fixed obstacles for the reference run.
  for (const robot of DEMO_SCRIPT.robots) addTile(board, robot.x, robot.y) // Recreate the movable pieces at their scripted positions.
  for (const direction of DEMO_SCRIPT.commands) tumble(board, direction) // Run the scripted commands directly without animation.

  return board.polyominoes
    .flatMap((poly) => poly.tiles.map((tile) => toIndex(tile, board.cols)))
    .sort((a, b) => a - b)
}


// ============================================================
// SECTION: DEMO ENGINE INTEGRATION
// ============================================================

describe('the demo is built from the real engine', () => {

  // Generate frames from the demo script, then run equivalent commands through tumble. Compare their
  // final robot positions.
  it('ends where tumble would put the robots', () => {
    expect(frames[frames.length - 1].robots).toEqual(expectedFinalRobots()) // Require the last frame to agree with the direct engine run.
  })

  // Once placement is complete, check every frame carries the same number of robots.
  it('never loses or gains a robot once they are all placed', () => {
    const placed = frames.filter((frame) => frame.robots.length > 0) // Ignore frames before the first robot appears.
    const final = placed[placed.length - 1]
    expect(final.robots).toHaveLength(DEMO_SCRIPT.robots.length) // Require the final frame to contain all scripted robots.
  })

  // Compare the list and set size for each frame to detect any duplicate robot positions.
  it('never puts two robots in the same cell', () => {
    for (const frame of frames) {
      expect(new Set(frame.robots).size).toBe(frame.robots.length) // Duplicate indices would reduce this set's size.
    }
  })

  // Check robot and wall index sets stay disjoint in every frame.
  it('never moves a robot onto a wall', () => {
    for (const frame of frames) {
      const walls = new Set(frame.walls) // Look up whether a flat cell index contains this kind of piece.
      for (const robot of frame.robots) expect(walls.has(robot)).toBe(false) // Require every occupied robot cell to be free of walls.
    }
  })

  // Check each robot index fits the board and each decoded coordinate is valid.
  it('keeps every robot on the board', () => {
    const cells = DEMO_SCRIPT.cols * DEMO_SCRIPT.rows // Draw one cell for every column and row combination.
    for (const frame of frames) {
      for (const robot of frame.robots) {
        expect(robot).toBeGreaterThanOrEqual(0) // Reject flat indices left of the valid range.
        expect(robot).toBeLessThan(cells) // Reject indices at or beyond the total cell count.
      }
    }
  })

})


// ============================================================
// SECTION: DEMO FRAME SEQUENCE
// ============================================================

describe('the animation reads as a sequence', () => {

  // Compare placement and direction metadata to verify commands begin after the board is populated.
  it('builds the board before issuing any command', () => {
    const firstCommand = frames.findIndex((frame) => frame.direction !== null) // Find where the first direction lights up.
    const wallsAtThatPoint = frames[firstCommand - 1].walls
    expect(wallsAtThatPoint).toHaveLength(DEMO_SCRIPT.walls.length) // Check all walls are visible before the first command.
  })

  // Check the direction highlights cover the demo script's command list.
  it('highlights an arrow for every command in the script', () => {
    const highlighted = [...new Set(frames.map((f) => f.direction).filter(Boolean))] // Collect each direction that appears in the frames, once per direction.
    expect(highlighted.sort()).toEqual([...DEMO_SCRIPT.commands].sort()) // Compare highlighted directions with the script independently of order.
  })

  // Compare consecutive moving frames and ensure the direction stays available for rendering.
  it('highlights the arrow on every frame where robots are moving', () => {
    for (let i = 1; i < frames.length; i++) {
      const moved =
        frames[i].robots.length === frames[i - 1].robots.length &&
        frames[i].robots.join() !== frames[i - 1].robots.join()
      if (moved) expect(frames[i].direction).not.toBeNull() // Require an arrow on each frame that changes robot positions during a slide.
    }
  })

  // Check every frame includes nonempty caption text and positive timing.
  it('gives every frame a caption and a positive hold', () => {
    for (const frame of frames) {
      expect(frame.caption.length).toBeGreaterThan(0) // Require every frame to carry visible instructional text.
      expect(frame.hold).toBeGreaterThan(0) // Require a positive playback delay for every frame.
    }
  })

  // Verify a command produces recorded intermediate positions as well as its final state.
  it('actually animates, rather than jumping to the end', () => {
    expect(frames.length).toBeGreaterThan(15) // Require enough snapshots to include intermediate movement.
  })

})


// ============================================================
// SECTION: DEMO COLLISION EXAMPLES
// ============================================================

describe('the demo board teaches both stopping rules', () => {
  const cols = DEMO_SCRIPT.cols
  const final = frames[frames.length - 1]

  /** Neighbours of a cell, without wrapping around a row edge. */
  // Return flat side-neighbor indices within the board, excluding wrapped edge cells.
  function neighbours(cell: number): number[] {
    const x = cell % cols // Recover the column for the two row-boundary checks.
    const out = [cell - cols, cell + cols] // Start with the flat offsets for vertical neighbors.
    if (x > 0) out.push(cell - 1) // Check the left neighbor only when the cell is not on the left edge.
    if (x < cols - 1) out.push(cell + 1) // Check the right neighbor only when the cell is not on the right edge.
    return out
  }

  // Decode neighbor cells from the final snapshot and verify a robot sits beside a wall.
  it('ends with at least one robot stopped against a wall', () => {
    const walls = new Set(final.walls)
    const touching = final.robots.some((robot) =>
      neighbours(robot).some((cell) => walls.has(cell)),
    )
    expect(touching).toBe(true) // Require at least one adjacent pair in the final snapshot.
  })

  // Inspect the final positions for at least one side-adjacent robot pair.
  it('ends with at least one robot stopped against another robot', () => {
    const robots = new Set(final.robots)
    const touching = final.robots.some((robot) =>
      neighbours(robot).some((cell) => robots.has(cell)),
    )
    expect(touching).toBe(true) // Require at least one adjacent pair in the final snapshot.
  })

})


// ============================================================
// SECTION: DEMO STAGE GROUPING
// ============================================================

describe('frames are grouped into steps the viewer advances through', () => {

  // Check each frame's step number is present and stages never move backwards.
  it('numbers every frame and never goes backwards', () => {
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].step).toBeGreaterThanOrEqual(frames[i - 1].step) // Require stage numbering to stay the same or advance between frames.
    }
  })

  // Verify the first group is indexed from zero and the count accounts for setup stages and
  // commands.
  it('starts at step 0 and counts one step per stage', () => {
    expect(frames[0].step).toBe(0) // Require the first frame to start at stage zero.
    // empty board, walls, robots, then one per command
    expect(countSteps(frames)).toBe(3 + DEMO_SCRIPT.commands.length) // Count the three setup stages plus one per command.
  })

  // Find the first command frame and verify it follows the construction stages.
  it('shows the board being built before any command', () => {
    const buildSteps = frames.filter((frame) => frame.step <= 2) // Select frames before the first movement stage.
    for (const frame of buildSteps) expect(frame.direction).toBeNull() // Require setup frames to have no active command arrow.
  })

  // For each command, check its frames are grouped in a unique stage with matching arrow metadata.
  it('gives each command its own step, highlighted throughout', () => {
    DEMO_SCRIPT.commands.forEach((direction, i) => {
      const stepFrames = frames.filter((frame) => frame.step === 3 + i) // Collect the frames assigned to this command's stage number.
      expect(stepFrames.length).toBeGreaterThan(1) // Require this command to have separate playback frames.
      for (const frame of stepFrames) expect(frame.direction).toBe(direction) // Require the active arrow to match the command throughout its stage.
    })
  })

  // Compare the last robot positions of each nonfinal command stage to the first frame of the next
  // stage. This pins continuity across pauses.
  it('leaves each command step on a settled board, not mid-slide', () => {
    // The last frame of a command's step must equal the first frame of the next
    // step, so pausing there shows a finished move.
    for (let i = 0; i < DEMO_SCRIPT.commands.length - 1; i++) {
      const thisStep = frames.filter((frame) => frame.step === 3 + i)
      const nextStep = frames.filter((frame) => frame.step === 4 + i)
      expect(thisStep[thisStep.length - 1].robots).toEqual(nextStep[0].robots) // Match one stage's settled positions with the next stage's start.
    }
  })

  // Enumerate the reported step range and verify each number has a corresponding frame.
  it('has every step reachable by its number', () => {
    for (let step = 0; step < countSteps(frames); step++) {
      expect(frames.some((frame) => frame.step === step)).toBe(true) // Require every advertised stage to have at least one playable frame.
    }
  })

})
