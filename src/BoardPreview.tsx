// Static SVG presentation layer used by PresetGallery and checked by BoardPreview.test.ts. Converts
// parsed Configuration data into a scalable thumbnail sized by Simulator.css.

import type { Configuration } from './engine/xml' // Use the shared XML format and conversion helpers.


// ============================================================
// SECTION: PRESET BOARD PREVIEW
// Purpose: Use board size as the SVG viewBox. Each tile is one drawing unit; explicit type colors
// take precedence over imported robot colors.
// ============================================================

/** Preserve imported and typed robot colors; structural colors follow the theme. */
export default function BoardPreview({ config, name }: { config: Configuration; name: string }) {
  const types = new Map(config.robotTypes?.map((type) => [type.id, type])) // Resolve robot colors by type ID in the SVG.
  // Use board dimensions as coordinates so the thumbnail scales as one SVG.
  return <svg viewBox={`0 0 ${config.cols} ${config.rows}`} role="img" aria-label={`${name} board preview`}>
    <rect width={config.cols} height={config.rows} fill="var(--color-surface)" />
    {config.tiles.map((tile, i) => <rect key={i} x={tile.x} y={tile.y} width="1" height="1"
      fill={tile.isConcrete ? 'var(--color-wall)' : types.get(tile.typeId ?? '')?.color ?? tile.color ?? 'var(--color-robot)'} />)}
  </svg>
}
