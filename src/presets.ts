// Preset manifest adapter used by PresetGallery.tsx. Fetches public/presets/index.json under Vite's
// base URL and returns metadata; PresetGallery fetches the referenced XML files.


// ============================================================
// SECTION: PRESET INDEX AND METADATA
// Purpose: The manifest gives each card a stable ID, file, dimensions, counts and a description.
// ============================================================

/** One configuration that ships with the simulator. */
export interface Preset {
  id: string
  name: string
  file: string
  cols: number // Number of columns in the board.
  rows: number // Number of rows in the board.
  robots: number
  walls: number
  bytes: number
  description: string
}


// ============================================================
// SECTION: PRESET INDEX LOADING
// Purpose: Fetch only the JSON index here. PresetGallery fetches individual XML files when it loads
// their previews.
// ============================================================

/**
 * Reads the bundled preset index at runtime. PresetGallery requests the XML
 * files when the library opens to build its previews.
 */
export async function loadPresetIndex(): Promise<Preset[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}presets/index.json`) // Use Vite's deployment base to find the bundled index.
  if (!response.ok) throw new Error('Could not read the preset list.') // Surface a failed HTTP request as a library error.

  // Check the top-level presets key before reading it. Entry fields are trusted as bundled project
  // data.
  const data: unknown = await response.json() // Treat the parsed payload as unknown until its top-level shape is checked.
  if (typeof data !== 'object' || data === null || !('presets' in data)) return []

  return (data as { presets: Preset[] }).presets // Return the preset descriptions used by the gallery cards.
}
