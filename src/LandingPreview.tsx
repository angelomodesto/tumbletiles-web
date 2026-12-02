// Landing-page animation embedded by App. Uses demo/frames.ts with a separate miniature script and
// App.css mini-board styles. Its timer and reduced-motion preference select the displayed snapshot.

import { useEffect, useMemo, useState } from 'react' // Use hooks to cache frame data and control playback.
import type { DemoScript } from './demo/frames' // Use the engine-generated animation frame data.
import { buildDemoFrames } from './demo/frames' // Use the engine-generated animation frame data.


// ============================================================
// SECTION: LANDING PREVIEW SCRIPT
// Purpose: Define the initial pieces and two commands this looping example plays.
// ============================================================

/**
 * A small board for the landing page. Short enough that the whole loop plays
 * in a few seconds, but with walls placed so robots visibly stop against them
 * as well as against each other.
 */
const LANDING_SCRIPT: DemoScript = {
  cols: 6,
  rows: 6,
  walls: [
    { x: 2, y: 4 },
    { x: 4, y: 1 },
  ],
  robots: [
    { x: 1, y: 0 },
    { x: 3, y: 0 },
    { x: 5, y: 2 },
    { x: 2, y: 3 },
  ],
  commands: ['W', 'S'],
}

const ARROWS = [
  { direction: 'N', glyph: '↑' },
  { direction: 'W', glyph: '←' },
  { direction: 'S', glyph: '↓' },
  { direction: 'E', glyph: '→' },
] as const

/**
 * One line that stays true at every frame of the loop, so the text never
 * changes while the board is moving.
 */
const CAPTION = 'Every robot slides until a wall, an edge, or another robot stops it.'

/** How long the finished board is held before the loop starts again. */
const RESTART_PAUSE = 1800

/**
 * Plays the model on a loop: the board is built, commands are applied, and the
 * matching arrow lights up as the robots slide. The frames come from the same
 * builder the tutorial animation uses, so this cannot drift from the model.
 */
function LandingPreview() {


  // ============================================================
  // SECTION: LANDING PREVIEW PLAYBACK
  // Purpose: Build frames once per mount and advance by the frame delay. Pause on the final board
  // before restarting; reduced motion displays the final board.
  // ============================================================

  const frames = useMemo(() => buildDemoFrames(LANDING_SCRIPT), []) // Precompute the landing animation using its own script.
  const [index, setIndex] = useState(0) // Track the current frame without rerunning the model.

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

  // With reduced motion the settled board is shown instead of a loop.
  const frame = reducedMotion ? frames[frames.length - 1] : frames[index] // Show the last settled board when reduced motion is enabled.

  useEffect(() => { // Synchronize render state with the playback timer.
    if (reducedMotion) return // Skip the animation timer when motion is reduced.

    const last = index >= frames.length - 1 // Detect when to pause before restarting the loop.
    const timer = setTimeout(
      () => setIndex(last ? 0 : index + 1),
      last ? RESTART_PAUSE : frames[index].hold,
    )

    return () => clearTimeout(timer) // Clear the pending frame advance when the effect changes.
  }, [index, frames, reducedMotion])


  // ============================================================
  // SECTION: LANDING PREVIEW RENDERING
  // Purpose: Turn the frame's flat positions into lookup sets and highlight the direction currently
  // shown.
  // ============================================================

  const cells = LANDING_SCRIPT.cols * LANDING_SCRIPT.rows // Draw one cell for every column and row combination.
  const robots = new Set(frame.robots) // Look up whether a flat cell index contains this kind of piece.
  const walls = new Set(frame.walls) // Look up whether a flat cell index contains this kind of piece.

  return ( // Return the DOM structure this component should render.
    <section className="landing-preview" aria-label="How the model works">
      <div className="landing-preview-stage">
        <div
          className="mini-board"
          style={{
            gridTemplateColumns: `repeat(${LANDING_SCRIPT.cols}, 32px)`,
            gridTemplateRows: `repeat(${LANDING_SCRIPT.rows}, 32px)`,
          }}
          aria-hidden="true"
        >
          {Array.from({ length: cells }).map((_, cell) => (
            <div
              key={cell}
              className={
                'mini-cell' +
                (robots.has(cell) ? ' robot' : '') +
                (walls.has(cell) ? ' wall' : '')
              }
            ></div>
          ))}
        </div>

        <div className="arrow-pad mini-pad" aria-hidden="true">
          {ARROWS.map(({ direction, glyph }) => (
            <span
              key={direction}
              className={frame.direction === direction ? 'active-tool' : undefined}
            >
              {glyph}
            </span>
          ))}
        </div>
      </div>

      <p className="landing-preview-caption">{CAPTION}</p>
    </section>
  )
}

export default LandingPreview // Expose the component to the screen that renders it.
