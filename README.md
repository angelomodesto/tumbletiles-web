# tumbletiles-web

A tested, browser-based simulator for the Tumble Tiles model of algorithmic
self-assembly, developed at UTRGV by Robert Schweller and Tim Wylie.

In the model, tiles sit on a grid alongside fixed walls. Each command (N, E, S
or W) applies to every tile at once: each one slides in that direction until a
wall or another tile stops it. Because the outcome of a sequence of commands is
hard to predict, results are proven on paper and then checked in a simulator.
This project is that checking tool. You supply the board and the moves, and it
shows what the model does. It does not search for move sequences.

Goals:

- Behavior that matches the published model, verified by automated tests
  against the desktop TumbleTiles application and cases from the papers
- Runs entirely in the browser as a static site, with nothing to install
- Reads and writes the `.xml` configurations exported by the desktop app
- Preset boards and scripted move sequences that reproduce the papers' examples
- Pause, resume and edit a running simulation, with pan and zoom

Built as a CSCI 4390 Senior Project at UTRGV.

## Preset configurations

The simulator ships with board configurations from the research group's
verification set, loaded from the Presets control in the simulator. They are
copied from the `Verification/` directory of
[ButterM-40/TumbleTiles](https://github.com/ButterM-40/TumbleTiles), and all
credit for them belongs to their authors. See `public/presets/NOTICE.md` for
details and for the one configuration that was left out.

Four of them, **Reset E-2A**, **Reset E-2C**, **Reset N-2A** and **Reset N-2C**, come
from that directory's `Reset Sequences/` folder together with their tilt sequences.
Loading one fills in the sequence player. E-2A and E-2C start with the gadget's state
tile in different places, and their sequences bring both boards to the same
configuration, which a test checks tilt by tilt.

**Cat** also has a sequence, but it is ours, not the research group's. It makes the board
build a small blue-and-tan picture in its room, one row at a time, like the pattern
builder in Figures 3 and 5 of the Full Tilt paper. A test replays it.

## Requirements

**Node `^22.12.0 || ^24.0.0 || >=26.0.0`.** This is not advisory - on older
versions npm *silently skips* the platform-native `@rolldown/*` and `@oxlint/*`
binaries (they are optional dependencies gated on `engines`), and the test run
then fails with a misleading "Cannot find module `@rolldown/binding-wasm32-wasi`".

If you use nvm, the version is pinned in `.nvmrc`:

```bash
nvm use
```

## Setup

```bash
npm install
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with HMR |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run typecheck` | `tsc -b --noEmit` across both project refs |
| `npm run lint` | Oxlint |
| `npm run build` | Typecheck, then production build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally |

## Layout

```
src/
  engine/     Pure TypeScript simulation logic - no DOM, no React
  App.tsx     Root component
  main.tsx    React entry point
public/       Static assets served at the site root
```

The `engine/` directory is deliberately free of DOM and React dependencies so
the simulation can be tested in isolation. Vitest is configured with the `node`
environment for that reason; tests are picked up from `src/**/*.test.ts`. Adding
component tests later will mean introducing a `jsdom` environment.

## Tooling notes

- **Oxlint**, not ESLint, is the linter - config lives in `.oxlintrc.json`.
- TypeScript uses project references (`tsconfig.app.json` for `src/`,
  `tsconfig.node.json` for `vite.config.ts`).

## Simulator editing

- **Robot types:** a new board has no types, so new robots are black, have
  **No type**, and never stick (the paper's null label). **Add a type** creates a
  named, colored type and makes it the placement type; **Edit type** changes its
  label and color. Black is kept for robots with no type, so a type cannot be
  black. Loading a board resets the placement type to No type. Adjacent robots bond only when both have the same
  type. Different types and untyped robots never bond, even if imported side
  glues match. Walls never bond. There is no partner-rule editor.
- **Bonds:** movement keeps existing same-type assemblies rigid and activates
  new bonds after a tumble, or after each square in One square mode. Applying a type, deleting or moving tiles rebuilds
  assemblies. Imported configurations are rebuilt using this same-type policy,
  replacing saved cross-type or untyped assemblies. Desktop files have no
  types. A color becomes a type only when two of its robots would stick to each
  other on the desktop (matching north/south or east/west glue that the file
  lists), as in Cat; the type is named in words ("Blue", "Red"). Colors that only
  stick to a different color, such as Shuriken's two halves, and robots with no
  listed glue, such as Cat's tan "None" robots, stay untyped and loose.
  Directional glue labels and
  strengths are retained for export, but do not control this editor's bonds.
  Stuck robots are drawn as one solid piece: the line between them takes their
  color, and every unbonded side gets a thin gap, so robots that only touch stay
  visibly apart.
  The tutorial uses the same rule: robots placed there are black with no type, and
  its sticking step opens a prepared board with a blue pair (one type) and a black
  pair (no type), where tilting right then down shows the blue pair held as one piece
  while the black robots come apart.
  Appearance edits commit on blur or Enter, with one undo entry per field edit.
- **Selection:** use **Select (V)** and drag a rectangle. Shift adds to the
  selection. **Copy**, **Paste**, and **Move** operate on selected robots/walls;
  after Paste or Move, click the new group's top-left destination. **Apply type**
  uses the placement dropdown, including **No type** to separate selected robots.
  **Delete selected** removes selected pieces; **Deselect** clears the highlight.
  Escape clears selection and cancels Paste or Move. Fill and Use glues controls
  are no longer shown.
- **Tilt:** the arrow pad in the board's bottom-right corner (or the arrow keys)
  moves every robot. On narrow screens the pad sits under the board. A tilt that moves
  nothing is not counted as a command and takes no undo step.
- **One square:** a toolbar button that sets how far each tilt goes. Off (the default),
  robots slide until nothing can move, then robots that touch stick. On (highlighted),
  every robot moves one square (one step of the tilt model) and robots that touch
  stick after that square. Pressing the same arrow until nothing moves can
  therefore bond robots that a single full tilt slides past. Each square counts as one
  command and one undo step.
- **Sequence player:** the row under the status bar plays a tilt sequence, typed or
  pasted (letters N, E, S, W; spaces, commas and case are ignored, anything else is
  refused), or filled in by a preset that has one. **Play** runs one tilt every 0.4 s,
  **Step** plays one, and **Start over** puts back the board from before the first
  tilt. Sequence letters are always full tilts, even with One square on. Each tilt is
  an ordinary command, so it is counted and can be undone.
- **View:** the toolbar above the board zooms with +/− from 50% up to whatever
  gives 30px squares, relative to the fitted cell size. **Pan (H)** or
  middle-button dragging scrolls the enlarged board. **Fit board** resets the
  view. When squares are drawn smaller than 12px, walls turn solid gray and grid
  lines drop, so walls stay visible.
- **Configurations:** browse the thumbnail gallery, or import/export XML.
  Previews come from the actual bundled XML, not separate image files. If an
  imported file has pieces outside the board or on an already-filled square, they
  are skipped and a message says how many.
- **Resize:** enter a width and height in the toolbar and choose **Resize**.
  There is no size cap. Boards over 40,000 squares show a note that drawing may be
  slow, and resizing or importing past 1,000,000 squares asks first. Coordinates, types,
  glues, and bonded groups are retained. A shrink that would hide or discard
  pieces is rejected with a message; delete those pieces first.
- **Undo:** the last 30 simulation/edit operations can be undone, including
  clearing, resizing and loading a configuration. The board and its undo history
  are kept when moving between the simulator and tutorial. Each page has its own
  address (`#/tutorial`, `#/simulator`), so the browser's Back and Forward buttons
  move between pages without losing the board. Reloads still require an export, so
  once the board has been edited the browser asks before the tab is closed or reloaded.

The landing page, demonstration frames and tutorial keep their existing design.
The demonstration counts its steps as "Watch: step N of 6" and the tutorial as
"Try it: step N of 7", so the second part never looks like starting over.
Robot colors come from imported configurations or user-defined types; interface
chrome follows the shared visual tokens.

### XML compatibility

Legacy board size, tile positions, directional glue labels and strengths are
read and written using the existing desktop format. Export also preserves tile
labels and colors. XML text and attribute values are escaped.

`RobotTypes`, `StickingRules`, per-tile `TypeId`, and `Assembly` are web-specific
extensions. Exports include self-type rules and current rigid groups. Reopening
in this simulator applies the same-type-only policy, ignoring older partner rules. **Do not assume custom type behavior survives loading in the
original desktop application**, which may ignore or reject these extensions.
The ordinary directional-glue fields remain intact for legacy configurations.
This change does not claim independent desktop-model equivalence.

### Regression checks

Run the normal checks and the Python suite (Python 3.10+; standard library only):

```sh
npm ci
npm test
npm run test:python
npm run lint
npm run build
```

The Python tests run the actual TypeScript state transitions through a temporary
Node driver and compare every command with an independently implemented Python
movement/connectivity model: 100 seeded boards mixing typed and untyped robots,
directional glues and type rules, with 1,200 commands. They also
parse generated XML independently and check every preset's dimensions, counts,
and file size against the gallery index. `NODE` can select a Node executable.
These tests detect regressions; they do not prove the simulator is bug-free or
validate the original research experiments.
