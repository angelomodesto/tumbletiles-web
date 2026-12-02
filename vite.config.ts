// Build and test configuration consumed by Vite and Vitest. React support is shared by development
// and production, and engine and UI tests run in separate environments.

import { defineConfig } from 'vitest/config' // Share one configuration between Vite and Vitest.
import react from '@vitejs/plugin-react' // Add React support to the Vite build.


// ============================================================
// SECTION: VITE APPLICATION CONFIGURATION
// Purpose: Select the deployment path for builds and root-relative URLs for development.
// ============================================================

// GitHub Pages serves this project from /tumbletiles-web/, not from the domain
// root, so the production build needs that prefix on every asset URL. The dev
// server still serves from /, which keeps `npm run dev` at plain localhost.
// Vite supplies the command when evaluating this configuration factory.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/tumbletiles-web/' : '/', // Match deployed asset URLs to the Pages project subpath.
  plugins: [react()], // Apply Vite’s React build integration.


  // ============================================================
  // SECTION: AUTOMATED TESTING ENVIRONMENTS
  // Purpose: Node collects .test.ts files, including static SVG tests. jsdom collects .test.tsx
  // files for interactive DOM tests.
  // ============================================================

  test: {
    // Two projects rather than one environment. The engine is pure TypeScript
    // with no DOM, so it keeps the fast default environment; component tests
    // need jsdom. Splitting them also means a .test.tsx file can no longer be
    // written and silently collected by nothing, which is what the single
    // `src/**/*.test.ts` pattern used to do.
    projects: [
      {
        extends: true, // Inherit the root test configuration for this project.
        test: {
          name: 'engine',
          environment: 'node', // Run noninteractive tests without a browser DOM.
          include: ['src/**/*.test.ts'],
        },
      },
      {
        extends: true, // Inherit the root test configuration for this project.
        test: {
          name: 'ui',
          environment: 'jsdom', // Provide a browser-like DOM for component tests.
          include: ['src/**/*.test.tsx'],
        },
      },
    ],
  },
}))
