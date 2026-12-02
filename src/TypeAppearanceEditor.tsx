// Robot type form mounted by Simulator.tsx in the Edit type panel. Drafts label and color locally;
// reports a changed RobotType to Simulator.updateType, which commits through setTypes.

import { useState } from 'react' // Keep local state and refresh the component when it changes.
import type { RobotType } from './engine/types' // Share engine tile and type contracts with the editor.


// ============================================================
// SECTION: ROBOT TYPE APPEARANCE
// Purpose: Use local drafts with Simulator.css field labels; commit on blur or when Enter moves
// focus out of a field.
// ============================================================

/** Draft locally so keystrokes and continuous color input do not fill undo history. */
export default function TypeAppearanceEditor({ type, onCommit }: { type: RobotType; onCommit: (type: RobotType) => void }) {
  const [label, setLabel] = useState(type.label) // Keep in-progress text local until the field loses focus.
  const [color, setColor] = useState(type.color) // Keep intermediate color picker changes out of undo history.

  // Trim the label, restore the prior label if blank, and invoke onCommit only for a changed label
  // or color.
  function commit() {
    const trimmed = label.trim() // Remove accidental leading and trailing spaces.
    if (!trimmed) { setLabel(type.label); return } // Restore the previous label if the draft is blank.
    if (trimmed !== type.label || color !== type.color) onCommit({ ...type, label: trimmed, color }) // Send only a changed label or color to the parent.
  }
  return <>
    <label className="field-label">Label<input aria-label="Type label" value={label} maxLength={60}
      onChange={/* Send input changes back to the component that owns the value. */ (e) => setLabel(e.target.value)} onBlur={commit}
      onKeyDown={/* Route keyboard input through this control’s handler. */ (e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
    <label className="field-label">Color<input aria-label="Type color" type="color" value={color}
      onInput={(e) => setColor(e.currentTarget.value)} onChange={(e) => setColor(e.target.value)} onBlur={commit}
      onKeyDown={/* Route keyboard input through this control’s handler. */ (e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
    <p className="control-hint">Label and color changes save when you leave the field.</p>
  </>
}
