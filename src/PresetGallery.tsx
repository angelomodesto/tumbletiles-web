// Preset picker rendered by Simulator's configuration dialog. presets.ts supplies index entries;
// engine/xml.ts parses files into Configuration objects. BoardPreview renders the previews and a
// card click calls Simulator.load.

import { useEffect, useState } from 'react' // Use hooks to store UI state and synchronize browser effects.
import { parseConfiguration } from './engine/xml' // Use the shared XML format and conversion helpers.
import type { Configuration } from './engine/xml' // Use the shared XML format and conversion helpers.
import BoardPreview from './BoardPreview' // Use the static SVG board thumbnail.
import { loadPresetIndex } from './presets' // Read the preset index or its entry shape.
import type { Preset } from './presets' // Read the preset index or its entry shape.


// ============================================================
// SECTION: PRESET CONFIGURATIONS
// Purpose: Track metadata immediately and fill in each parsed configuration or its preview error as
// the fetch finishes.
// ============================================================

interface Entry { preset: Preset; config?: Configuration; error?: string }

// Render selectable cards and report the chosen Configuration through onLoad.
export default function PresetGallery({ onLoad }: { onLoad: (config: Configuration) => void }) {
  const [entries, setEntries] = useState<Entry[]>([]) // Store entries as metadata first and parsed boards later.
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0) // Change this counter to rerun the fetch effect on Retry.


  // ============================================================
  // SECTION: PRESET FETCHING AND RETRIES
  // Purpose: Fetch index and XML when the gallery opens or retry increments. Abort file requests and
  // ignore stale results when the effect cleans up.
  // ============================================================

  useEffect(() => { // Start the index and preview requests for this attempt.
    const controller = new AbortController() // Cancel loading when the gallery closes or retries.
    loadPresetIndex().then((presets) => {
      if (controller.signal.aborted) return // Ignore stale results after cleanup.
      setEntries(presets.map((preset) => ({ preset })))
      return Promise.all(presets.map(async (preset) => { // Load previews concurrently after the index arrives.
        let entry: Entry
        try {
          const response = await fetch(`${import.meta.env.BASE_URL}presets/${preset.file}`, { signal: controller.signal })
          if (!response.ok) throw new Error('Preview unavailable') // Handle HTTP failure before attempting XML parsing.
          entry = { preset, config: parseConfiguration(await response.text()) }
        } catch { entry = { preset, error: 'Could not load this configuration.' } }
        if (!controller.signal.aborted) setEntries((items) => items.map((item) => item.preset.id === preset.id ? entry : item))
      }))
    }).catch(() => { if (!controller.signal.aborted) setError('Could not load the configuration library.') })
    return () => controller.abort() // Cancel remaining requests when this effect is replaced.
  }, [attempt])


  // ============================================================
  // SECTION: PRESET CARDS AND PREVIEWS
  // Purpose: Disable a card until its configuration parses; display a preview placeholder while it
  // loads or after a failure.
  // ============================================================

  return <div className="preset-gallery">
    {error && <p role="alert">{error}</p>}
    {!entries.length && !error && <p role="status">Loading configurations…</p>}
    {entries.map(({ preset, config, error }) => <button type="button" className="preset-card" key={preset.id}
      disabled={/* Prevent interaction until its current prerequisites are met. */ !config} onClick={() => config && onLoad(config)} aria-label={`Load ${preset.name}`}>
      {config ? <BoardPreview config={config} name={preset.name} /> : <span className="preview-placeholder">{error ?? 'Loading preview…'}</span>}
      <strong>{preset.name}</strong>
      <span>{preset.cols} × {preset.rows} · {preset.robots} robots</span>
      <span className="control-hint">{preset.description}</span>
    </button>)}
    {(error || entries.some((e) => e.error)) && <button type="button" onClick={() => { setError(''); setEntries([]); setAttempt((a) => a + 1) }}>Retry previews</button>}
  </div>
}
