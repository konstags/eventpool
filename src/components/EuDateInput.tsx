import { useEffect, useState } from 'react'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type Props = {
  id?: string
  value: string // ISO yyyy-mm-dd or ''
  onChange: (iso: string) => void
  disabled?: boolean
}

function split(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  return m ? { y: m[1], mo: String(Number(m[2])), d: String(Number(m[3])) } : { y: '', mo: '', d: '' }
}

/** Day / Month / Year picker that always reads day-first, whatever the browser locale. */
export default function EuDateInput({ id, value, onChange, disabled }: Props) {
  const [parts, setParts] = useState(() => split(value))

  useEffect(() => {
    const p = split(value)
    if (value) setParts(p)
  }, [value])

  const thisYear = new Date().getFullYear()
  const years = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map(String)
  if (parts.y && !years.includes(parts.y)) years.push(parts.y)
  const daysInMonth = parts.y && parts.mo ? new Date(Number(parts.y), Number(parts.mo), 0).getDate() : 31

  function update(next: { y: string; mo: string; d: string }) {
    if (next.d && next.y && next.mo) {
      const max = new Date(Number(next.y), Number(next.mo), 0).getDate()
      if (Number(next.d) > max) next = { ...next, d: String(max) }
    }
    setParts(next)
    if (next.y && next.mo && next.d) {
      onChange(next.y + '-' + next.mo.padStart(2, '0') + '-' + next.d.padStart(2, '0'))
    } else {
      onChange('')
    }
  }

  return (
    <div className="hf-eudate">
      <select id={id} aria-label="Day" value={parts.d} disabled={disabled} onChange={(e) => update({ ...parts, d: e.target.value })}>
        <option value="">DD</option>
        {Array.from({ length: daysInMonth }, (_, i) => String(i + 1)).map((d) => (
          <option key={d} value={d}>{d.padStart(2, '0')}</option>
        ))}
      </select>
      <select aria-label="Month" value={parts.mo} disabled={disabled} onChange={(e) => update({ ...parts, mo: e.target.value })}>
        <option value="">MM</option>
        {MONTHS.map((name, i) => (
          <option key={name} value={String(i + 1)}>{name}</option>
        ))}
      </select>
      <select aria-label="Year" value={parts.y} disabled={disabled} onChange={(e) => update({ ...parts, y: e.target.value })}>
        <option value="">YYYY</option>
        {years.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </select>
    </div>
  )
}
