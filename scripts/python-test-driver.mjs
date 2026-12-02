// Node test bridge invoked by tests/python/test_simulator.py. Reads scenario JSON on stdin, runs the
// production TypeScript state transitions in a temporary directory, and returns snapshots plus
// exported XML on stdout.

// Runs the production TypeScript state transitions for the independent Python oracle.
// Transpilation goes into an OS temp directory; no generated files enter the repo.
import ts from 'typescript' // Transpile the production TypeScript modules for the Python bridge.
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises' // Use asynchronous file operations for the test driver.
import { tmpdir } from 'node:os' // Locate the operating system’s temporary directory.
import { dirname, join } from 'node:path' // Build filesystem paths without assuming a separator.
import { fileURLToPath, pathToFileURL } from 'node:url' // Convert between file paths and module URLs.


// ============================================================
// SECTION: PRODUCTION MODULE TRANSPILATION
// Purpose: Resolve the project from the script URL. Transpile the model and non-test engine modules,
// then resolve their relative imports as Node-readable .mjs files.
// ============================================================

const root = fileURLToPath(new URL('../', import.meta.url)) // Resolve the repository root from this module’s URL.
const output = await mkdtemp(join(tmpdir(), 'tumbletiles-python-')) // Use a temporary output directory for compiled modules.
try {
  const files = ['simulatorState.ts', ...(await readdir(join(root, 'src/engine'))).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).map((f) => 'engine/' + f)] // Include the model and engine modules while excluding engine tests.
  for (const file of files) { // Compile each source module for direct Node import.
    const source = await readFile(join(root, 'src', file), 'utf8') // Read this module’s TypeScript source.
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText
      .replace(/from ['"](\.[^'"]+)['"]/g, (_, specifier) => `from '${specifier === './engine' ? './engine/index' : specifier}.mjs'`)
    const path = join(output, file.replace(/\.ts$/, '.mjs')) // Choose a matching output path with an explicit Node module extension.
    await mkdir(dirname(path), { recursive: true }) // Create any parent directories for the module.
    await writeFile(path, js) // Write temporary JavaScript before importing the model.
  }


  // ============================================================
  // SECTION: PYTHON ORACLE TEST PROTOCOL
  // Purpose: Load compiled simulatorState, read the full stdin request, and report JSON without
  // mixing log messages into stdout.
  // ============================================================

  const model = await import(pathToFileURL(join(output, 'simulatorState.mjs'))) // Load the same state transitions used by the application.
  let input = ''
  for await (const chunk of process.stdin) input += chunk // Collect the JSON request from standard input.
  const results = JSON.parse(input).map((scenario) => { // Run each test scenario independently.
    let state = model.loadState(scenario.config) // Apply the real editor import policy to the fixture.
    const snapshots = []
    // Capture normalized coordinates and type IDs grouped by assembly for comparison with the Python
    // model.
    const snapshot = () => state.board.polyominoes.map((group) => group.tiles.map((t) => [t.x, t.y, t.typeId ?? '']).sort()).sort() // Record positions and types grouped by current assembly.
    snapshots.push(snapshot()) // Store the board at this boundary for oracle comparison.
    for (const direction of scenario.commands) {
      // The bridge drives default full tilts; one-square behavior is covered in Vitest.
      state = model.moveState(state, direction) // Advance with the model’s default full-tilt mode.
      snapshots.push(snapshot()) // Store the board at this boundary for oracle comparison.
    }
    return { snapshots, xml: model.exportState(state) }
  })
  process.stdout.write(JSON.stringify(results)) // Return machine-readable results to the Python process.
} finally { await rm(output, { recursive: true, force: true }) }
