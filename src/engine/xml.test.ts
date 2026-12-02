// Parser, board-conversion and serializer tests using xmldom, inline XML, and the Cat research
// preset. Checks individual XML fields and model behavior after conversion.

import { describe, it, expect } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import { DOMParser } from '@xmldom/xmldom' // Supply XML parsing when the test runs outside the browser.
import type { XmlParser } from './xml' // Use XML parsing, export, or board conversion.
import {
  ConfigurationError,
  configurationToBoard,
  parseConfiguration,
  robotCells,
  serializeConfiguration,
  wallCells,
} from './xml'
import { tumble } from './step' // Use the engine’s discrete step or full tilt.
// Loaded through Vite so the test does not need node's file system.
import cat from '../../public/presets/Cat.xml?raw' // Load a bundled XML fixture as text for this test.

/** The node test environment has no DOMParser, so one is supplied. */
const parser = new DOMParser() as unknown as XmlParser

// Parse fixture XML and convert it into an engine board for assertions.
function board(xml: string) {
  return configurationToBoard(parseConfiguration(xml, parser))
}

const SMALL = `<TileConfiguration>
  <BoardSize height="5" width="5" />
  <GlueFunction>
    <Function><Labels L1="N" /><Strength>1</Strength></Function>
  </GlueFunction>
  <TileData>
    <Tile><Location x="1" y="1" /><NorthGlue>0</NorthGlue><SouthGlue>0</SouthGlue><EastGlue>N</EastGlue><WestGlue>0</WestGlue><Concrete>False</Concrete></Tile>
    <Tile><Location x="2" y="1" /><NorthGlue>0</NorthGlue><SouthGlue>0</SouthGlue><EastGlue>0</EastGlue><WestGlue>N</WestGlue><Concrete>False</Concrete></Tile>
    <Tile><Location x="4" y="4" /><NorthGlue>0</NorthGlue><SouthGlue>0</SouthGlue><EastGlue>0</EastGlue><WestGlue>0</WestGlue><Concrete>True</Concrete></Tile>
  </TileData>
</TileConfiguration>`


// ============================================================
// SECTION: XML IMPORT AND VALIDATION
// ============================================================

describe('reading a configuration', () => {

  // Parse the inline desktop fixture and check its width and height become cols and rows.
  it('reads the board size', () => {
    const config = parseConfiguration(SMALL, parser) // Parse the fixture with the same reader used by the simulator.
    expect(config.cols).toBe(5)
    expect(config.rows).toBe(5)
  })

  // Parse the fixture's GlueFunction and verify the named strengths.
  it('reads the glue function', () => {
    expect(parseConfiguration(SMALL, parser).glueFunction).toEqual({ N: 1 }) // Check that the engine receives the expected label strength data.
  })

  // Read concrete and movable tile entries and check their flags.
  it('separates robots from walls', () => {
    const config = parseConfiguration(SMALL, parser) // Parse the fixture with the same reader used by the simulator.
    expect(config.tiles.filter((t) => t.isConcrete)).toHaveLength(1) // Check the result contains the expected number of entries.
    expect(config.tiles.filter((t) => !t.isConcrete)).toHaveLength(2) // Check the result contains the expected number of entries.
  })

  // Parse a face whose desktop label is 0 and expect an empty engine glue.
  it('treats a glue of "0" as no glue', () => {
    const tile = parseConfiguration(SMALL, parser).tiles[0] // Parse the fixture with the same reader used by the simulator.
    expect(tile.glues).toEqual(['', 'N', '', '']) // Check directional glue metadata remains attached to the tile.
  })

  // Parse XML without the expected board structure and expect a ConfigurationError.
  it('rejects a file that is not a configuration', () => {
    expect(() => parseConfiguration('<html><body>no</body></html>', parser)).toThrow( // Require this invalid input to follow the error path.
      ConfigurationError,
    )
  })

  // Parse dimensions above 100 on both axes and check they are accepted.
  it('accepts boards larger than 100 by 100, since there is no size cap', () => {
    const big = SMALL.replace('height="5" width="5"', 'height="250" width="250"')
    expect(parseConfiguration(big, parser)).toMatchObject({ cols: 250, rows: 250 })
  })

  // Feed an outside coordinate to parsing and check the position is discarded.
  it('ignores tiles outside the board', () => {
    const stray = SMALL.replace('x="4" y="4"', 'x="40" y="40"')
    expect(parseConfiguration(stray, parser).tiles).toHaveLength(2) // Check the result contains the expected number of entries.
  })

})


// ============================================================
// SECTION: CONFIGURATION TO BOARD
// ============================================================

describe('turning a configuration into a board', () => {

  // Build a board from the fixture and inspect the fixed wall and movable tile coordinates.
  it('places walls and robots where the file says', () => {
    const b = board(SMALL)
    expect(wallCells(b).sort((x, y) => x - y)).toEqual([24])
    expect(robotCells(b).sort((x, y) => x - y)).toEqual([6, 7])
  })

  // Convert neighboring matching labels and check they enter the same assembly.
  it('bonds tiles whose glues match, so they move as one', () => {
    const b = board(SMALL)
    expect(b.polyominoes).toHaveLength(1) // Check the result contains the expected number of entries.
    expect(b.polyominoes[0].tiles).toHaveLength(2) // Check the result contains the expected number of entries.
  })

  // Convert unglued neighbors and verify they start in separate groups.
  it('keeps unglued tiles separate', () => {
    const unglued = SMALL.replace(/<EastGlue>N<\/EastGlue>/, '<EastGlue>0</EastGlue>')
    expect(board(unglued).polyominoes).toHaveLength(2) // Check the result contains the expected number of entries.
  })

})


