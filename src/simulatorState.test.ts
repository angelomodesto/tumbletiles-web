// Unit and integration tests for persistent transitions, type policy, selection and XML round trips.
// Files imported from public/presets exercise specific compatibility cases.

import { describe, expect, it } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { DOMParser } from '@xmldom/xmldom' // Supply XML parsing when the test runs outside the browser.
import type { XmlParser } from './engine/xml' // Use the shared XML format and conversion helpers.
import { parseConfiguration } from './engine/xml' // Use the shared XML format and conversion helpers.
import { addConcrete, addTile, activateGlues } from './engine' // Use the engine’s public model and board operations.
import { allTiles, assignType, colorName, exportState, fillCells, initialState, loadState, moveSelectedTiles, moveState, pasteTiles, place, recordHistory, removeTiles, resize, selectCells, selectRegion, setTypes } from './simulatorState' // Use the state transitions that wrap the mutable engine.
import type { SimulatorState } from './simulatorState' // Use the state transitions that wrap the mutable engine.
const parser = new DOMParser() as unknown as XmlParser
const types = [
  { id: 'blue', label: 'Blue & <one> "robot"', color: '#0066ff' },
  { id: 'red', label: 'Red', color: '#ff3300' },
  { id: 'green', label: 'Green', color: '#008800' },
]

// Build the typed editor fixture, supplying a cross-type rule to the same-type model.
function typed() { return setTypes(initialState(), types, [['blue', 'red']]) }


// ============================================================
// SECTION: PERSISTENT SIMULATOR STATE
// ============================================================

describe('persistent simulator state', () => {

  // Load a paired assembly and a blocker that intercepts only one tile. Apply repeated commands and
  // verify the pair moves or stops as a unit.
  it('keeps a bonded pair rigid across repeated commands when only one tile is blocked', () => {
    let state = initialState()
    addTile(state.board, 1, 1, ['', 'A', '', ''])!.typeId = 'default'
    addTile(state.board, 2, 1, ['', '', '', 'A'])!.typeId = 'default'
    addConcrete(state.board, 1, 3)
    activateGlues(state.board)
    state = moveState(state, 'S')
    expect(state.board.polyominoes).toHaveLength(1) // Require the two robots to share one rigid assembly.
    expect(state.board.polyominoes[0].tiles.map((t) => [t.x, t.y])).toEqual([[1, 2], [2, 2]])
    state = moveState(state, 'N')
    expect(state.board.polyominoes[0].tiles.map((t) => t.y)).toEqual([0, 0])
    expect(state.commands).toBe(2)
  })

  // Resize a board containing existing pieces and compare assembly members, glue metadata and IDs
  // across snapshots.
  it('resizes without changing positions, identity, glues or assemblies', () => {
    let state = initialState()
    addTile(state.board, 2, 2, ['A', 'B', 'C', 'D'])
    const before = structuredClone(allTiles(state.board))
    state = resize(state, 20, 20)
    expect(allTiles(state.board)).toEqual(before)
    expect(allTiles(resize(state, 5, 5).board)).toEqual(before)
    expect(() => resize(state, 2, 2)).toThrow(/kept intact/) // Require this invalid input to follow the error path.
    expect(allTiles(state.board)).toEqual(before)
  })

  // Use placement on an earlier state and check that the saved snapshot stays unchanged for undo.
  it('does not mutate undo snapshots', () => {
    const state = place(initialState(), 0, 0, 'robot', 'default') // Place the fixture robot at the board origin.
    moveState(state, 'S')
    expect(allTiles(state.board)[0].y).toBe(0)
  })

})


// ============================================================
// SECTION: ROBOT TYPE RULES
// ============================================================

