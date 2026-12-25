import { useEffect, useRef, useState } from 'react'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

type Props = {
  id?: string
  value: string // ISO yyyy-mm-dd or ''
  onChange: (iso: string) => void
  disabled?: boolean
  /** Show a "Clear" action in the calendar so the value can be emptied. */
  clearable?: boolean
  /** Allow picking dates before today. */
  allowPast?: boolean
  /** Last selectable date, ISO yyyy-mm-dd (inclusive). */
  maxDate?: string
}

const pad = (n: number) => String(n).padStart(2, '0')
const toIso = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())

function parseIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

/** "Sat 27 Dec 2026", always day-first, whatever the browser locale. */
function formatEu(d: Date): string {
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]
  return wd + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear()
}

/** One compact date field that opens a small calendar. Past dates cannot be picked. Value is ISO yyyy-mm-dd or ''. */
export default function CalendarDateInput({ id, value, onChange, disabled, clearable = false, allowPast = false, maxDate }: Props) {
  const selected = parseIso(value)
  const [open, setOpen] = useState(false)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const [view, setView] = useState(() => {
    const base = selected ?? today
    return { y: base.getFullYear(), m: base.getMonth() }
  })
  const wrapRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)

  function openCalendar() {
    const base = selected ?? today
    setView({ y: base.getFullYear(), m: base.getMonth() })
    setOpen(true)
  }

  function close(refocus: boolean) {
    setOpen(false)
    if (refocus) btnRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close(true)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Move focus into the calendar when it opens.
  useEffect(() => {
    if (!open || !wrapRef.current) return
    const target =
      wrapRef.current.querySelector<HTMLButtonElement>('.hf-calpop-day.is-selected:not(:disabled)') ??
      wrapRef.current.querySelector<HTMLButtonElement>('.hf-calpop-day.is-today:not(:disabled)') ??
      wrapRef.current.querySelector<HTMLButtonElement>('.hf-calpop-day:not(:disabled)')
    target?.focus()
  }, [open])

  const first = new Date(view.y, view.m, 1)
  const lead = (first.getDay() + 6) % 7 // Monday first
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate()
  const cells: (Date | null)[] = []
  for (let i = 0; i < lead; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(view.y, view.m, d))
  while (cells.length % 7 !== 0) cells.push(null)

  const prevDisabled =
    !allowPast && (view.y < today.getFullYear() || (view.y === today.getFullYear() && view.m <= today.getMonth()))
  const max = maxDate && parseIso(maxDate) ? maxDate : ''
  const nextFirst = toIso(new Date(view.y, view.m + 1, 1))
  const nextDisabled = Boolean(max) && nextFirst > max
  const shift = (delta: number) => {
    const d = new Date(view.y, view.m + delta, 1)
    setView({ y: d.getFullYear(), m: d.getMonth() })
  }
  const todayIso = toIso(today)
  const selectedIso = selected ? toIso(selected) : ''

  return (
    <div className="hf-caldate" ref={wrapRef}>
      <button
        ref={btnRef}
        id={id}
        type="button"
        className={'hf-caldate-btn' + (selected ? '' : ' is-empty')}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? close(false) : openCalendar())}
      >
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" aria-hidden="true" focusable="false">
          <rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.4" />
          <path d="M2 6.5h12M5.5 1.75v2.5M10.5 1.75v2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        <span>{selected ? formatEu(selected) : 'Pick a date'}</span>
      </button>
      {open && (
        <div className="hf-calpop" role="dialog" aria-label="Choose a date">
          <div className="hf-calpop-head">
            <button type="button" className="hf-calpop-nav" aria-label="Previous month" disabled={prevDisabled} onClick={() => shift(-1)}>
              ‹
            </button>
            <span className="hf-calpop-title" aria-live="polite">{MONTHS[view.m] + ' ' + view.y}</span>
            <button type="button" className="hf-calpop-nav" aria-label="Next month" disabled={nextDisabled} onClick={() => shift(1)}>
              ›
            </button>
          </div>
          <div className="hf-calpop-grid" aria-hidden="true">
            {WEEKDAYS.map((w) => (
              <span key={w} className="hf-calpop-wd">{w}</span>
            ))}
          </div>
          <div className="hf-calpop-grid">
            {cells.map((d, i) => {
              if (!d) return <span key={'b' + i} />
              const iso = toIso(d)
              const past = !allowPast && d.getTime() < today.getTime()
              const afterMax = Boolean(max) && iso > max
              const cls =
                'hf-calpop-day' +
                (iso === selectedIso ? ' is-selected' : '') +
                (iso === todayIso ? ' is-today' : '')
              return (
                <button
                  key={iso}
                  type="button"
                  className={cls}
                  disabled={past || afterMax}
                  aria-label={formatEu(d)}
                  aria-pressed={iso === selectedIso}
                  onClick={() => {
                    onChange(iso)
                    close(true)
                  }}
                >
                  {d.getDate()}
                </button>
              )
            })}
          </div>
          {clearable && (
            <div className="hf-calpop-foot">
              <button
                type="button"
                className="hf-calpop-clear"
                disabled={!selected}
                onClick={() => {
                  onChange('')
                  close(true)
                }}
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
