// Browser persistence helper for App.tsx. Read and write one local-storage flag to decide whether
// the landing page emphasizes the tutorial or the simulator.


// ============================================================
// SECTION: LANDING PAGE VISIT PREFERENCE
// Purpose: Store a boolean marker as the string true. A blocked storage API falls back to
// first-visit presentation on reload.
// ============================================================

const KEY = 'tumbletiles.visited' // Isolate the onboarding flag in its own browser storage key.

/**
 * Whether this browser has been through onboarding before. Used only to decide
 * which landing button is emphasised; both are always offered.
 *
 * Storage can throw in a private window, so every access is guarded.
 */
export function hasVisited(): boolean {
  try {
    return window.localStorage.getItem(KEY) === 'true' // Decode the saved string as a boolean.
  } catch {
    return false // Use the first-visit presentation if storage access fails.
  }
}

// Called by App when entering the simulator; record that choice for future visits.
export function markVisited(): void {
  try {
    window.localStorage.setItem(KEY, 'true') // Persist the simulator visit for future loads.
  } catch {
    // A browser that refuses storage simply keeps seeing the first-time view.
  }
}
