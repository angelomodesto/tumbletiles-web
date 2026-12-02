// Engine serialization boundary. Parses desktop or web XML into Configuration records for
// Simulator.tsx, PresetGallery.tsx and BoardPreview.tsx. simulatorState.ts uses board conversion and
// serialization for editable state and export.

import type { Board, GlueFunction, Glues, RobotType, StickingRule } from './types' // Share the engine model and compass offsets.
import { NO_GLUES, addConcrete, addTile, createBoard, fromIndex, toIndex } from './board' // Use placement, occupancy, or coordinate helpers.
import { DEFAULT_TEMPERATURE, activateGlues } from './glue' // Use the engine’s bonding rules and assembly operations.


// ============================================================
// SECTION: CONFIGURATION TYPES
// Purpose: Store parsed coordinates and optional web metadata in plain objects. XmlParser lets
// browser and Node tests supply different DOM parsers.
// ============================================================

/** A tile as it appears in a TumbleTiles .xml configuration. */
export interface ConfigTile {
  x: number // Zero-based column measured from the left edge.
  y: number // Zero-based row measured from the top edge.
  glues: Glues
  isConcrete: boolean // Identifies a fixed wall rather than a movable robot.
  typeId?: string // Optional reference to a robot type definition.
  color?: string
  label?: string
  assembly?: number
}

/** A whole configuration, as written by the TumbleTiles desktop application. */
export interface Configuration {
  cols: number // Number of columns in the board.
  rows: number // Number of rows in the board.
  /** Strength of each glue label, read from the file's GlueFunction. */
  glueFunction: GlueFunction // Map each glue label to its numeric bond contribution.
  tiles: ConfigTile[]
  robotTypes?: RobotType[]
  stickingRules?: StickingRule[]
  /** Tiles the file lists but that could not be read: no location, or outside the board. */
  skipped?: number
}

/** Anything that can turn a string of XML into a document. */
export interface XmlParser {
  parseFromString(text: string, type: 'application/xml'): Document
}

/** Thrown when a file is not a configuration we can use. */
export class ConfigurationError extends Error {}


// ============================================================
// SECTION: XML IMPORT AND CONFIGURATION VALIDATION
// Purpose: Read text tags and validate board dimensions, type definitions, and references. Missing
// or off-board tile locations increase the skipped count.
// ============================================================

function textOf(parent: Element, tag: string): string {
  return parent.getElementsByTagName(tag)[0]?.textContent?.trim() ?? ''
}

/**
 * Reads a .xml configuration. Glue labels are kept, which is what lets a
 * construction from the research hold together when it is moved; reading only
 * positions would load it as a pile of loose tiles.
 */
