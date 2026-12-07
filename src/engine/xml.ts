import type { Board, GlueFunction, Glues, RobotType, StickingRule } from './types'
import { NO_GLUES, addConcrete, addTile, createBoard, fromIndex, toIndex } from './board'
import { DEFAULT_TEMPERATURE, activateGlues } from './glue'

/** A tile as it appears in a TumbleTiles .xml configuration. */
export interface ConfigTile {
  x: number // column
  y: number // row
  glues: Glues // glue labels, N, E, S, W
  isConcrete: boolean // true for a wall
  typeId?: string // robot type id, if any
  color?: string // color from the file
  label?: string // text label from the file
  assembly?: number // saved group number: robots with the same number were stuck together
}

/** A whole configuration, as written by the TumbleTiles desktop application. */
export interface Configuration {
  cols: number // board width
  rows: number // board height
  /** Strength of each glue label, read from the file's GlueFunction. */
  glueFunction: GlueFunction // strength of each glue label
  tiles: ConfigTile[] // the robots and walls
  robotTypes?: RobotType[] // robot types saved in the file
  stickingRules?: StickingRule[] // sticking rules saved in the file
  /** Tiles the file lists but that could not be read: no location, or outside the board. */
  skipped?: number // how many tiles had to be left out
}

/** Anything that can turn a string of XML into a document. */
export interface XmlParser {
  parseFromString(text: string, type: 'application/xml'): Document // turns a string of XML into a document
}

/** Thrown when a file is not a configuration we can use. */
export class ConfigurationError extends Error {} // an error meaning the file isn't a usable board

function textOf(parent: Element, tag: string): string {
  // the text inside the first <tag>, or '' if it is missing
  return parent.getElementsByTagName(tag)[0]?.textContent?.trim() ?? ''
}

/**
 * Reads a .xml configuration. Glue labels are kept, which is what lets a
 * construction from the research hold together when it is moved; reading only
 * positions would load it as a pile of loose tiles.
 */