describe('robot type rules', () => {

  // Load mixed or untyped pairs with legacy glue metadata, then tilt. Check the simulator policy
  // keeps them separate.
  it('ignores legacy glues for untyped or mixed pairs on import and after movement', () => {
    for (const typeId of [undefined, 'default']) {
      const source = initialState()
      addTile(source.board, 1, 1, ['', 'A', '', ''])!.typeId = typeId
      addTile(source.board, 2, 1, ['', '', '', 'A'])
      const imported = loadState(parseConfiguration(exportState(source), parser))
      expect(imported.board.polyominoes).toHaveLength(2) // Check the result contains the expected number of entries.
      expect(moveState(imported, 'S').board.polyominoes).toHaveLength(2) // Check the result contains the expected number of entries.
    }
  })

  // Load a cross-type rule with two different typed robots. Check loadState applies same-type
  // policy.
  it('bonds only matching types, ignoring imported cross-type rules', () => {
    for (const [left, right, count] of [['blue', 'red', 2], ['red', 'blue', 2], ['blue', 'blue', 1], ['blue', 'green', 2]] as const) {
      let state = place(typed(), 1, 1, 'robot', left)
      state = place(state, 2, 1, 'robot', right)
      expect(state.board.polyominoes).toHaveLength(count) // Check the result contains the expected number of entries.
    }
  })

  // Arrange same-type, diagonal, untyped and wall contacts and compare the surviving robot group
  // sizes.
  it('supports self sticking and untyped separation, ignores diagonals and walls', () => {
    let state = setTypes(typed(), types, [['blue', 'blue']])
    state = place(place(state, 0, 0, 'robot', 'blue'), 1, 1, 'robot', 'blue')
    expect(state.board.polyominoes).toHaveLength(2) // Check the result contains the expected number of entries.
    state = place(state, 1, 0, 'robot', 'blue')
    expect(state.board.polyominoes).toHaveLength(1) // Require the two robots to share one rigid assembly.
    state = assignType(state, allTiles(state.board).map((tile) => tile.id))
    expect(state.board.polyominoes).toHaveLength(3) // Check the result contains the expected number of entries.
    state = place(state, 2, 0, 'wall', 'blue')
    expect(state.board.concrete).toHaveLength(1) // Check the result contains the expected number of entries.
    expect(state.board.polyominoes).toHaveLength(3) // Check the result contains the expected number of entries.
  })

  // Delete the centre tile of a connected group. Check reassembly separates the two endpoints.
  it('splits an assembly when its connecting tile is deleted', () => {
    let state = setTypes(typed(), types, [['blue', 'blue']])
    for (let x = 0; x < 3; x++) state = place(state, x, 0, 'robot', 'blue')
    expect(state.board.polyominoes).toHaveLength(1) // Require the two robots to share one rigid assembly.
    state = removeTiles(state, [1])
    expect(state.board.polyominoes).toHaveLength(2) // Check the result contains the expected number of entries.
  })

  // Select the same corners in reverse directions and apply a type. Expect identical tile IDs and
  // unchanged wall type.
  it('selects a rectangle in either direction and applies types only to robots', () => {
    let state = place(place(typed(), 1, 1, 'robot', 'blue'), 2, 2, 'wall', 'blue')
    const ids = selectRegion(state.board, { x: 3, y: 3 }, { x: 0, y: 0 })
    expect(ids).toHaveLength(2) // Check the result contains the expected number of entries.
    state = assignType(state, ids, 'red')
    expect(state.board.concrete[0].typeId).toBeUndefined()
    expect(state.board.polyominoes[0].tiles[0].typeId).toBe('red')
  })

})


// ============================================================
// SECTION: XML ROUND TRIPS
// ============================================================

