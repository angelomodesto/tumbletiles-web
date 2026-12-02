// Top-level React page and state owner. main.tsx mounts it; App.css styles its shell, landing and
// tutorial. SiteHeader sends navigation events here. App passes live simulator state and undo
// history into Simulator while keeping separate tutorial state.

import { useEffect, useRef, useState } from 'react' // Use hooks to store UI state and synchronize browser effects.
import type { ReactNode } from 'react' // Type for the child content passed to the shared shell
import './App.css' // Load the shared page, tutorial, and editor styles.
import Demo from './Demo.tsx' // Use the guided walkthrough component.
import LandingPreview from './LandingPreview.tsx' // Use the engine-powered landing animation.
import SiteHeader from './SiteHeader.tsx' // Share the navigation component or its route type.
import type { Page } from './SiteHeader.tsx' // Share the navigation component or its route type.
import { hasVisited, markVisited } from './visited' // Read or persist the landing visit preference.
import TutorialBoard from './TutorialBoard.tsx' // Use the grid and tools for hands-on practice.
import TutorialStep from './TutorialStep.tsx' // Use the shared practice lesson frame.
import { TOOLS, TUTORIAL_SIZE } from './tutorialTools' // Share the practice board size and tool definitions.
import type { Tool } from './tutorialTools' // Share the practice board size and tool definitions.
import Simulator from './Simulator' // Use the interactive board editor.
import { initialState } from './simulatorState' // Use the state transitions that wrap the mutable engine.
import type { SimulatorState } from './simulatorState' // Use the state transitions that wrap the mutable engine.
import type { Direction } from './engine' // Use the engine’s public model and board operations.
import { activateGlues, addConcrete, addTile, createBoard, fromIndex, toIndex, tumble } from './engine' // Use the engine’s public model and board operations.


// ============================================================
// SECTION: NAVIGATION
// Purpose: SiteHeader and the landing actions call goHome, goToTutorial or goToSimulator. navigate
// updates the hash address through pushState, then shows the requested page.
// ============================================================

/** Which page the address names: #/tutorial, #/simulator, or the landing page. */
function pageFromHash(): Page {
  return location.hash === '#/simulator' ? 'simulator' : location.hash === '#/tutorial' ? 'tutorial' : 'home' // Decode the two known routes and use the landing page otherwise.
}

