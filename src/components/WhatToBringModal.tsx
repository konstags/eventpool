import { useEffect, useMemo, useState } from 'react'
import { formatShortDate, type SeasonPreset } from '../lib/hikeDetails'
import {
  buildPackingSections,
  formatForecastSummary,
  loadCheckedPackingItems,
  saveCheckedPackingItems,
  type HikeForecast,
} from '../lib/packingList'

interface WhatToBringModalProps {
  eventId: string
  title: string
  eventDateIso: string
  seasonPreset?: SeasonPreset | null
  bringExtra?: string[] | null
  forecast: HikeForecast | null
  forecastLoading: boolean
  /** false for non-hiking activities: show the short generic list. */
  hiking?: boolean
  onClose: () => void
}

export default function WhatToBringModal({
  eventId,
  title,
  eventDateIso,
  seasonPreset,
  bringExtra,
  forecast,
  forecastLoading,
  hiking = true,
  onClose,
}: WhatToBringModalProps) {
  const [checked, setChecked] = useState<Set<string>>(() => loadCheckedPackingItems(eventId))

  useEffect(() => {
    setChecked(loadCheckedPackingItems(eventId))
  }, [eventId])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const sections = useMemo(
    () =>
      buildPackingSections({
        eventDateIso,
        seasonPreset,
        bringExtra,
        forecast,
        hiking,
      }),
    [eventDateIso, seasonPreset, bringExtra, forecast, hiking],
  )

  const totalItems = sections.reduce((sum, s) => sum + s.items.length, 0)
  const packedCount = sections.reduce(
    (sum, s) => sum + s.items.filter((i) => checked.has(i.id)).length,
    0,
  )

  function toggleItem(itemId: string) {
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(itemId)) next.delete(itemId)
      else next.add(itemId)
      saveCheckedPackingItems(eventId, next)
      return next
    })
  }

  function clearAll() {
    const empty = new Set<string>()
    setChecked(empty)
    saveCheckedPackingItems(eventId, empty)
  }

  return (
    <div
      className="hf-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="hf-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hf-pack-title"
      >
        <div className="hf-modal-head">
          <div>
            <h3 id="hf-pack-title" className="hf-modal-title">
              What to bring
            </h3>
            <p className="hf-modal-sub">
              {title} · {formatShortDate(eventDateIso)}
            </p>
          </div>
          <button
            type="button"
            className="hf-modal-close"
            onClick={onClose}
            aria-label="Close what to bring"
          >
            Close
          </button>
        </div>

        <div className={forecast?.rainExpected ? 'hf-forecast-bar hf-forecast-rain' : 'hf-forecast-bar'}>
          {forecastLoading
            ? 'Checking weather forecast...'
            : forecast
              ? formatForecastSummary(forecast)
              : 'Forecast available closer to the date.'}
        </div>

        <div className="hf-pack-progress">
          <span>
            {packedCount} of {totalItems} packed
          </span>
          {packedCount > 0 && (
            <button type="button" className="hf-link-btn" onClick={clearAll}>
              Clear ticks
            </button>
          )}
        </div>

        <div className="hf-modal-body">
          {sections.map((section) => (
            <section key={section.id} className="hf-pack-section">
              <h4 className="hf-pack-section-title">{section.title}</h4>
              <ul className="hf-pack-list">
                {section.items.map((item) => {
                  const isChecked = checked.has(item.id)
                  return (
                    <li key={item.id} className="hf-pack-item">
                      <label className={isChecked ? 'hf-pack-label hf-pack-done' : 'hf-pack-label'}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleItem(item.id)}
                        />
                        <span>{item.text}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
