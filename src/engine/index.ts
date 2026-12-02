// Engine public API. Re-exports model types and board, glue and movement helpers for App.tsx,
// simulatorState.ts and demo/frames.ts. XML has its own entry point in xml.ts.


// ============================================================
// SECTION: ENGINE PUBLIC API
// Purpose: Keep callers on one import surface for the data model, placement, coordinate helpers,
// bonding and movement.
// ============================================================

export type {
  Board,
  Direction,
  GlueFunction,
  Glues,
  Polyomino,
  Position,
  Tile,
} from './types' // Expose the shared board shapes or direction vectors.
export { DELTA } from './types' // Expose the shared board shapes or direction vectors.
export {
  CONCRETE_POLY_ID,
  NO_GLUES,
  addConcrete,
  addConcretes,
  addPolyomino,
  addTile,
  addTiles,
  createBoard,
  fromIndex,
  inBounds,
  occupancy,
  tileAt,
  toIndex,
} from './board' // Expose creation, placement, occupancy, and coordinate helpers.
export {
  DEFAULT_GLUE_FUNCTION,
  DEFAULT_TEMPERATURE,
  activateGlues,
  canJoin,
  join,
} from './glue' // Expose the engine’s glue policies and merge operations.
export { step, tumble } from './step' // Expose the discrete step and full-tilt entry points.
export type { TumbleOptions } from './step' // Expose this type through the engine’s public API.