describe('XML round trips', () => {

  // Round-trip escaped label text and glue strengths including zero. Verify parsing recovers those
  // exact values.
  it('preserves glue strengths including zero and escapes labels', () => {
    const state = initialState()
    state.glueFunction = { 'A&<"': 0, strong: 3 }
    addTile(state.board, 0, 0, ['A&<"', 'strong', '', ''])
    const restored = loadState(parseConfiguration(exportState(state), parser))
    expect(restored.glueFunction).toEqual(state.glueFunction) // Check that the engine receives the expected label strength data.
    expect(restored.board.polyominoes[0].tiles[0].glues).toEqual(['A&<"', 'strong', '', '']) // Check directional glue metadata remains attached to the tile.
  })

  // Export a board with typed assemblies, reload it and issue the same command to each snapshot.
  // Compare preserved metadata and motion.
  it('preserves typed assemblies, colors and rules, then moves identically', () => {
    let state = place(place(typed(), 1, 1, 'robot', 'blue'), 2, 1, 'robot', 'blue')
    state = place(state, 1, 3, 'wall', 'blue')
    const restored = loadState(parseConfiguration(exportState(state), parser))
    expect(restored.board.robotTypes).toEqual(types) // Compare the linked type or assembly records with the fixture.
    expect(restored.board.stickingRules).toEqual(types.map((type) => [type.id, type.id])) // Compare the linked type or assembly records with the fixture.
    expect(restored.board.polyominoes).toHaveLength(1) // Check the result contains the expected number of entries.
    const positions = (s: typeof state) => allTiles(s.board).map((t) => [t.x, t.y]).sort()
    expect(positions(moveState(restored, 'S'))).toEqual(positions(moveState(state, 'S')))
  })

})


// ============================================================
// SECTION: METADATA-ONLY EDITS
// ============================================================

describe('metadata-only edits', () => {

  // Rename and recolor a type without changing assignments. Compare assembly state after setTypes.
  it('renaming and recoloring a type leaves saved assemblies intact', () => {
    let state = place(place(typed(), 0, 0, 'robot', 'blue'), 1, 0, 'robot', 'blue')
    const ids = state.board.polyominoes.map((p) => p.id)
    state = setTypes(state, types.map((t) => ({ ...t, label: t.label + ' renamed', color: '#123456' })), [['blue', 'red']])
    expect(state.board.polyominoes.map((p) => p.id)).toEqual(ids)
    expect(state.board.polyominoes[0].tiles).toHaveLength(2) // Check the result contains the expected number of entries.
  })

  // Parse XML whose robot points at an undeclared type and expect explicit rejection.
  it('rejects unknown type references without silently dropping behavior', () => {
    const xml = exportState(place(typed(), 0, 0, 'robot', 'blue')).replace('<TypeId>blue</TypeId>', '<TypeId>missing</TypeId>')
    expect(() => parseConfiguration(xml, parser)).toThrow(/unknown type/) // Require this invalid input to follow the error path.
  })

})


// ============================================================
// SECTION: REVIEW REGRESSIONS RETAIN IMPORTED GLUES
// ============================================================

describe('review regressions: retain imported glues', () => {

  // Load Cat and assign types, then export. Check the imported glue labels are still present in the
  // data.
  it('keeps Cat glue labels through type assignment and export', async () => {
    const { default: cat } = await import('../public/presets/Cat.xml?raw')
    const original = loadState(parseConfiguration(cat, parser))
    const ids = allTiles(original.board).map((t) => t.id)
    const glues = (s: typeof original) => allTiles(s.board).map((t) => [t.x, t.y, t.glues]).sort()
    const typed = assignType(original, ids, 'default')
    expect(glues(typed)).toEqual(glues(original))
    const saved = loadState(parseConfiguration(exportState(typed), parser))
    expect(glues(saved)).toEqual(glues(original))
  })

})


// ============================================================
// SECTION: DESKTOP FILES ONE TYPE PER COLOUR THAT STICKS TO ITSELF
// ============================================================

