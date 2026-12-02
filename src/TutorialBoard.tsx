// Tutorial React board and tool strip, rendered by App.tsx inside TutorialStep. Receives flat robot
// and wall positions and sends cell and tool events back to App. App.css styles the tutorial grid
// and bondStyle.ts supplies contact styling.

import type { ReactNode } from 'react' // Type the child content the component can render.
import { TOOLS, TOOL_LABELS, TUTORIAL_CELLS, TUTORIAL_SIZE } from './tutorialTools' // Share the practice board size and tool definitions.
import { bondStyle } from './bondStyle' // Use the shared styling for bonded and separate robots.
import type { Tool } from './tutorialTools' // Share the practice board size and tool definitions.


// ============================================================
// SECTION: TUTORIAL BOARD INPUTS
// Purpose: App owns positions and tool availability. Callbacks report placements, erasure and
// blocked actions.
// ============================================================

interface TutorialBoardProps {
  robots: number[]
  walls: number[]
  tool: Tool
  /** Tools this step allows. The rest are shown but disabled, so the lock is visible. */
  allowed: readonly Tool[]
  onSelectTool: (tool: Tool) => void
  onPlaceRobot: (cell: number) => void
  onPlaceWall: (cell: number) => void
  onErase: (cell: number) => void
  /** Called when a click could not do anything, with the reason to show. */
  onBlocked?: (reason: string) => void
  /** Shown to the right of the board, such as the arrow pad. It wraps below on narrow screens. */
  beside?: ReactNode
}

/**
 * The toolbar and practice board shared by every hands-on tutorial step. Each
 * step passes the tools it allows, so the board can only be used the way the
 * instructions describe.
 */
function TutorialBoard({
  robots,
  walls,
  tool,
  allowed,
  onSelectTool,
  onPlaceRobot,
  onPlaceWall,
  onErase,
  onBlocked,
  beside,
}: TutorialBoardProps) {


  // ============================================================
  // SECTION: TUTORIAL PLACEMENT AND ERASURE
  // Purpose: Route the clicked flat index based on occupancy and the active tool. Send a helpful
  // hint when the requested action cannot apply.
  // ============================================================

  const handleCell = (cell: number) => {
    const occupied = robots.includes(cell) || walls.includes(cell) // Guard both placement and erase using the practice position arrays.

    if (tool === 'erase') { // Use erase-specific validity rules before considering placement.
      if (occupied) onErase(cell) // Keep a placement from replacing a robot or wall.
      else onBlocked?.('That square is already empty. Click a robot or a wall to erase it.')
      return
    }

    if (occupied) { // Keep a placement from replacing a robot or wall.
      onBlocked?.('That square is taken. Try an empty one.')
      return
    }

    if (tool === 'robot') onPlaceRobot(cell) // Report a new robot to the App-owned practice state.
    if (tool === 'wall') onPlaceWall(cell) // Report a new wall to the App-owned practice state.
  }


  // ============================================================
  // SECTION: TUTORIAL BOND RENDERING
  // Purpose: Decode the cell index, offset by one neighbor and check bounds before looking up its
  // index. This keeps the left and right edges from wrapping across rows.
  // ============================================================

  // Every tutorial robot is one type, so robots that touch are always stuck together.
  const robotAt = (cell: number, dx: number, dy: number) => {
    const x = (cell % TUTORIAL_SIZE) + dx // Decode the current column before applying the neighbor offset.
    const y = Math.floor(cell / TUTORIAL_SIZE) + dy // Decode the current row before applying the neighbor offset.
    return x >= 0 && y >= 0 && x < TUTORIAL_SIZE && y < TUTORIAL_SIZE && robots.includes(y * TUTORIAL_SIZE + x) // Check boundaries before testing for a neighboring robot.
  }

  return ( // Return the DOM structure this component should render.
    <>
      <div className="tutorial-tools">
        <span>[ TOOLS ]</span>

        {TOOLS.map((name) => (
          <button
            key={name}
            type="button"
            disabled={/* Prevent interaction until its current prerequisites are met. */ !allowed.includes(name)}
            className={tool === name ? 'active-tool' : ''}
            onClick={/* Dispatch this control through its click handler. */ () => onSelectTool(name)}
          >
            {TOOL_LABELS[name]}
          </button>
        ))}
      </div>

      <div className="tutorial-play">
      <div className="tutorial-board">
        {Array.from({ length: TUTORIAL_CELLS }).map((_, cell) => (
          <div
            key={cell}
            className={
              'tutorial-cell' +
              (robots.includes(cell) ? ' robot' : '') +
              (walls.includes(cell) ? ' wall' : '')
            }
            style={robots.includes(cell) ? bondStyle('var(--color-robot)', {
              n: robotAt(cell, 0, -1), e: robotAt(cell, 1, 0), s: robotAt(cell, 0, 1), w: robotAt(cell, -1, 0),
            }, 3) : undefined}
            onClick={/* Dispatch this control through its click handler. */ () => handleCell(cell)}
          ></div>
        ))}
      </div>
      {beside}
      </div>
    </>
  )
}

export default TutorialBoard // Expose the component to the screen that renders it.
