// Shared tutorial constants. App.tsx uses the tools and board width to dispatch lessons and rebuild
// practice movement; TutorialBoard.tsx uses them to render tool buttons and the 8 x 8 grid.


// ============================================================
// SECTION: TUTORIAL TOOLS AND BOARD DIMENSIONS
// Purpose: Derive the Tool union from the tuple and the flat cell count from the square board width.
// ============================================================

/** The three editing tools, in the order the simulator shows them. */
export const TOOLS = ['robot', 'wall', 'erase'] as const

export type Tool = (typeof TOOLS)[number] // Derive valid tool names from the button list.

/** The tutorial practice board is square, the same shape as the demo's. */
export const TUTORIAL_SIZE = 8
export const TUTORIAL_CELLS = TUTORIAL_SIZE * TUTORIAL_SIZE // Compute the number of flat positions on the square practice board.

/** Label shown on each tool's button. */
export const TOOL_LABELS: Record<Tool, string> = {
  robot: 'Robot',
  wall: 'Wall',
  erase: 'Erase',
}