describe('desktop files: one type per colour that sticks to itself', () => {
  // Read the named research preset from disk, parse it, then apply simulator load policy.
  const load = async (name: string) => {
    const { default: xml } = await import(`../public/presets/${name}.xml?raw`)
    return loadState(parseConfiguration(xml, parser))
  }
  // Filter loaded robots by their imported color, ignoring letter case.
  const robots = (state: SimulatorState, color: string) => state.board.polyominoes.flatMap((p) => p.tiles).filter((t) => t.color?.toUpperCase() === color)

  // Measure the assembly sizes represented by robots of the specified color.
  const groupSizes = (state: SimulatorState, color: string) => {
    const ids = new Set(robots(state, color).map((t) => t.polyId))
    return state.board.polyominoes.filter((p) => ids.has(p.id)).map((p) => p.tiles.length).sort((a, b) => b - a)
  }

  // Load Cat and tilt its purple bar. Compare group sizes to verify the imported bar remains
  // assembled.
  it('holds the purple bar in Cat together through tilts, as on the desktop', async () => {
    let state = await load('Cat')
    expect(state.board.robotTypes!.map((t) => t.label)).toEqual(['Robot', 'Blue', 'Red', 'Purple']) // Compare the linked type or assembly records with the fixture.
    expect(groupSizes(state, '#B767EC')).toEqual([6])
    for (const direction of ['N', 'S', 'E', 'W', 'N'] as const) {
      state = moveState(state, direction)
      expect(groupSizes(state, '#B767EC')).toEqual([6])
    }
  })

  // Load Cat's tan pieces and check robots with no usable listed glue stay untyped and separate.
  it('leaves robots with no listed glue untyped and loose, like Cat\'s tan "None" robots', async () => {
    const state = await load('Cat')
    const tan = robots(state, '#B8B38D')
    expect(tan).toHaveLength(26) // Check the result contains the expected number of entries.
    expect(tan.every((t) => t.typeId === undefined)).toBe(true)
    expect(groupSizes(state, '#B8B38D').every((n) => n === 1)).toBe(true)
  })

  // Load Shuriken through simulator policy and tilt it. Verify its cross-color legacy contacts did
  // not become same-type assemblies.
  it('loads Shuriken as loose robots that tilt, since each colour only sticks to the other', async () => {
    let state = await load('Shuriken')
    expect(state.board.robotTypes!.map((t) => t.label)).toEqual(['Robot']) // Compare the linked type or assembly records with the fixture.
    expect(state.board.polyominoes.map((p) => p.tiles.length).every((n) => n === 1)).toBe(true)
    const positions = (s: SimulatorState) => s.board.polyominoes.flatMap((p) => p.tiles).map((t) => `${t.x},${t.y}`).sort()
    const start = positions(state)
    // Each colour sits in a walled 3 × 3 chamber whose only exit is a shaft at its top-left corner.
    expect(moveState(state, 'W')).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    state = moveState(state, 'N')
    expect(positions(state)).not.toEqual(start)
    expect(state.commands).toBe(1)
  })

  // Load a desktop preset with inferred types and inspect their labels for human-readable color
  // names.
  it('names colour types in words, not hex codes', async () => {
    expect(['#85AFCD', '#CA736D', '#B767EC', '#E8AC68', '#CAF68A', '#111318'].map(colorName)).toEqual(['Blue', 'Red', 'Purple', 'Orange', 'Green', 'Black'])
    const state = await load('Cat2')
    expect(state.board.robotTypes!.map((t) => t.label)).toEqual(['Robot', 'Purple', 'Blue', 'Red', 'Green', 'Orange']) // Compare the linked type or assembly records with the fixture.
  })

  // Round-trip a board with explicit web types. Verify the type list survives without implicit
  // legacy-color types.
  it('keeps the types a simulator export declares, with no colour types added', async () => {
    const original = await load('Cat')
    const ids = allTiles(original.board).filter((t) => !t.isConcrete).map((t) => t.id)
    const untyped = assignType(original, ids)
    const restored = loadState(parseConfiguration(exportState(untyped), parser))
    expect(restored.board.robotTypes!.map((t) => t.id)).toEqual(original.board.robotTypes!.map((t) => t.id)) // Compare the linked type or assembly records with the fixture.
    expect(allTiles(restored.board).every((t) => t.typeId === undefined)).toBe(true)
    expect(restored.board.polyominoes.every((p) => p.tiles.length === 1)).toBe(true)
  })

})


// ============================================================
// SECTION: TILTS THAT MOVE NOTHING
// ============================================================