export function parseConfiguration(
  xmlText: string,
  parser: XmlParser = new DOMParser() as XmlParser,
): Configuration {
  const doc = parser.parseFromString(xmlText, 'application/xml') // turn the text into an XML document

  // the parser marks broken XML with a parsererror element
  if (doc.getElementsByTagName('parsererror').length > 0) throw new ConfigurationError('Malformed XML.')

  const boardSize = doc.getElementsByTagName('BoardSize')[0] // find the board size element
  if (boardSize === undefined) { // without it, this isn't a board file
    // so refuse the file
    throw new ConfigurationError('This file has no BoardSize, so it is not a board configuration.')
  } // end of the size check

  const cols = Number(boardSize.getAttribute('width')) // width as a number
  const rows = Number(boardSize.getAttribute('height')) // height as a number

  // both must be positive whole numbers
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) {
    throw new ConfigurationError('This board has no usable size.') // otherwise refuse the file
  } // end of the size check

  // GlueFunction lists each label and how strongly it bonds.
  // an empty table with no built-in keys
  const glueFunction: GlueFunction = Object.create(null) as GlueFunction
  const functions = doc.getElementsByTagName('Function') // every glue entry in the file
  for (let i = 0; i < functions.length; i++) { // go through them
    const label = functions[i].getElementsByTagName('Labels')[0]?.getAttribute('L1') // the glue label
    const strength = Number(textOf(functions[i], 'Strength')) // its strength
    // keep only entries with a label and a numeric strength
    if (label !== null && label !== undefined && label !== '' && Number.isFinite(strength)) {
      glueFunction[label] = strength // store it
    } // end of this entry
  } // end of the glue entries

  // Only TileData holds tiles that are on the board; PreviewTiles are the
  // editor's palette and have no position.
  const tileData = doc.getElementsByTagName('TileData')[0] // the element that holds the board's tiles
  const tiles: ConfigTile[] = [] // tiles read so far
  let skipped = 0 // tiles that had to be left out

  if (tileData !== undefined) { // a file may have no tiles at all
    const tileNodes = tileData.getElementsByTagName('Tile') // every tile element

    for (let i = 0; i < tileNodes.length; i++) { // go through them
      const tile = tileNodes[i] // this tile
      const location = tile.getElementsByTagName('Location')[0] // where it is
      if (location === undefined) { skipped++; continue } // no location: count it and move on

      const x = Number(location.getAttribute('x')) // column
      const y = Number(location.getAttribute('y')) // row

      // off the board or not a whole number: count it and move on
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= cols || y < 0 || y >= rows) { skipped++; continue }

      // A glue of "0" means no glue, which is how the desktop app writes a blank.
      const glue = (tag: string) => { // helper: read one side's glue label
        const label = textOf(tile, tag) // the text in the file
        return label === '0' ? '' : label // "0" becomes no glue
      } // end of the helper

      tiles.push({ // store the tile
        x, // column
        y, // row
        // glues in N, E, S, W order
        glues: [glue('NorthGlue'), glue('EastGlue'), glue('SouthGlue'), glue('WestGlue')],
        isConcrete: textOf(tile, 'Concrete') === 'True', // wall or robot
        // accept only a six-digit hex color
        color: /^[0-9a-f]{6}$/i.test(textOf(tile, 'Color')) ? '#' + textOf(tile, 'Color') : undefined,
        label: textOf(tile, 'Label'), // text label
        typeId: textOf(tile, 'TypeId') || undefined, // type id, or none
        // saved group number, if it is a number
        assembly: /^\d+$/.test(textOf(tile, 'Assembly')) ? Number(textOf(tile, 'Assembly')) : undefined,
      }) // end of the tile
    } // end of the tiles
  } // end of the tile data

  const robotTypes: RobotType[] = [] // robot types read so far
  const typeNodes = doc.getElementsByTagName('RobotType') // every type element
  for (let i = 0; i < typeNodes.length; i++) { // go through them
    const id = typeNodes[i].getAttribute('id') ?? '' // id
    const label = typeNodes[i].getAttribute('label') ?? '' // name
    const color = typeNodes[i].getAttribute('color') ?? '' // color
    // needs an id, a name, a real color and an id not used before
    if (!id || !label.trim() || !/^#[0-9a-f]{6}$/i.test(color) || robotTypes.some((t) => t.id === id)) {
      throw new ConfigurationError('Invalid or duplicate robot type.') // otherwise refuse the file
    } // end of the check
    robotTypes.push({ id, label, color }) // keep the type
  } // end of the types
  const stickingRules: StickingRule[] = [] // sticking rules read so far
  const rules = doc.getElementsByTagName('Sticking') // every rule element
  for (let i = 0; i < rules.length; i++) { // go through them
    const a = rules[i].getAttribute('a') ?? '' // first type
    const b = rules[i].getAttribute('b') ?? '' // second type
    if (![a, b].every((id) => robotTypes.some((t) => t.id === id))) { // both must be types that exist
      // otherwise refuse the file
      throw new ConfigurationError('A sticking rule refers to an unknown robot type.')
    } // end of the check
    stickingRules.push([a, b]) // keep the rule
  } // end of the rules
  // a robot must not name a type that doesn't exist
  if (tiles.some((tile) => tile.typeId && !robotTypes.some((t) => t.id === tile.typeId))) {
    throw new ConfigurationError('A robot refers to an unknown type.') // otherwise refuse the file
  } // end of the check
  // return everything read; include the skipped count only if above 0
  return { cols, rows, glueFunction, tiles, robotTypes, stickingRules, ...(skipped ? { skipped } : {}) }
}

/**
 * Builds a board from a configuration and bonds any tiles whose glues match, so
 * a construction arrives already assembled into its polyominoes.
 */
