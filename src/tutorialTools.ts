/** The three editing tools, in the order the simulator shows them. */
export const TOOLS = ['robot', 'wall', 'erase'] as const

export type Tool = (typeof TOOLS)[number]

/** The tutorial practice board is square, the same shape as the demo's. */
export const TUTORIAL_SIZE = 8
export const TUTORIAL_CELLS = TUTORIAL_SIZE * TUTORIAL_SIZE

/** Label shown on each tool's button. */
export const TOOL_LABELS: Record<Tool, string> = {
  robot: 'Robot',
  wall: 'Wall',
  erase: 'Erase',
}

/** Colour of the one robot type in the tutorial. Black is kept for robots with no type. */
export const TUTORIAL_TYPE_COLOR = '#3578d4'

const at = (x: number, y: number) => y * TUTORIAL_SIZE + x

/**
 * The prepared board for the sticking step. Tilting right makes each pair touch: the blue
 * pair (one type) sticks and the black pair (no type) does not. Tilting down, the ledge
 * under the right-hand robot of each pair holds the blue piece whole, while the black
 * robots come apart.
 */
export const STICKING_BOARD = {
  typed: [at(2, 0), at(5, 0)],
  untyped: [at(2, 2), at(5, 2)],
  walls: [at(7, 1), at(7, 3)],
}
