import { parseDurationMinutes } from '../lib/hikeDetails'

type Props = {
  id?: string
  value: string // minutes as text, e.g. "90", or ''
  onChange: (minutes: string) => void
  disabled?: boolean
  maxHours?: number
}

const MINUTES = [0, 15, 30, 45]

/** Hours / Minutes picker for a duration. Stores total minutes as a string. */
export default function DurationInput({ id, value, onChange, disabled, maxHours = 6 }: Props) {
  const HOURS = Array.from({ length: maxHours + 1 }, (_, i) => i)
  const total = parseDurationMinutes(value)
  const set = total != null && total > 0
  const h = set ? Math.floor(total / 60) : null
  const m = set ? total % 60 : null
  const hours = h != null && !HOURS.includes(h) ? [...HOURS, h] : HOURS
  const mins = m != null && !MINUTES.includes(m) ? [...MINUTES, m].sort((a, b) => a - b) : MINUTES

  function emit(nh: number | null, nm: number | null) {
    if (nh == null && nm == null) return onChange('')
    const t = (nh ?? 0) * 60 + (nm ?? 0)
    onChange(t > 0 ? String(t) : '')
  }

  return (
    <div className="hf-eudate">
      <select id={id} aria-label="Hours" value={h ?? ''} disabled={disabled}
        onChange={(e) => (e.target.value === '' ? emit(null, null) : emit(Number(e.target.value), m))}>
        <option value="">Hours</option>
        {hours.map((x) => (
          <option key={x} value={x}>{x} h</option>
        ))}
      </select>
      <select aria-label="Minutes" value={m ?? ''} disabled={disabled}
        onChange={(e) => (e.target.value === '' ? emit(null, null) : emit(h, Number(e.target.value)))}>
        <option value="">Min</option>
        {mins.map((x) => (
          <option key={x} value={x}>{String(x).padStart(2, '0')} min</option>
        ))}
      </select>
    </div>
  )
}
