import { useState } from 'react'
import { downloadIcs, googleCalendarUrl, type CalendarHike } from '../lib/calendar'

export default function AddToCalendar({ hike }: { hike: CalendarHike }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="hf-cal">
      <button type="button" className="hf-btn hf-btn-ghost" onClick={() => setOpen((o) => !o)}>
        {'\u{1F4C6}'} Add to calendar
      </button>
      {open && (
        <div className="hf-cal-menu">
          <a href={googleCalendarUrl(hike)} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
            Google Calendar
          </a>
          <button
            type="button"
            onClick={() => {
              downloadIcs(hike)
              setOpen(false)
            }}
          >
            Download .ics (Apple, Outlook, phone)
          </button>
        </div>
      )}
    </div>
  )
}