export function parseConfiguration(
  xmlText: string, // Configuration text read from the file or fixture.
  parser: XmlParser = new DOMParser() as XmlParser, // DOM parser used to read the XML string.
): Configuration {
  const doc = parser.parseFromString(xmlText, 'application/xml') // Parse configuration text as XML with the supplied parser.

  if (doc.getElementsByTagName('parsererror').length > 0) throw new ConfigurationError('Malformed XML.')

  const boardSize = doc.getElementsByTagName('BoardSize')[0] // Find the required dimensions element.
  if (boardSize === undefined) {
    throw new ConfigurationError('This file has no BoardSize, so it is not a board configuration.')
  }

  const cols = Number(boardSize.getAttribute('width')) // Convert the width attribute to the engine's column count.
  const rows = Number(boardSize.getAttribute('height')) // Convert the height attribute to the engine's row count.

  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) { // Require positive whole-number dimensions.
    throw new ConfigurationError('This board has no usable size.')
  }

  // GlueFunction lists each label and how strongly it bonds.
  // Use a dictionary without inherited properties so a file's glue labels are treated as keys.
  const glueFunction: GlueFunction = Object.create(null) as GlueFunction // Keep label names separate from inherited JavaScript properties.
  const functions = doc.getElementsByTagName('Function')
  for (let i = 0; i < functions.length; i++) {
    const label = functions[i].getElementsByTagName('Labels')[0]?.getAttribute('L1')
    const strength = Number(textOf(functions[i], 'Strength')) // Parse the strength numerically so zero is preserved.
    if (label !== null && label !== undefined && label !== '' && Number.isFinite(strength)) {
      glueFunction[label] = strength
    }
  }

  // Only TileData holds tiles that are on the board; PreviewTiles are the
  // editor's palette and have no position.
  const tileData = doc.getElementsByTagName('TileData')[0] // Read placed tiles from TileData.
  const tiles: ConfigTile[] = [] // Collect locations and metadata for usable tile records.
  let skipped = 0 // Count tile records that cannot be read onto the board.

  if (tileData !== undefined) {
    const tileNodes = tileData.getElementsByTagName('Tile')

    for (let i = 0; i < tileNodes.length; i++) {
      const tile = tileNodes[i]
      const location = tile.getElementsByTagName('Location')[0] // Read a tile's board position element.
      if (location === undefined) { skipped++; continue } // Count and skip a tile without a location element.

      const x = Number(location.getAttribute('x')) // Read the tile's column coordinate.
      const y = Number(location.getAttribute('y')) // Read the tile's row coordinate.

      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= cols || y < 0 || y >= rows) { skipped++; continue } // Count and skip fractional or off-board coordinates.

      // A glue of "0" means no glue, which is how the desktop app writes a blank.
      const glue = (tag: string) => {
        const label = textOf(tile, tag)
        return label === '0' ? '' : label // Translate the desktop marker to an empty engine glue label.
      }

      tiles.push({
        x,
        y,
        glues: [glue('NorthGlue'), glue('EastGlue'), glue('SouthGlue'), glue('WestGlue')],
        isConcrete: textOf(tile, 'Concrete') === 'True',
        color: /^[0-9a-f]{6}$/i.test(textOf(tile, 'Color')) ? '#' + textOf(tile, 'Color') : undefined,
        label: textOf(tile, 'Label'),
        typeId: textOf(tile, 'TypeId') || undefined, // Read the optional reference to a declared web robot type.
        assembly: /^\d+$/.test(textOf(tile, 'Assembly')) ? Number(textOf(tile, 'Assembly')) : undefined, // Accept a numeric assembly tag as a saved group ID.
      })
    }
  }

  // Optional web metadata is accepted alongside desktop TileData and directional glues.
  const robotTypes: RobotType[] = [] // Collect the optional web type definitions.
  const typeNodes = doc.getElementsByTagName('RobotType')
  for (let i = 0; i < typeNodes.length; i++) {
    const id = typeNodes[i].getAttribute('id') ?? ''
    const label = typeNodes[i].getAttribute('label') ?? ''
    const color = typeNodes[i].getAttribute('color') ?? ''
    if (!id || !label.trim() || !/^#[0-9a-f]{6}$/i.test(color) || robotTypes.some((t) => t.id === id)) {
      throw new ConfigurationError('Invalid or duplicate robot type.')
    }
    robotTypes.push({ id, label, color })
  }
  const stickingRules: StickingRule[] = [] // Collect XML pairs only after reading the declared types.
  const rules = doc.getElementsByTagName('Sticking')
  for (let i = 0; i < rules.length; i++) {
    const a = rules[i].getAttribute('a') ?? ''
    const b = rules[i].getAttribute('b') ?? ''
    if (![a, b].every((id) => robotTypes.some((t) => t.id === id))) { // Require both rule endpoints to reference known types.
      throw new ConfigurationError('A sticking rule refers to an unknown robot type.')
    }
    stickingRules.push([a, b])
  }
  if (tiles.some((tile) => tile.typeId && !robotTypes.some((t) => t.id === tile.typeId))) {
    throw new ConfigurationError('A robot refers to an unknown type.')
  }
  return { cols, rows, glueFunction, tiles, robotTypes, stickingRules, ...(skipped ? { skipped } : {}) }
}


// ============================================================
// SECTION: CONFIGURATION TO BOARD
// Purpose: Place walls first, then robots; restore declared groups by assembly number and activate
// engine bonding. Simulator loadState then rebuilds groups under its same-type rule.
// ============================================================

/**
 * Builds a board from a configuration and bonds any tiles whose glues match, so
 * a construction arrives already assembled into its polyominoes.
 */
export function configurationToBoard(config: Configuration): Board {
  const board = createBoard(config.cols, config.rows) // Allocate a mutable board matching the imported dimensions.
  board.robotTypes = structuredClone(config.robotTypes ?? []) // Keep the loaded board metadata independent of parsed records.
  board.stickingRules = structuredClone(config.stickingRules ?? []) // Give the engine its own copy of the imported rule pairs.

  // Walls first, so a tile can never be placed on one.
  for (const tile of config.tiles) {
    if (tile.isConcrete) addConcrete(board, tile.x, tile.y) // Install walls before movable tiles compete for cells.
  }

  for (const tile of config.tiles) {
    if (!tile.isConcrete) {
      const added = addTile(board, tile.x, tile.y, tile.glues) // Use the placement guard to reject occupied robot locations.
      if (added) Object.assign(added, { typeId: tile.typeId, color: tile.color, label: tile.label })
    }
  }

  // Maps each serialized assembly number to a live assembly ID assigned by the engine.
  const assemblies = new Map<number, number>() // Map serialized IDs to assemblies created on this board.
  for (const tile of config.tiles) {
    if (tile.isConcrete || tile.assembly === undefined) continue // Restore explicit groups only for robots carrying saved membership.
    const poly = board.polyominoes.find((p) => p.tiles.some((t) => t.x === tile.x && t.y === tile.y))
    if (!poly) continue
    const previous = assemblies.get(tile.assembly)
    const target = board.polyominoes.find((p) => p.id === previous) // Find the live group already assigned to this saved ID.
    if (target && target !== poly) { // Merge with the group already created for this saved ID.
      for (const t of poly.tiles) { t.polyId = target.id; target.tiles.push(t) }
      board.polyominoes = board.polyominoes.filter((p) => p !== poly)
    } else assemblies.set(tile.assembly, poly.id)
  }
  activateGlues(board, config.glueFunction, DEFAULT_TEMPERATURE) // Check compatible contacts using the engine's import policy.
  return board // Hand the populated mutable board to the caller.
}


