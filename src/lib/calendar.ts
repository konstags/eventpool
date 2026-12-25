// Calendar helpers: Google Calendar link and a downloadable .ics file.

export interface CalendarHike {
  id: string
  title: string
  description: string | null
  location: string
  event_date: string
  end_date?: string | null
  trailhead_lat?: number | null
  trailhead_lng?: number | null
}

const DEFAULT_HOURS = 6

function range(h: CalendarHike): { start: Date; end: Date } {
  const start = new Date(h.event_date)
  const end = h.end_date
    ? new Date(h.end_date)
    : new Date(start.getTime() + DEFAULT_HOURS * 60 * 60 * 1000)
  return { start, end }
}

// 20261219T063000Z
function utcStamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function appLink(): string {
  return window.location.origin + window.location.pathname + '#/hikes'
}

function locationText(h: CalendarHike): string {
  const coords =
    h.trailhead_lat != null && h.trailhead_lng != null
      ? h.trailhead_lat.toFixed(5) + ',' + h.trailhead_lng.toFixed(5)
      : ''
  return coords ? coords + ' (' + h.location + ')' : h.location
}

function detailsText(h: CalendarHike): string {
  return (h.description ? h.description + '\n\n' : '') + 'EventPool: ' + appLink()
}

export function googleCalendarUrl(h: CalendarHike): string {
  const { start, end } = range(h)
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: h.title,
    dates: utcStamp(start) + '/' + utcStamp(end),
    details: detailsText(h),
    location: locationText(h),
  })
  return 'https://calendar.google.com/calendar/render?' + params.toString()
}

function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

export function buildIcs(h: CalendarHike): string {
  const { start, end } = range(h)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EventPool//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + h.id + '@hikeflow',
    'DTSTAMP:' + utcStamp(new Date()),
    'DTSTART:' + utcStamp(start),
    'DTEND:' + utcStamp(end),
    'SUMMARY:' + icsEscape(h.title),
    'DESCRIPTION:' + icsEscape(detailsText(h)),
    'LOCATION:' + icsEscape(locationText(h)),
    'URL:' + appLink(),
  ]
  if (h.trailhead_lat != null && h.trailhead_lng != null) {
    lines.push('GEO:' + h.trailhead_lat + ';' + h.trailhead_lng)
  }
  lines.push('END:VEVENT', 'END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}

export function downloadIcs(h: CalendarHike) {
  const blob = new Blob([buildIcs(h)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = h.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() + '.ics'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