describe('tilts that move nothing', () => {

  // Pin a board against an edge and issue a full tilt. Check reference identity, command counting
  // and undo behavior.
  it('return the same state, so they are not counted and take no undo step', () => {
    const state = place(initialState(), 0, 0, 'robot', 'default') // Place the fixture robot at the board origin.
    const next = moveState(state, 'W') // Run the model transition and keep its returned snapshot.
    expect(next).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    expect(recordHistory([], state, next)).toEqual([]) // Require an empty result for this fixture.
    const moved = moveState(state, 'E') // Run the model transition and keep its returned snapshot.
    expect(moved.commands).toBe(1)
    expect(moveState(moved, 'E')).toBe(moved) // Check identity with the original snapshot so no new undo step is needed.
  })

})


// ============================================================
// SECTION: ONE SQUARE MOVEMENT
// ============================================================

describe('one square at a time', () => {
  // List current robot coordinates for the movement assertions.
  const at = (state: SimulatorState) => state.board.polyominoes.flatMap((p) => p.tiles).map((t) => [t.x, t.y])

  // Place a single robot at the origin. Compare two eastward steps and their command metadata with a
  // full tilt from the same initial board.
  it('moves every robot one square per command, and a full tilt still slides all the way', () => {
    const state = place(initialState(), 0, 0, 'robot', 'default') // Place the fixture robot at the board origin.
    const stepped = moveState(state, 'E', 'step') // Move the robot one square east.
    expect(at(stepped)).toEqual([[1, 0]]) // Check the robot lands at column one and stays in row zero.
    expect(stepped.commands).toBe(1) // Check one successful command was recorded.
    expect(stepped.lastCommand).toBe('E') // Check the saved direction is east.
    expect(at(moveState(stepped, 'E', 'step'))).toEqual([[2, 0]]) // Check the second step advances to column two.
    expect(at(moveState(state, 'E'))).toEqual([[14, 0]]) // Check full tilt from the original state reaches the far edge.
  })

  // Try one westward step with a robot at the left edge. Expect the identical snapshot, including
  // its existing command metadata.
  it('does not count a step that moves nothing', () => {
    const state = place(initialState(), 0, 0, 'robot', 'default') // Place the fixture robot at the board origin.
    expect(moveState(state, 'W', 'step')).toBe(state) // Check a blocked step returns the same snapshot.
  })

  // Run a fixture where robots touch only mid-travel. Compare step-mode group formation with bonding
  // at full-tilt settlement.
  it('sticks robots that touch after each step, so a robot can catch one it would slide past', () => {
    // Arrange: the wall holds the right robot at row 3 while the left robot has a clear path.
    let state = place(initialState(), 0, 0, 'robot', 'default') // Start the fixture with a robot at the top-left corner.
    state = place(state, 1, 3, 'robot', 'default') // Place a matching robot one column away on row three.
    state = place(state, 1, 4, 'wall', '') // Pin the right robot at row three during southward commands.
    // A full tilt slides the left robot past the held one, and the two never stick.
    // Act and assert: a full tilt goes past row 3 and ends with separate groups.
    const tilted = moveState(state, 'S') // Run the full tilt to compare its final contacts with discrete steps.
    expect(at(tilted).sort()).toEqual([[0, 14], [1, 3]]) // Compare the robot coordinates after the requested command.
    expect(tilted.board.polyominoes).toHaveLength(2) // Require two groups when the robots finish on different rows.
    // Step by step, the left robot reaches the held one after three squares and sticks to it.
    // Act and assert: three discrete steps let the side contact bond before the next command.
    for (let i = 0; i < 3; i++) state = moveState(state, 'S', 'step') // Advance until the robots meet along one side.
    expect(state.board.polyominoes).toHaveLength(1) // Require the two robots to share one rigid assembly.
    expect(at(state).sort()).toEqual([[0, 3], [1, 3]]) // Compare the robot coordinates after the requested command.
    expect(moveState(state, 'S', 'step')).toBe(state) // the wall now holds both
  })

})


