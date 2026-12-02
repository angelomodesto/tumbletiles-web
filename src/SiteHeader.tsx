// Shared navigation component mounted by App.tsx for every route. Receives a current page and
// callbacks, renders the wordmark and destinations with App.css styles, and delegates clicks back to
// App.


// ============================================================
// SECTION: SITE NAVIGATION AND ROUTE INPUTS
// Purpose: Use the same route names as App. The current route determines the active-tool class and
// aria-current marker.
// ============================================================

export type Page = 'home' | 'tutorial' | 'simulator' // Expose this type through the engine’s public API.

interface SiteHeaderProps {
  current: Page // Choose the destination that receives the current-page marker.
  onHome: () => void // Let App define what the wordmark does.
  onTutorial: () => void // Delegate tutorial navigation to App.
  onSimulator: () => void // Delegate simulator navigation to App.
}


// ============================================================
// SECTION: HEADER RENDERING
// Purpose: Send the wordmark, tutorial and simulator button clicks through their corresponding
// callbacks. SiteHeader.test.tsx verifies that mapping.
// ============================================================

/**
 * The same header on every screen: the wordmark is always the way back to the
 * landing page, and the two destinations are always reachable with the current
 * one marked.
 */
function SiteHeader({ current, onHome, onTutorial, onSimulator }: SiteHeaderProps) {
  return ( // Return the DOM structure this component should render.
    <header className="site-header">
      <div className="site-header-inner">
      <button
        type="button"
        className="site-wordmark"
        onClick={/* Dispatch this control through its click handler. */ onHome}
        aria-current={/* Identify the active navigation destination for assistive technology. */ current === 'home' ? 'page' : undefined}
      >
        Tumble Tiles
      </button>

      <nav className="site-nav" aria-label="Main">
        <button
          type="button"
          className={current === 'tutorial' ? 'active-tool' : undefined}
          aria-current={/* Identify the active navigation destination for assistive technology. */ current === 'tutorial' ? 'page' : undefined}
          onClick={/* Dispatch this control through its click handler. */ onTutorial}
        >
          Tutorial
        </button>

        <button
          type="button"
          className={current === 'simulator' ? 'active-tool' : undefined}
          aria-current={/* Identify the active navigation destination for assistive technology. */ current === 'simulator' ? 'page' : undefined}
          onClick={/* Dispatch this control through its click handler. */ onSimulator}
        >
          Simulator
        </button>
      </nav>
      </div>
    </header>
  )
}

// Expose the shared header to the application shell and component tests.
export default SiteHeader // Expose the component to the screen that renders it.
