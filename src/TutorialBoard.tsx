import type { ReactNode } from 'react'
import { TOOLS, TOOL_LABELS, TUTORIAL_CELLS, TUTORIAL_SIZE } from './tutorialTools'
import { bondStyle } from './bondStyle'
import type { Tool } from './tutorialTools'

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
  const handleCell = (cell: number) => {
    const occupied = robots.includes(cell) || walls.includes(cell)

    if (tool === 'erase') {
      if (occupied) onErase(cell)
      else onBlocked?.('That square is already empty. Click a robot or a wall to erase it.')
      return
    }

    if (occupied) {
      onBlocked?.('That square is taken. Try an empty one.')
      return
    }

    if (tool === 'robot') onPlaceRobot(cell)
    if (tool === 'wall') onPlaceWall(cell)
  }

  // Every tutorial robot is one type, so robots that touch are always stuck together.
  const robotAt = (cell: number, dx: number, dy: number) => {
    const x = (cell % TUTORIAL_SIZE) + dx
    const y = Math.floor(cell / TUTORIAL_SIZE) + dy
    return x >= 0 && y >= 0 && x < TUTORIAL_SIZE && y < TUTORIAL_SIZE && robots.includes(y * TUTORIAL_SIZE + x)
  }

  return (
    <>
      <div className="tutorial-tools">
        <span>[ TOOLS ]</span>

        {TOOLS.map((name) => (
          <button
            key={name}
            type="button"
            disabled={!allowed.includes(name)}
            className={tool === name ? 'active-tool' : ''}
            onClick={() => onSelectTool(name)}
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
            onClick={() => handleCell(cell)}
          ></div>
        ))}
      </div>
      {beside}
      </div>
    </>
  )
}

export default TutorialBoard