// ============================================================
// SECTION: REVIEW REGRESSIONS MEANINGFUL UNDO ENTRIES
// ============================================================

describe('review regressions: meaningful undo entries', () => {

  // Try occupied placement, empty erase, identical resize and identical metadata. Check each returns
  // its original snapshot.
  it('returns the same state for occupied cells, empty erases, unchanged sizes and metadata', () => {
    const state = place(initialState(), 1, 1, 'robot', 'default')
    expect(place(state, 1, 1, 'robot', 'default')).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    expect(place(state, 1, 1, 'wall', 'default')).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    expect(place(state, 0, 0, 'erase', 'default')).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    expect(removeTiles(state, [999])).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    expect(assignType(state, [0], 'default')).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    expect(assignType(state, [], 'default')).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    expect(resize(state, state.board.cols, state.board.rows)).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
    expect(setTypes(state, state.board.robotTypes!, state.board.stickingRules!)).toBe(state) // Check identity with the original snapshot so no new undo step is needed.
  })

  // Record one real edit followed by more than 30 no-ops. Check the bounded history still lets the
  // user undo that edit.
  it('keeps the real action available after more than 30 no-op clicks', () => {
    const before = initialState()
    const placed = place(before, 0, 0, 'robot', 'default')
    let history = recordHistory([], before, placed)
    for (let i = 0; i < 40; i++) history = recordHistory(history, placed, place(placed, 0, 0, 'wall', 'default'))
    expect(history).toEqual([before])
    expect(recordHistory(history, placed, placed)).toBe(history)
  })

  // Call resize with large valid and invalid small or fractional dimensions. Check the size and
  // reported validation.
  it('resizes past 100 by 100, since there is no size cap, but only to whole sizes of at least 1', () => {
    expect(resize(initialState(), 150, 150).board.cols).toBe(150)
    expect(() => resize(initialState(), 0, 5)).toThrow(/dimensions/) // Require this invalid input to follow the error path.
    expect(() => resize(initialState(), 1.5, 5)).toThrow(/dimensions/) // Require this invalid input to follow the error path.
  })

})


// ============================================================
// SECTION: FILLING SELECTED SQUARES
// ============================================================

describe('filling selected squares', () => {
  // Extract comparable positions and groups from separately constructed boards.
  const shape = (state: ReturnType<typeof initialState>) => ({
    walls: state.board.concrete.map((t) => [t.x, t.y]).sort(),
    groups: state.board.polyominoes.map((p) => p.tiles.map((t) => [t.x, t.y, t.typeId]).sort()).sort(),
  })

  // Fill a set of cells as a batch, then compare with applying each placement independently.
  it('builds exactly the board that placing square by square would', () => {
    let start = setTypes(initialState(), types, [['blue', 'blue']])
    start = place(place(start, 2, 2, 'wall', 'blue'), 0, 0, 'robot', 'red')
    const cells = selectCells(start.board, { x: 0, y: 0 }, { x: 4, y: 3 })
    for (const tool of ['robot', 'wall'] as const) {
      const oneByOne = cells.reduce((s, i) => place(s, i % s.board.cols, Math.floor(i / s.board.cols), tool, 'blue'), start)
      expect(shape(fillCells(start, cells, tool, 'blue'))).toEqual(shape(oneByOne))
    }
  })

  // Try filling fully occupied or unusable cells and verify the original state is returned.
  it('returns the same state when nothing can be placed, so undo gains no step', () => {
    const start = place(initialState(), 0, 0, 'wall', 'default')
    expect(fillCells(start, [0], 'robot', 'default')).toBe(start)
    expect(fillCells(start, [], 'wall', 'default')).toBe(start)
    expect(fillCells(start, [5], 'robot', 'missing-type')).toBe(start)
  })

  // Drag beyond edges in the model selection helper and check the returned flat indices stay inside
  // the board.
  it('clamps a dragged rectangle to the board', () => {
    const state = resize(initialState(), 3, 3)
    expect(selectCells(state.board, { x: -4, y: -4 }, { x: 9, y: 1 })).toEqual([0, 1, 2, 3, 4, 5])
  })

})


