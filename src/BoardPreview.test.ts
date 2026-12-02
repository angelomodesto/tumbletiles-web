// Node-side rendering regressions for BoardPreview. Parse the static SVG with xmldom and inspect
// fill attributes. These checks exercise markup and color resolution.

import { createElement } from 'react' // Construct the thumbnail element for static rendering.
import { renderToStaticMarkup } from 'react-dom/server' // Render a component to static markup for inspection.
import { DOMParser } from '@xmldom/xmldom' // Supply XML parsing when the test runs outside the browser.
import { expect, it } from 'vitest' // Use the test runner’s cases, assertions, and fixture utilities.
import BoardPreview from './BoardPreview' // Use the static SVG board thumbnail.
import { parseConfiguration } from './engine/xml' // Use the shared XML format and conversion helpers.
import type { XmlParser } from './engine/xml' // Use the shared XML format and conversion helpers.
import cat from '../public/presets/Cat.xml?raw' // Load a bundled XML fixture as text for this test.


// ============================================================
// SECTION: STATIC SVG PREVIEW REGRESSION TESTS
// ============================================================

// Parse Cat.xml, render its preview, then check imported robot fills and theme tokens for the
// background and walls.
it('renders actual Cat robot colors and token-based structural colors', () => {
  const config = parseConfiguration(cat, new DOMParser() as unknown as XmlParser) // Parse the fixture with the same reader used by the simulator.
  const html = renderToStaticMarkup(createElement(BoardPreview, { config, name: 'Cat' })) // Render the thumbnail to SVG without mounting a browser.
  const doc = new DOMParser().parseFromString(html, 'image/svg+xml') // Parse the resulting markup so its fills can be inspected.
  const rects = [...doc.getElementsByTagName('rect')] // Collect the backdrop followed by its placed tile rectangles.
  expect(rects[0].getAttribute('fill')).toBe('var(--color-surface)') // Require the backdrop to use the surface theme token.
  config.tiles.forEach((tile, index) => {
    expect(rects[index + 1].getAttribute('fill')).toBe(tile.isConcrete ? 'var(--color-wall)' : tile.color) // Resolve each wall from the theme and each robot from the fixture color.
  })
  expect(new Set(config.tiles.filter((t) => !t.isConcrete).map((t) => t.color)).size).toBeGreaterThan(1) // Require more than one robot color in the fixture so the test detects flattening.
})

// Render a small synthetic configuration with typed, imported-color and uncolored robots. Check the
// three fill fallbacks by inspecting the SVG.
it('uses type colors when defined, imported colors otherwise, and robot token as fallback', () => {
  const html = renderToStaticMarkup(createElement(BoardPreview, { name: 'Colors', config: { // Render the thumbnail to SVG without mounting a browser.
    cols: 3, rows: 1, glueFunction: {}, robotTypes: [{ id: 'blue', label: 'Blue', color: '#0000ff' }],
    tiles: [
      { x: 0, y: 0, isConcrete: false, glues: ['', '', '', ''], typeId: 'blue', color: '#ff0000' },
      { x: 1, y: 0, isConcrete: false, glues: ['', '', '', ''], color: '#ff0000' },
      { x: 2, y: 0, isConcrete: false, glues: ['', '', '', ''] },
    ],
  } }))
  const doc = new DOMParser().parseFromString(html, 'image/svg+xml') // Parse the resulting markup so its fills can be inspected.
  expect([...doc.getElementsByTagName('rect')].slice(1).map((r) => r.getAttribute('fill'))).toEqual(['#0000ff', '#ff0000', 'var(--color-robot)']) // Check type color first, tile color second, and token fallback last.
})