// ============================================================
// SECTION: XML EXPORT ROUND TRIP
// ============================================================

describe('writing a configuration', () => {

  // Serialize known tile coordinates, parse the result and compare tile data.
  it('survives a round trip without losing tiles', () => {
    const xml = serializeConfiguration(5, 5, [
      { cell: 6, isConcrete: false, glues: ['', 'N', '', ''] },
      { cell: 24, isConcrete: true },
    ])
    const config = parseConfiguration(xml, parser) // Parse the fixture with the same reader used by the simulator.

    expect(config.cols).toBe(5)
    expect(config.tiles).toHaveLength(2) // Check the result contains the expected number of entries.
    expect(config.tiles.find((t) => !t.isConcrete)?.glues).toEqual(['', 'N', '', '']) // Check directional glue metadata remains attached to the tile.
  })

  // Export with a smaller board than the storage width and check off-board positions are omitted.
  it('leaves out tiles that sit outside the board', () => {
    // Stored on a 15 wide grid but exported as 10 wide: x=14 must not be written.
    const xml = serializeConfiguration(10, 10, [{ cell: 14, isConcrete: false }], 15)
    expect(xml).not.toContain('x="14"') // Check the result includes this expected entry.
    expect(parseConfiguration(xml, parser).tiles).toHaveLength(0) // Check the result contains the expected number of entries.
  })

})


// ============================================================
// SECTION: RESEARCH PRESET COMPATIBILITY
// ============================================================

describe('the vendored research configurations', () => {

  // Read the bundled Cat XML and verify the declared board dimensions.
  it('loads Cat at its published size', () => {
    const config = parseConfiguration(cat, parser) // Parse the fixture with the same reader used by the simulator.
    expect([config.cols, config.rows]).toEqual([45, 45])
  })

  // Parse Cat and check it includes glue strengths.
  it('reads its glue function', () => {
    expect(parseConfiguration(cat, parser).glueFunction).toEqual({ N: 1, E: 1, S: 1, W: 1 }) // Check that the engine receives the expected label strength data.
  })

  // Parse Cat and verify both wall and robot records appear.
  it('has both robots and walls', () => {
    const b = board(cat)
    expect(robotCells(b).length).toBeGreaterThan(0)
    expect(wallCells(b).length).toBeGreaterThan(0)
  })

  // Convert Cat using engine glue policy and compare total robot tiles with assembled group count.
  it('assembles into fewer polyominoes than it has tiles, because glues bond', () => {
    const b = board(cat)
    const tiles = b.polyominoes.reduce((n, p) => n + p.tiles.length, 0)
    expect(b.polyominoes.length).toBeLessThan(tiles)
  })

  // Move the converted Cat board and assert all robot coordinates stay in bounds.
  it('keeps every robot on the board through a command', () => {
    const b = board(cat)
    const before = robotCells(b).length
    tumble(b, 'S')
    expect(robotCells(b)).toHaveLength(before) // Check the result contains the expected number of entries.
  })

})


// ============================================================
// SECTION: DESKTOP-COMPATIBLE BLANK LABELS
// ============================================================

describe('desktop-compatible blank labels', () => {

  // Round-trip empty labels and a label needing XML escaping; inspect the encoded and decoded forms.
  it('writes zero for absent and empty labels and keeps nonempty labels escaped', () => {
    for (const label of [undefined, '']) {
      const xml = serializeConfiguration(2, 2, [{ cell: 0, isConcrete: false, label }])
      expect(xml).toContain('<Label>0</Label>') // Check the result includes this expected entry.
      expect(parseConfiguration(xml, parser).tiles[0].label).toBe('0')
    }
    const imported = parseConfiguration(SMALL, parser) // Parse the fixture with the same reader used by the simulator.
    expect(imported.tiles[0].label).toBe('')
    const xml = serializeConfiguration(5, 5, imported.tiles.map((t) => ({ ...t, cell: t.y * 5 + t.x })))
    expect(xml.match(/<Label>0<\/Label>/g)).toHaveLength(3) // Check the result contains the expected number of entries.
    const named = serializeConfiguration(2, 2, [{ cell: 0, isConcrete: false, label: 'A & <B>' }])
    expect(parseConfiguration(named, parser).tiles[0].label).toBe('A & <B>')
  })

})


// ============================================================
// SECTION: SKIPPED TILES
// ============================================================

describe('skipped tiles', () => {

  // Give parsing missing and outside locations; compare the skipped count and accepted tile list.
  it('counts tiles with no location or outside the board', () => {
    const xml = `<TileConfiguration><BoardSize height="3" width="3" /><TileData>
      <Tile><Location x="1" y="1" /></Tile><Tile><Location x="3" y="0" /></Tile><Tile><Location x="-1" y="0" /></Tile><Tile></Tile>
    </TileData></TileConfiguration>`
    const config = parseConfiguration(xml, parser) // Parse the fixture with the same reader used by the simulator.
    expect(config.tiles).toHaveLength(1) // Check the result contains the expected number of entries.
    expect(config.skipped).toBe(3)
  })

})