export function configurationToBoard(config: Configuration): Board {
  const board = createBoard(config.cols, config.rows) // an empty board of the right size
  board.robotTypes = structuredClone(config.robotTypes ?? []) // copy the types onto the board
  board.stickingRules = structuredClone(config.stickingRules ?? []) // copy the rules onto the board

  // Walls first, so a tile can never be placed on one.
  for (const tile of config.tiles) { // go through the tiles
    if (tile.isConcrete) addConcrete(board, tile.x, tile.y) // add each wall
  } // end of the walls

  for (const tile of config.tiles) { // then go through the tiles again
    if (!tile.isConcrete) { // robots only
      const added = addTile(board, tile.x, tile.y, tile.glues) // add it as a group of one
      // give it its type, color and label
      if (added) Object.assign(added, { typeId: tile.typeId, color: tile.color, label: tile.label })
    } // end of this robot
  } // end of the robots

  // Rebuild the saved groups: robots with the same assembly number become one group again.
  const assemblies = new Map<number, number>() // saved number -> group id on this board
  for (const tile of config.tiles) { // go through the tiles
    // walls and unsaved tiles have no group to rebuild
    if (tile.isConcrete || tile.assembly === undefined) continue
    // the group that holds this robot
    const poly = board.polyominoes.find((p) => p.tiles.some((t) => t.x === tile.x && t.y === tile.y))
    if (!poly) continue // skip it if it wasn't placed
    const previous = assemblies.get(tile.assembly) // a group already made for this number
    const target = board.polyominoes.find((p) => p.id === previous) // find it on the board
    if (target && target !== poly) { // another group already exists for this number
      for (const t of poly.tiles) { t.polyId = target.id; target.tiles.push(t) } // move these robots into it
      board.polyominoes = board.polyominoes.filter((p) => p !== poly) // and remove the old group
    } else assemblies.set(tile.assembly, poly.id) // first robot with this number: remember its group
  } // end of the tiles
  // finally, stick anything else that touches and may stick
  activateGlues(board, config.glueFunction, DEFAULT_TEMPERATURE)
  return board // the finished board
}

/** One tile on its way out to a file. */
export interface ExportTile {
  cell: number // position as one number: row times width, plus column
  isConcrete: boolean // true for a wall
  typeId?: string // type id
  color?: string // color
  label?: string // label
  assembly?: number // saved group number
  glues?: Glues // glue labels
}

/**
 * Writes a configuration in the same shape the desktop application reads.
 * Tiles outside the board are left out, so a file always matches its own
 * BoardSize and survives a round trip.
 */
export function serializeConfiguration(
  cols: number,
  rows: number,
  tiles: ExportTile[],
  storageWidth: number = cols,
  glueFunction: GlueFunction = {},
  robotTypes: RobotType[] = [],
  stickingRules: StickingRule[] = [],
): string {
  // Replace characters that would break the XML; & goes first so nothing is escaped twice.
  const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;') // the other characters
  const tileXml = tiles // build the XML for every tile
    // turn each cell number back into x and y
    .map((tile) => ({ ...tile, ...fromIndex(tile.cell, storageWidth) }))
    .filter((tile) => tile.x < cols && tile.y < rows) // drop tiles outside the board
    .map((tile) => { // one XML block per tile
      const glues = tile.glues ?? NO_GLUES // its glues, or none
      const label = (value: string) => (value === '' ? '0' : escape(value)) // an empty glue is written as "0"

      // This tile's XML. Everything inside the backticks is the file's own text, so it can't hold comments.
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
    }) // end of one tile
    .join('\n') // one tile block after another

  // The whole file: board size, glue strengths, types, rules, then the tiles. The text inside the
  // backticks is written to the file exactly as it is.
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

/** Reads the robot positions out of a board as flat cell indices. */
export function robotCells(board: Board): number[] {
  return board.polyominoes.flatMap((poly) => // every group of robots
    // each robot's position as one number (not used by the screens)
    poly.tiles.map((tile) => toIndex(tile, board.cols)),
  ) // end of the list
}

/** Reads the wall positions out of a board as flat cell indices. */
export function wallCells(board: Board): number[] {
  // each wall's position as one number (not used by the screens)
  return board.concrete.map((tile) => toIndex(tile, board.cols))
}