// Render the shared shell around the current page and own the two independent board experiences.
function App() {
  // State


  // ============================================================
  // SECTION: APPLICATION AND TUTORIAL STATE
  // Purpose: These flags choose the visible route and the current onboarding phase. Tutorial
  // positions are flat indices; the simulator stores a complete model snapshot.
  // ============================================================

  const [showSimulator, setShowSimulator] = useState(false) // Tracks whether the simulator should be shown
  const [showTutorial, setShowTutorial] = useState(false) // Tracks whether the tutorial should be shown
  const [showDemo, setShowDemo] = useState(false) // Tracks whether the opening animation should be shown
  const [tutorialStep, setTutorialStep] = useState(1) // Tracks which tutorial step the user is currently on
  const [tutorialTool, setTutorialTool] = useState<Tool>('wall') // Tracks which tool is selected during the tutorial
  const [tutorialWallPlaced, setTutorialWallPlaced] = useState(false) // Remembers if the user has placed a wall
  const [tutorialRobotPlaced, setTutorialRobotPlaced] = useState(false) // Remembers if the user has placed a robot
  const [tutorialHasErased, setTutorialHasErased] = useState(false) // Remembers if the user erased an object
  const [tutorialRobots, setTutorialRobots] = useState<number[]>([]) // Stores robots placed on the tutorial board
  const [tutorialWalls, setTutorialWalls] = useState<number[]>([]) // Stores walls placed on the tutorial board
  const [tutorialHasMoved, setTutorialHasMoved] = useState(false) // Track whether the movement lesson has received a command.
  const [tutorialStuckMoved, setTutorialStuckMoved] = useState(false) // A stuck pair has moved as one piece
  const [tutorialHint, setTutorialHint] = useState('') // Explains why the latest practice interaction could not apply
  const [visited, setVisited] = useState(hasVisited) // Initialize landing emphasis from the browser's saved flag.
  const [simulator, setSimulator] = useState(initialState) // Keep the board here so route changes preserve it.
  // Kept here, not in the simulator, so undo survives a visit to the tutorial.
  const [simulatorHistory, setSimulatorHistory] = useState<SimulatorState[]>([]) // Keep undo snapshots with the simulator state.

  /** Shows the landing page. */
  const showHome = () => {
    resetTutorial()
    setShowTutorial(false)
    setShowDemo(false)
    setShowSimulator(false)
  }

  /** Shows onboarding, which starts with the animation. */
  const showOnboarding = () => {
    resetTutorial()
    setShowSimulator(false)
    setShowTutorial(false)
    setShowDemo(true)
  }

  /** Shows the simulator, and remembers that onboarding has been seen. */
  const showSimulatorPage = () => {
    resetTutorial()
    setShowDemo(false)
    setShowTutorial(false)
    setShowSimulator(true)
    markVisited()
    setVisited(true)
  }

  /**
   * Each page has its own address (#/tutorial, #/simulator), so the browser's Back and
   * Forward buttons move between pages inside the app instead of leaving it and losing
   * the board. Opening an address directly shows that page too.
   */
  const show = (page: Page) => (page === 'simulator' ? showSimulatorPage : page === 'tutorial' ? showOnboarding : showHome)()

  // Push a history entry only when the destination changes; route flags still update when reopening
  // the current address.
  const navigate = (page: Page) => {
    const url = page === 'home' ? location.pathname + location.search : `#/${page}` // Use a clean home URL and hash addresses for other routes.
    if (pageFromHash() !== page) window.history.pushState(null, '', url) // Add a browser history entry only for a route change.
    show(page)
  }
  // Pass small callbacks to the shared header and landing buttons so every destination goes through
  // navigate.
  const goHome = () => navigate('home')
  const goToTutorial = () => navigate('tutorial')
  const goToSimulator = () => navigate('simulator')
  useEffect(() => {
    // React to browser Back/Forward and reuse the initial hash to open deep links on mount.
    const onPop = () => show(pageFromHash()) // Use the restored address to choose the screen on Back or Forward.
    if (pageFromHash() !== 'home') onPop()
    window.addEventListener('popstate', onPop) // Subscribe to history navigation while App is mounted.
    return () => window.removeEventListener('popstate', onPop) // Remove the matching listener on unmount.
    // Runs once: show() only sets state, so the first render's copy is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Edits live only in this tab, so ask before the tab is closed, reloaded or left.
  useEffect(() => {
    if (!simulatorHistory.length) return // Attach the exit warning only while the history contains an edit.

    // Attach the leave-page guard while an undoable edit exists. Browser navigation inside the app
    // preserves the state in this component.
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn) // Remove this subscription when the effect is cleaned up.
  }, [simulatorHistory.length])

  /**
   * Every screen is returned through here, so the header occupies exactly the
   * same position on all of them rather than sitting inside each page's own
   * container and inheriting its padding.
   */
  const shell = (current: Page, content: ReactNode) => (
    <div className="app-shell">
      <SiteHeader
        current={current}
        onHome={goHome}
        onTutorial={goToTutorial}
        onSimulator={goToSimulator}
      />
      <main className="app-main">{content}</main>
    </div>
  )


  // ============================================================
  // SECTION: TUTORIAL SYSTEM
  // Purpose: Reset the tutorial when opening a page. Changing practice steps preserves the latest
  // board while selecting the tool required by that step.
  // ============================================================

  /** Puts the tutorial back to its first step with an empty board. */
  const resetTutorial = () => {
    setTutorialStep(1) // Return to the first practice lesson.
    setTutorialRobots([]) // Reset the practice robots.
    setTutorialWalls([]) // Reset the practice walls independently of the simulator.
    setTutorialHasMoved(false)
    setTutorialStuckMoved(false)
    setTutorialWallPlaced(false)
    setTutorialRobotPlaced(false)
    setTutorialHasErased(false)
    setTutorialTool('wall')
    setTutorialHint('')
  }

  /** Leaves for the landing page. */
  const leaveTutorial = goHome

  /** Leaves straight for the simulator, from any step. */
  const skipToSimulator = goToSimulator

  /** Starts the tutorial again from step 1. */
  const restartTutorial = () => resetTutorial()

  /** The only tool each hands-on step allows. Step 5 unlocks all of them. */
  const TOOL_FOR_STEP: Record<number, Tool> = { 2: 'wall', 3: 'robot', 4: 'erase' }

  /**
   * Moves to a tutorial step and selects that step's tool, so the toolbar always
   * matches what the instructions ask for.
   */
  const goToTutorialStep = (step: number) => {
    setTutorialStep(step)
    setTutorialHint('') // A hint belongs to the step that produced it
    const tool = TOOL_FOR_STEP[step] // Look up the forced tool for the requested lesson.
    if (tool !== undefined) setTutorialTool(tool) // Keep the selection on lessons without a forced tool.
  }


  // ============================================================
  // SECTION: TUTORIAL MOVEMENT AND BONDING
  // Purpose: Rebuild a practice board from the flat robot and wall lists, activate same-type bonds,
  // run tumble, then turn the new robot coordinates back into indices for TutorialBoard.
  // ============================================================

  /**
   * Moves the tutorial's robots with the same engine and rules the simulator uses: one
   * robot type, and robots of the same type stick when they touch. So the steps show
   * the real model rather than an approximation.
   */
  const applyTutorialMove = (direction: Direction) => {
    const board = createBoard(TUTORIAL_SIZE, TUTORIAL_SIZE) // Build a temporary engine board from practice indices.
    board.robotTypes = [{ id: 'default', label: 'Robot', color: '#111318' }]
    board.stickingRules = [['default', 'default']]
    board.bondingMode = 'same-type'

    tutorialWalls.forEach((cell) => {
      const { x, y } = fromIndex(cell, TUTORIAL_SIZE) // Convert a practice cell to engine coordinates.
      addConcrete(board, x, y) // Place the indexed obstacle in the temporary engine board.
    })

    tutorialRobots.forEach((cell) => {
      const { x, y } = fromIndex(cell, TUTORIAL_SIZE) // Convert a practice cell to engine coordinates.
      const tile = addTile(board, x, y) // Place an independent robot before bonding.
      if (tile) tile.typeId = 'default' // Give practice robots the one shared type.
    })

    // Every robot is one type and bonds never break, so touching robots are always stuck.
    activateGlues(board, {}) // Form starting groups before measuring which move together.
    const stuck = board.polyominoes.filter((poly) => poly.tiles.length > 1).flatMap((poly) => poly.tiles) // Find robots already in assemblies larger than one.
    // Remember coordinates of robots already joined before the command. Step 6 completes when those
    // same tiles change position.
    const stuckBefore = stuck.map((tile) => tile.x + ',' + tile.y).join(' ') // Record the original positions of those same tile objects.
    tumble(board, direction, { glueFunction: {} }) // Apply the real engine's full tilt to the practice board.
    if (tutorialStep === 6 && stuck.length && stuck.map((tile) => tile.x + ',' + tile.y).join(' ') !== stuckBefore) setTutorialStuckMoved(true) // Finish the sticking lesson only if a previously bonded group moves.

    setTutorialRobots(
      board.polyominoes.flatMap((poly) => poly.tiles.map((tile) => toIndex(tile, TUTORIAL_SIZE))),
    )
    setTutorialHasMoved(true) // Records that the step is done
  }

  /** Movement controls, laid out like arrow keys. Steps 5 and 6 show them beside the board. */
  const tutorialArrows = (
    <div className="arrow-pad">
      <button type="button" onClick={() => applyTutorialMove('N')}>↑</button>
      <button type="button" onClick={() => applyTutorialMove('W')}>←</button>
      <button type="button" onClick={() => applyTutorialMove('S')}>↓</button>
      <button type="button" onClick={() => applyTutorialMove('E')}>→</button>
    </div>
  )


  // ============================================================
  // SECTION: TUTORIAL KEYBOARD SHORTCUTS
  // Purpose: Dispatch window arrow keys only in movement lessons. The listener reads the current
  // callback from a ref so it sees the latest board.
  // ============================================================

  /**
   * Handles one arrow key, using whatever is on the board right now. Returns
   * whether the key was used, so the page only stops scrolling when it was.
   */
  const handleArrow = (direction: Direction): boolean => {
    if (showTutorial && (tutorialStep === 5 || tutorialStep === 6)) {
      applyTutorialMove(direction)
      return true
    }

    return false
  }

  // The listener is attached once, but it must always see the current board.
  // Refreshing the ref after each render lets the listener use the latest
  // board and lesson while keeping a single keyboard subscription.
  const handleArrowRef = useRef(handleArrow) // Keep a mutable reference for the long-lived key listener.

  useEffect(() => {
    handleArrowRef.current = handleArrow // Refresh the listener's target after each render.
  })

  useEffect(() => { // Listens for keyboard arrow key presses
    const DIRECTION_KEYS: Record<string, Direction> = {
      ArrowUp: 'N',
      ArrowRight: 'E',
      ArrowDown: 'S',
      ArrowLeft: 'W',
    }

    // Translate a key to a compass direction and prevent page scrolling only when the tutorial
    // handles it.
    const handleKeyDown = (event: KeyboardEvent) => {
      // Never steal a key from a field the viewer is typing in.
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return

      const direction = DIRECTION_KEYS[event.key] // Translate an arrow event into a simulator direction.
      if (direction !== undefined) {
        if (handleArrowRef.current(direction)) {
          event.preventDefault() // Prevents the page from scrolling
        }
        return
      }


    }

    window.addEventListener('keydown', handleKeyDown) // Starts listening for key presses

    return () => {
      window.removeEventListener('keydown', handleKeyDown) // Stops listening when no longer needed
    }
  }, [])



// Tutorial page
  // The animation plays before the tutorial, so a new visitor sees the model
  // run once before being asked to build a board themselves.


  // ============================================================
  // SECTION: TUTORIAL WALKTHROUGH AND PRACTICE
  // Purpose: Demo's Continue callback enters practice. TutorialStep manages the common frame while
  // App supplies board callbacks and completion flags.
  // ============================================================

  if (showDemo) {
    return shell('tutorial', (
        <Demo
          onDone={() => {
            setShowDemo(false) // Ends the animation
            setShowTutorial(true) // Hands over to the interactive steps
          }}
          onSkip={goToSimulator} /* Straight to the simulator */
        />
      ))
  }

if (showTutorial) {
  return shell('tutorial', (
    <div className="tutorial-page"> {/* Main tutorial page */}

      <h1>Tumble Tiles Tutorial</h1> {/* Tutorial page title */}

      <p>
        Learn how to use the Tumble Tiles simulator step by step.
      </p> {/* Short description of the tutorial */}

      <div className="tutorial-content"> {/* Holds the current tutorial step */}

        {tutorialStep === 1 && (
          <TutorialStep
            step={1}
            title="What you will do"
            instruction="Build a small board, move everything on it with one command, and see robots of the same type stick together."
            done
            successText="Ready when you are."
            onBack={/* Let the parent decide what to show when the viewer goes back. */ leaveTutorial}
            onNext={/* Advance via the parent’s lesson navigation callback. */ () => goToTutorialStep(2)}
            onSkip={/* Open the simulator directly from this screen. */ skipToSimulator}
          />
        )}


        {tutorialStep === 2 && (
          <TutorialStep
            step={2}
            title="Place a wall"
            instruction="Click an empty square to place a wall. Walls never move."
            done={tutorialWallPlaced}
            successText="Wall placed. It will stay exactly there."
            hint={tutorialHint}
            onBack={/* Let the parent decide what to show when the viewer goes back. */ () => goToTutorialStep(1)}
            onNext={/* Advance via the parent’s lesson navigation callback. */ () => goToTutorialStep(3)}
            onSkip={/* Open the simulator directly from this screen. */ skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              walls={tutorialWalls}
              tool={tutorialTool}
              allowed={['wall']}
              onSelectTool={setTutorialTool}
              onPlaceRobot={() => {}}
              onPlaceWall={(cell) => {
                setTutorialWalls([...tutorialWalls, cell]) // Places a wall
                setTutorialWallPlaced(true) // Records that the step is done
                setTutorialHint('') // Clears any earlier hint
              }}
              onErase={() => {}}
              onBlocked={/* Report why an attempted edit could not be carried out. */ setTutorialHint}
            />
          </TutorialStep>
        )}


        {tutorialStep === 3 && (
          <TutorialStep
            step={3}
            title="Place a robot"
            instruction="Click an empty square to place a robot. Your wall is still there."
            done={tutorialRobotPlaced}
            successText="Robot placed. Add more if you like."
            hint={tutorialHint}
            onBack={/* Let the parent decide what to show when the viewer goes back. */ () => goToTutorialStep(2)}
            onNext={/* Advance via the parent’s lesson navigation callback. */ () => goToTutorialStep(4)}
            onSkip={/* Open the simulator directly from this screen. */ skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              walls={tutorialWalls}
              tool={tutorialTool}
              allowed={['robot']}
              onSelectTool={setTutorialTool}
              onPlaceRobot={(cell) => {
                setTutorialRobots([...tutorialRobots, cell]) // Places a robot
                setTutorialRobotPlaced(true) // Records that the step is done
                setTutorialHint('')
              }}
              onPlaceWall={() => {}}
              onErase={() => {}}
              onBlocked={/* Report why an attempted edit could not be carried out. */ setTutorialHint}
            />
          </TutorialStep>
        )}


        {tutorialStep === 4 && (
          <TutorialStep
            step={4}
            title="Erase something"
            instruction="Click a robot or a wall to take it off the board."
            done={tutorialHasErased}
            successText="Erased. Put it back if you want it."
            hint={tutorialHint}
            onBack={/* Let the parent decide what to show when the viewer goes back. */ () => goToTutorialStep(3)}
            onNext={/* Advance via the parent’s lesson navigation callback. */ () => goToTutorialStep(5)}
            onSkip={/* Open the simulator directly from this screen. */ skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              walls={tutorialWalls}
              tool={tutorialTool}
              allowed={['erase']}
              onSelectTool={setTutorialTool}
              onPlaceRobot={() => {}}
              onPlaceWall={() => {}}
              onErase={(cell) => {
                setTutorialRobots(tutorialRobots.filter((c) => c !== cell)) // Removes a robot
                setTutorialWalls(tutorialWalls.filter((c) => c !== cell)) // Removes a wall
                setTutorialHasErased(true) // Records that the step is done
                setTutorialHint('')
              }}
              onBlocked={/* Report why an attempted edit could not be carried out. */ setTutorialHint}
            />
          </TutorialStep>
        )}


        {tutorialStep === 5 && (
          <TutorialStep
            step={5}
            title="Move the robots"
            instruction="Press an arrow, or use the arrow keys. Every robot moves at once."
            done={tutorialHasMoved}
            successText="They stopped at a wall, an edge, or another robot."
            hint={tutorialHint}
            onBack={/* Let the parent decide what to show when the viewer goes back. */ () => goToTutorialStep(4)}
            onNext={/* Advance via the parent’s lesson navigation callback. */ () => goToTutorialStep(6)}
            onSkip={/* Open the simulator directly from this screen. */ skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              walls={tutorialWalls}
              tool={tutorialTool}
              allowed={TOOLS}
              onSelectTool={setTutorialTool}
              onPlaceRobot={(cell) => setTutorialRobots([...tutorialRobots, cell])}
              onPlaceWall={(cell) => setTutorialWalls([...tutorialWalls, cell])}
              onErase={(cell) => {
                setTutorialRobots(tutorialRobots.filter((c) => c !== cell))
                setTutorialWalls(tutorialWalls.filter((c) => c !== cell))
              }}
              onBlocked={/* Report why an attempted edit could not be carried out. */ setTutorialHint}
              beside={tutorialArrows}
            />
          </TutorialStep>
        )}


        {tutorialStep === 6 && (
          <TutorialStep
            step={6}
            title="Touching robots stick"
            instruction="Every robot here is the same type. Robots of the same type stick when they touch, then move as one piece. Tilt until two robots touch, then tilt again."
            done={tutorialStuckMoved}
            successText="They moved together. Stuck robots are drawn as one solid piece."
            hint={tutorialHint}
            onBack={/* Let the parent decide what to show when the viewer goes back. */ () => goToTutorialStep(5)}
            onNext={/* Advance via the parent’s lesson navigation callback. */ () => goToTutorialStep(7)}
            onSkip={/* Open the simulator directly from this screen. */ skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              walls={tutorialWalls}
              tool={tutorialTool}
              allowed={TOOLS}
              onSelectTool={setTutorialTool}
              onPlaceRobot={(cell) => setTutorialRobots([...tutorialRobots, cell])}
              onPlaceWall={(cell) => setTutorialWalls([...tutorialWalls, cell])}
              onErase={(cell) => {
                setTutorialRobots(tutorialRobots.filter((c) => c !== cell))
                setTutorialWalls(tutorialWalls.filter((c) => c !== cell))
              }}
              onBlocked={/* Report why an attempted edit could not be carried out. */ setTutorialHint}
              beside={tutorialArrows}
            />
          </TutorialStep>
        )}


        {tutorialStep === 7 && (
          <TutorialStep
            step={7}
            title="That is the whole model"
            instruction="One command moves every robot until something stops it, and touching robots of the same type stick together. The simulator works the same way, with bigger boards and saved configurations. There you can give robots different types, and only robots of the same type stick."
            done
            successText="Tutorial complete."
            footer={
              <div className="tutorial-nav">
                <button type="button" onClick={() => goToTutorialStep(6)}>
                  ← Back
                </button>

                <button type="button" className="tutorial-button" onClick={skipToSimulator}>
                  Open Simulator →
                </button>

                <button type="button" className="tutorial-skip" onClick={restartTutorial}>
                  Replay tutorial
                </button>
              </div>
            }
          />
        )}

      </div> {/* Closes tutorial content */}

    </div> /* Closes tutorial page */
  ))
}


  // ============================================================
  // SECTION: OPENING THE SIMULATOR
  // Purpose: Pass the live board and undo setters to Simulator. Returning to this route remounts
  // editor controls and reuses the board and history.
  // ============================================================

  if (showSimulator) return shell('simulator', <Simulator state={simulator} setState={setSimulator} history={simulatorHistory} setHistory={setSimulatorHistory} />)


 // ============================================================
 // SECTION: LANDING PAGE
 // Purpose: Render the hero buttons and LandingPreview. visited.ts decides which button receives the
 // primary styling.
 // ============================================================

 // Landing page
  return shell('home', (
    <>
      <section id="center" className="landing-page"> {/* Main landing page section */}

        <div className="landing-hero"> {/* Headline and actions */}

          <div className="landing-intro"> {/* The one thing to read first */}
            <h1>Tumble Tiles</h1>
            <p className="landing-lede">
              Give one command. Every robot moves at once.
            </p>
            <p className="landing-description">
              An interactive simulator for the Tumble Tiles model of algorithmic self-assembly,
              built with the Algorithmic Self-Assembly Research Group at UTRGV.
            </p>
          </div>

          <div className="landing-buttons"> {/* Primary action first, secondary beside it */}
            {/* Both are always offered; only which one dominates changes. */}
            <button
              type="button"
              className={visited ? 'simulator-button landing-secondary' : 'tutorial-button landing-primary'}
              onClick={/* Dispatch this control through its click handler. */ goToTutorial}
            >
              Start Tutorial
            </button>

            <button
              type="button"
              className={visited ? 'tutorial-button landing-primary' : 'simulator-button landing-secondary'}
              onClick={/* Dispatch this control through its click handler. */ goToSimulator}
            >
              Open Simulator
            </button>
          </div>

        </div>

        <LandingPreview />

      </section>

    </>
  ))
}

export default App // Expose the component to the screen that renders it.