// ============================================================
// SECTION: XML EXPORT
// Purpose: Decode flat cells using their storage width, filter against the exported dimensions, and
// emit desktop XML plus optional web metadata.
// ============================================================

/** One tile on its way out to a file. */
export interface ExportTile {
  cell: number
  isConcrete: boolean // Identifies a fixed wall rather than a movable robot.
  typeId?: string // Optional reference to a robot type definition.
  color?: string
  label?: string
  assembly?: number
  glues?: Glues
}

/**
 * Writes a configuration in the same shape the desktop application reads.
 * Tiles outside the board are left out, so a file always matches its own
 * BoardSize and survives a round trip.
 */
export function serializeConfiguration(
  cols: number, // Number of columns in the board.
  rows: number, // Number of rows in the board.
  tiles: ExportTile[],
  storageWidth: number = cols, // Original row width used to decode stored cell indices.
  glueFunction: GlueFunction = {}, // Map each glue label to its numeric bond contribution.
  robotTypes: RobotType[] = [],
  stickingRules: StickingRule[] = [],
): string {
  // Escape ampersands first so a value such as A&B survives as A&amp;B when the XML is parsed again.
  const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;') // Protect text and attributes from XML markup characters.
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
  // Serialization writes compass tags by name, using 0 for empty glue labels. xml.test.ts and
  // simulatorState.test.ts cover round trips.
  const tileXml = tiles
    .map((tile) => ({ ...tile, ...fromIndex(tile.cell, storageWidth) })) // Decode each selected flat position with the stored row width.
    .filter((tile) => tile.x < cols && tile.y < rows) // Omit positions beyond the exported width or height.
    .map((tile) => {
      const glues = tile.glues ?? NO_GLUES // Use blank faces when no glue tuple was supplied.
      const label = (value: string) => (value === '' ? '0' : escape(value)) // Serialize blank labels as the desktop marker and escape other text.

      return `    <Tile>
      <Location x="${tile.x}" y="${tile.y}" />
      <Color>${tile.color?.replace('#', '') ?? (tile.isConcrete ? '686868' : '85AFCD')}</Color>
      <NorthGlue>${label(glues[0])}</NorthGlue>
      <SouthGlue>${label(glues[2])}</SouthGlue>
      <EastGlue>${label(glues[1])}</EastGlue>
      <WestGlue>${label(glues[3])}</WestGlue>
      <Concrete>${tile.isConcrete ? 'True' : 'False'}</Concrete>
      <Label>${label(tile.label ?? '')}</Label>${tile.typeId ? `
      <TypeId>${escape(tile.typeId)}</TypeId>` : ''}${tile.assembly !== undefined ? `
      <Assembly>${tile.assembly}</Assembly>` : ''}
    </Tile>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<TileConfiguration>
  <BoardSize height="${rows}" width="${cols}" />
  <GlueFunction>${Object.entries(glueFunction).map(([label, strength]) => `
    <Function><Labels L1="${escape(label)}" /><Strength>${strength}</Strength></Function>`).join('')}
  </GlueFunction>
  <RobotTypes>${robotTypes.map((t) => `
    <RobotType id="${escape(t.id)}" label="${escape(t.label)}" color="${escape(t.color)}" />`).join('')}
  </RobotTypes>
  <StickingRules>${stickingRules.map(([a, b]) => `
    <Sticking a="${escape(a)}" b="${escape(b)}" />`).join('')}
  </StickingRules>
  <PreviewTiles />
  <TileData>
${tileXml}
  </TileData>
</TileConfiguration>
`
}


// ============================================================
// SECTION: EXTRACTING FLAT CELL POSITIONS
// Purpose: Export board-to-list helpers for tests and callers that use row-major cell numbers.
// ============================================================

/** Reads the robot positions out of a board as flat cell indices. */
export function robotCells(board: Board): number[] {
  return board.polyominoes.flatMap((poly) => // Hand the populated mutable board to the caller.
    poly.tiles.map((tile) => toIndex(tile, board.cols)),
  )
}

/** Reads the wall positions out of a board as flat cell indices. */
export function wallCells(board: Board): number[] {
  return board.concrete.map((tile) => toIndex(tile, board.cols)) // Hand the populated mutable board to the caller.
}
