import { useState } from 'react'

export const DETOUR_HELP = "Extra driving this pickup adds to the driver's route (straight-line estimate)."

/** Small "i" explaining what "adds X km" means. Hover shows a tooltip, tap/click shows the line. */
export default function DetourInfo() {
  const [open, setOpen] = useState(false)
  return (
    <span className="hf-detour-info-wrap">
      <button
        type="button"
        className="hf-detour-info"
        title={DETOUR_HELP}
        aria-label={DETOUR_HELP}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        ⓘ
      </button>
      {open && <span className="hf-detour-help">{DETOUR_HELP}</span>}
    </span>
  )
}