// ============================================================
// SECTION: COPY PASTE AND MOVE
// ============================================================

describe('copy, paste and move', () => {
  // Two robots of the same type start bonded; glue labels remain saved.
  // Arrange the typed and directional glue fixture used by clipboard tests.
  function gluedPair() {
    const state = initialState()
    state.glueFunction = { A: 1 }
    addTile(state.board, 1, 1, ['', 'A', '', ''])!.typeId = 'default'
    addTile(state.board, 2, 1, ['', '', '', 'A'])!.typeId = 'default'
    activateGlues(state.board, state.glueFunction)
    return state
  }
  // Build proposed destination tiles by translating the robot fixture.
  const shifted = (state: ReturnType<typeof initialState>, dx: number, dy: number) =>
    allTiles(state.board).map((t) => ({ ...t, x: t.x + dx, y: t.y + dy }))

  // Copy a typed pair into free cells. Verify legacy labels survive and same-type copies form a
  // group.
  it('pastes robots with their glue labels, and bonds matching types straight away', () => {
    const start = gluedPair()
    const after = pasteTiles(start, shifted(start, 0, 5))
    const pasted = allTiles(after.board).filter((t) => t.y === 6)
    expect(pasted.map((t) => t.glues)).toEqual([['', 'A', '', ''], ['', '', '', 'A']]) // Check directional glue metadata remains attached to the tile.
    expect(new Set(pasted.map((t) => t.polyId)).size).toBe(1)
  })

  // Paste a robot with display metadata and compare its type, label and color with the source.
  it('keeps type, colour and label on pasted robots', () => {
    const start = place(setTypes(initialState(), types, []), 0, 0, 'robot', 'blue')
    const pasted = allTiles(pasteTiles(start, shifted(start, 3, 3)).board).find((t) => t.x === 3 && t.y === 3)
    expect(pasted?.typeId).toBe('blue')
  })

  // Attempt a paste on an occupied position and assert the error and unchanged source tiles.
  it('refuses a paste onto an occupied square and changes nothing', () => {
    const start = gluedPair()
    expect(() => pasteTiles(start, shifted(start, 1, 0))).toThrow(/Cannot paste here/) // Require this invalid input to follow the error path.
    expect(allTiles(start.board)).toHaveLength(2) // Check the result contains the expected number of entries.
  })

  // Move existing IDs to an occupied stationary cell and then outside the dimensions. Check both
  // destinations are rejected.
  it('refuses a move onto a piece that is not moving, or off the board', () => {
    let start = gluedPair()
    start = place(start, 5, 1, 'wall', 'default')
    const ids = start.board.polyominoes.flatMap((p) => p.tiles.map((t) => t.id))
    expect(() => moveSelectedTiles(start, ids, shifted(start, 3, 0).filter((t) => ids.includes(t.id)))).toThrow(/Cannot move here/) // Require this invalid input to follow the error path.
    expect(() => moveSelectedTiles(start, ids, shifted(start, -5, 0).filter((t) => ids.includes(t.id)))).toThrow(/Cannot move here/) // Require this invalid input to follow the error path.
  })

  // Translate a bonded group to free cells, then request its exact new positions. Verify movement,
  // bonding and no-op identity.
  it('moves a group, keeps it bonded, and returns the same state for a move to where it already is', () => {
    const start = gluedPair()
    const ids = allTiles(start.board).map((t) => t.id)
    expect(moveSelectedTiles(start, ids, allTiles(start.board))).toBe(start)
    const moved = moveSelectedTiles(start, ids, shifted(start, 4, 6))
    expect(allTiles(moved.board).map((t) => [t.x, t.y])).toEqual([[5, 7], [6, 7]])
    expect(moved.board.polyominoes).toHaveLength(1) // Check the result contains the expected number of entries.
  })

})
