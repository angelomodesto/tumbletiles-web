import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react' // Lets the page use state and respond to keyboard controls
import './App.css'
import Demo from './Demo.tsx'
import LandingPreview from './LandingPreview.tsx'
import SiteHeader from './SiteHeader.tsx'
import type { Page } from './SiteHeader.tsx'
import { hasVisited, markVisited } from './visited'
import TutorialBoard from './TutorialBoard.tsx'
import TutorialStep from './TutorialStep.tsx'
import { STICKING_BOARD, TOOLS, TUTORIAL_SIZE, TUTORIAL_TYPE_COLOR } from './tutorialTools'
import type { Tool } from './tutorialTools'
import Simulator from './Simulator'
import { initialState } from './simulatorState'
import type { SimulatorState } from './simulatorState'
import type { Direction } from './engine'
import { activateGlues, addConcrete, addTile, createBoard, fromIndex, toIndex, tumble } from './engine'

/** Which page the address names: #/tutorial, #/simulator, or the landing page. */
function pageFromHash(): Page {
  return location.hash === '#/simulator' ? 'simulator' : location.hash === '#/tutorial' ? 'tutorial' : 'home'
}

function App() {
  // State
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
  const [tutorialHasMoved, setTutorialHasMoved] = useState(false) // has the user tilted the board yet?
  const [tutorialTyped, setTutorialTyped] = useState<number[]>([]) // Robots with the tutorial's one type (blue)
  const [tutorialBlackTouched, setTutorialBlackTouched] = useState(false) // The black robots have touched
  const [tutorialSticking, setTutorialSticking] = useState(false) // Seen: blue pair held, black pair came apart
  const [tutorialHint, setTutorialHint] = useState('') // Explains why a click did nothing // Tracks whether the user has moved the tutorial robot
  const [visited, setVisited] = useState(hasVisited) // has this browser seen the onboarding before?
  // the simulator's board, kept here so it survives page changes
  const [simulator, setSimulator] = useState(initialState)
  // Kept here, not in the simulator, so undo survives a visit to the tutorial.
  // the simulator's undo history
  const [simulatorHistory, setSimulatorHistory] = useState<SimulatorState[]>([])

  /** Shows the landing page. */
  const showHome = () => {
    resetTutorial() // start the tutorial fresh next time
    setShowTutorial(false) // hide the tutorial
    setShowDemo(false) // hide the animation
    setShowSimulator(false) // hide the simulator
  }

  /** Shows onboarding, which starts with the animation. */
  const showOnboarding = () => {
    resetTutorial() // start the tutorial fresh
    setShowSimulator(false) // hide the simulator
    setShowTutorial(false) // the tutorial comes after the animation
    setShowDemo(true) // show the animation first
  }

  /** Shows the simulator, and remembers that onboarding has been seen. */
  const showSimulatorPage = () => {
    resetTutorial() // start the tutorial fresh next time
    setShowDemo(false) // hide the animation
    setShowTutorial(false) // hide the tutorial
    setShowSimulator(true) // show the simulator
    markVisited() // remember that onboarding was seen in this browser
    setVisited(true) // and update the page now
  }

  /**
   * Each page has its own address (#/tutorial, #/simulator), so the browser's Back and
   * Forward buttons move between pages inside the app instead of leaving it and losing
   * the board. Opening an address directly shows that page too.
   */
  // show a page by name
  const show = (page: Page) => (page === 'simulator' ? showSimulatorPage : page === 'tutorial' ? showOnboarding : showHome)()
  const navigate = (page: Page) => {
    // the address for that page
    const url = page === 'home' ? location.pathname + location.search : `#/${page}`
    // add it to the browser history, unless we're already there
    if (pageFromHash() !== page) window.history.pushState(null, '', url)
    show(page) // then show it
  }
  const goHome = () => navigate('home') // header link: home
  const goToTutorial = () => navigate('tutorial') // header link: tutorial
  const goToSimulator = () => navigate('simulator') // header link: simulator
  useEffect(() => {
    const onPop = () => show(pageFromHash()) // Back/Forward: show the page the address names
    if (pageFromHash() !== 'home') onPop() // opening a page's address directly shows it
    window.addEventListener('popstate', onPop) // listen for Back and Forward
    return () => window.removeEventListener('popstate', onPop) // stop listening when the app closes
    // Runs once: show() only sets state, so the first render's copy is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Edits live only in this tab, so ask before the tab is closed, reloaded or left.
  useEffect(() => {
    if (!simulatorHistory.length) return // no edits yet: nothing to lose
    // ask the browser to confirm leaving
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault() }
    window.addEventListener('beforeunload', warn) // warn before closing or reloading
    return () => window.removeEventListener('beforeunload', warn) // stop warning when there's nothing to lose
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

  /** Puts the tutorial back to its first step with an empty board. */
  const resetTutorial = () => {
    setTutorialStep(1) // back to step 1
    setTutorialRobots([]) // no robots
    setTutorialWalls([]) // no walls
    setTutorialHasMoved(false) // not tilted yet
    setTutorialTyped([]) // no typed robots
    setTutorialBlackTouched(false) // the black pair hasn't touched
    setTutorialSticking(false) // sticking not seen yet
    setTutorialWallPlaced(false) // wall step not done
    setTutorialRobotPlaced(false) // robot step not done
    setTutorialHasErased(false) // erase step not done
    setTutorialTool('wall') // start with the wall tool
    setTutorialHint('') // no hint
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
    if (step === 6) loadStickingBoard() // step 6 starts on its prepared board
    setTutorialStep(step) // show that step
    setTutorialHint('') // A hint belongs to the step that produced it
    const tool = TOOL_FOR_STEP[step] // the one tool this step allows
    if (tool !== undefined) setTutorialTool(tool) // select it
  }

  /** Sets up the sticking step: a blue pair with one type, a black pair with none, two ledges. */
  function loadStickingBoard() {
    setTutorialRobots([...STICKING_BOARD.typed, ...STICKING_BOARD.untyped]) // put the prepared robots back
    setTutorialTyped(STICKING_BOARD.typed) // mark the blue pair as typed
    setTutorialWalls(STICKING_BOARD.walls) // the two wall ledges
    setTutorialBlackTouched(false) // the black pair hasn't touched yet
    setTutorialSticking(false) // the step isn't done yet
    setTutorialHint('') // clear any hint
  }

  /**
   * Moves the tutorial's robots with the same engine and rules the simulator uses: robots
   * of the same type stick when they touch, and black robots, which have no type, never
   * stick. In the paper's terms the type is an attachment label set to stick to itself, and
   * no type is the null label. So the steps show what the simulator does.
   */
  const applyTutorialMove = (direction: Direction) => {
    const board = createBoard(TUTORIAL_SIZE, TUTORIAL_SIZE) // a fresh board the tutorial's size
    board.robotTypes = [{ id: 'blue', label: 'Blue', color: TUTORIAL_TYPE_COLOR }] // one type: blue
    board.stickingRules = [['blue', 'blue']] // blue sticks to blue
    board.bondingMode = 'same-type' // only same types stick, as in the simulator

    tutorialWalls.forEach((cell) => { // add the walls
      const { x, y } = fromIndex(cell, TUTORIAL_SIZE) // cell number to x and y
      addConcrete(board, x, y) // place the wall
    }) // end of the walls

    tutorialRobots.forEach((cell) => { // add the robots
      const { x, y } = fromIndex(cell, TUTORIAL_SIZE) // cell number to x and y
      const tile = addTile(board, x, y) // place the robot
      if (tile && tutorialTyped.includes(cell)) tile.typeId = 'blue' // give typed robots the blue type
    }) // end of the robots

    // Typed robots that touch are always stuck (bonds never break); black ones never are.
    activateGlues(board, {}) // stick robots that already touch
    tumble(board, direction, { glueFunction: {} }) // tilt with the same engine as the simulator

    const tiles = board.polyominoes.flatMap((poly) => poly.tiles) // where the robots ended up
    setTutorialRobots(tiles.map((tile) => toIndex(tile, TUTORIAL_SIZE))) // save their new squares
    // and which ones are blue
    setTutorialTyped(tiles.filter((tile) => tile.typeId === 'blue').map((tile) => toIndex(tile, TUTORIAL_SIZE)))

    if (tutorialStep === 6) { // step 6 checks what stuck:
      const black = tiles.filter((tile) => tile.typeId === undefined) // the black robots
      // are any two black robots touching?
      const blackTouching = black.some((a) => black.some((b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1))
      const blueStuck = board.polyominoes.some((poly) => poly.tiles.length > 1) // is the blue pair one piece?
      const touched = tutorialBlackTouched || blackTouching // have the black robots ever touched?
      setTutorialBlackTouched(touched) // remember it
      // Done once the blue pair is one piece and the black pair, having touched, came apart.
      // done: blue stayed stuck, and black came apart
      if (blueStuck && touched && !blackTouching) setTutorialSticking(true)
    } // end of the step 6 check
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

  /** Step 6 adds a way to put the prepared robots back, since it is played with the arrows only. */
  const stickingControls = (
    <div className="tutorial-side">
      {tutorialArrows}
      <button type="button" onClick={loadStickingBoard}>Reset board</button>
    </div>
  )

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
  // Holding the handler in a ref does that; listing the board in the effect's
  // dependencies instead left the listener holding a stale copy, which made
  // robots jump back to an earlier position when an arrow key was pressed.
  const handleArrowRef = useRef(handleArrow)

  useEffect(() => {
    handleArrowRef.current = handleArrow
  })

  useEffect(() => { // Listens for keyboard arrow key presses
    const DIRECTION_KEYS: Record<string, Direction> = {
      ArrowUp: 'N',
      ArrowRight: 'E',
      ArrowDown: 'S',
      ArrowLeft: 'W',
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      // Never steal a key from a field the viewer is typing in.
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return

      const direction = DIRECTION_KEYS[event.key]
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
            instruction="Build a small board, move everything on it with one command, and see which robots stick together."
            done
            successText="Ready when you are."
            onBack={leaveTutorial}
            onNext={() => goToTutorialStep(2)}
            onSkip={skipToSimulator}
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
            onBack={() => goToTutorialStep(1)}
            onNext={() => goToTutorialStep(3)}
            onSkip={skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              typed={tutorialTyped}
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
              onBlocked={setTutorialHint}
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
            onBack={() => goToTutorialStep(2)}
            onNext={() => goToTutorialStep(4)}
            onSkip={skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              typed={tutorialTyped}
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
              onBlocked={setTutorialHint}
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
            onBack={() => goToTutorialStep(3)}
            onNext={() => goToTutorialStep(5)}
            onSkip={skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              typed={tutorialTyped}
              walls={tutorialWalls}
              tool={tutorialTool}
              allowed={['erase']}
              onSelectTool={setTutorialTool}
              onPlaceRobot={() => {}}
              onPlaceWall={() => {}}
              onErase={(cell) => {
                setTutorialRobots(tutorialRobots.filter((c) => c !== cell)) // Removes a robot
                setTutorialTyped(tutorialTyped.filter((c) => c !== cell))
                setTutorialWalls(tutorialWalls.filter((c) => c !== cell)) // Removes a wall
                setTutorialHasErased(true) // Records that the step is done
                setTutorialHint('')
              }}
              onBlocked={setTutorialHint}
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
            onBack={() => goToTutorialStep(4)}
            onNext={() => goToTutorialStep(6)}
            onSkip={skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              typed={tutorialTyped}
              walls={tutorialWalls}
              tool={tutorialTool}
              allowed={TOOLS}
              onSelectTool={setTutorialTool}
              onPlaceRobot={(cell) => setTutorialRobots([...tutorialRobots, cell])}
              onPlaceWall={(cell) => setTutorialWalls([...tutorialWalls, cell])}
              onErase={(cell) => {
                setTutorialRobots(tutorialRobots.filter((c) => c !== cell))
                setTutorialTyped(tutorialTyped.filter((c) => c !== cell))
                setTutorialWalls(tutorialWalls.filter((c) => c !== cell))
              }}
              onBlocked={setTutorialHint}
              beside={tutorialArrows}
            />
          </TutorialStep>
        )}


        {tutorialStep === 6 && (
          <TutorialStep
            step={6}
            title="Only robots with a type stick"
            instruction="Blue robots share a type. Black robots have no type. Tilt right so each pair touches, then tilt down onto the ledges."
            done={tutorialSticking}
            successText="The blue pair stayed one piece. The black robots came apart: with no type, they never stick."
            hint={tutorialHint}
            onBack={() => goToTutorialStep(5)}
            onNext={() => goToTutorialStep(7)}
            onSkip={skipToSimulator}
          >
            <TutorialBoard
              robots={tutorialRobots}
              typed={tutorialTyped}
              walls={tutorialWalls}
              tool={tutorialTool}
              allowed={[]}
              locked="On this step, use the arrows. Reset board puts the robots back."
              onSelectTool={setTutorialTool}
              onPlaceRobot={() => {}}
              onPlaceWall={() => {}}
              onErase={() => {}}
              onBlocked={setTutorialHint}
              beside={stickingControls}
            />
          </TutorialStep>
        )}


        {tutorialStep === 7 && (
          <TutorialStep
            step={7}
            title="That is the whole model"
            instruction="One command moves every robot until something stops it, and touching robots of the same type stick together. The simulator works the same way, with bigger boards and saved configurations. New robots there are black and never stick, until you add a type and give it to them."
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



  if (showSimulator) return shell('simulator', <Simulator state={simulator} setState={setSimulator} history={simulatorHistory} setHistory={setSimulatorHistory} />)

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
              onClick={goToTutorial}
            >
              Start Tutorial
            </button>

            <button
              type="button"
              className={visited ? 'tutorial-button landing-primary' : 'simulator-button landing-secondary'}
              onClick={goToSimulator}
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

export default App
