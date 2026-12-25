import { formatShortDate, resolveSeason, type ResolvedSeason, type SeasonPreset } from './hikeDetails'

export interface HikeForecast {
  date: string
  tempMin: number
  tempMax: number
  precipProb: number
  precipMm: number
  windMaxKmh: number
  rainExpected: boolean
}

export interface PackingItem {
  id: string
  text: string
}

export interface PackingSection {
  id: string
  title: string
  items: PackingItem[]
}

export function isRainExpected(precipProb: number, precipMm: number): boolean {
  return precipProb >= 50 || precipMm >= 1
}

function toAthensYmd(date: Date): string {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Athens',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return fmt.format(date)
}

function daysBetweenYmd(fromYmd: string, toYmd: string): number {
  const a = new Date(fromYmd + 'T00:00:00Z').getTime()
  const b = new Date(toYmd + 'T00:00:00Z').getTime()
  return Math.round((b - a) / 86400000)
}

const forecastCache = new Map<string, Promise<HikeForecast | null>>()

export function fetchHikeForecast(
  lat: number | null | undefined,
  lng: number | null | undefined,
  eventDateIso: string,
): Promise<HikeForecast | null> {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return Promise.resolve(null)
  }
  const eventDate = new Date(eventDateIso)
  if (Number.isNaN(eventDate.getTime())) {
    return Promise.resolve(null)
  }

  const targetYmd = toAthensYmd(eventDate)
  const todayYmd = toAthensYmd(new Date())
  const diffDays = daysBetweenYmd(todayYmd, targetYmd)
  // Open-Meteo provides up to 16 forecast days (today + 15 days).
  if (diffDays < 0 || diffDays > 15) {
    return Promise.resolve(null)
  }

  const key = `${lat.toFixed(4)},${lng.toFixed(4)},${targetYmd}`
  const cached = forecastCache.get(key)
  if (cached) return cached

  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${encodeURIComponent(String(lat))}` +
    `&longitude=${encodeURIComponent(String(lng))}` +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max' +
    '&timezone=Europe%2FAthens' +
    `&start_date=${targetYmd}&end_date=${targetYmd}`

  const req = fetch(url)
    .then(async (res) => {
      if (!res.ok) return null
      const json = (await res.json()) as {
        daily?: {
          time?: string[]
          temperature_2m_min?: Array<number | null>
          temperature_2m_max?: Array<number | null>
          precipitation_probability_max?: Array<number | null>
          precipitation_sum?: Array<number | null>
          wind_speed_10m_max?: Array<number | null>
        }
      }
      const d = json.daily
      if (!d || !d.time || d.time.length === 0) return null
      const tempMin = Number(d.temperature_2m_min?.[0])
      const tempMax = Number(d.temperature_2m_max?.[0])
      const precipProb = Number(d.precipitation_probability_max?.[0] ?? 0)
      const precipMm = Number(d.precipitation_sum?.[0] ?? 0)
      const windMaxKmh = Number(d.wind_speed_10m_max?.[0] ?? 0)
      if (!Number.isFinite(tempMin) || !Number.isFinite(tempMax)) return null
      return {
        date: d.time[0] ?? targetYmd,
        tempMin,
        tempMax,
        precipProb: Number.isFinite(precipProb) ? precipProb : 0,
        precipMm: Number.isFinite(precipMm) ? precipMm : 0,
        windMaxKmh: Number.isFinite(windMaxKmh) ? windMaxKmh : 0,
        rainExpected: isRainExpected(
          Number.isFinite(precipProb) ? precipProb : 0,
          Number.isFinite(precipMm) ? precipMm : 0,
        ),
      } satisfies HikeForecast
    })
    .catch(() => null)

  forecastCache.set(key, req)
  return req
}

export function formatForecastSummary(forecast: HikeForecast): string {
  const dateLabel = formatShortDate(forecast.date)
  const min = Math.round(forecast.tempMin)
  const max = Math.round(forecast.tempMax)
  const rain = Math.round(forecast.precipProb)
  const parts = [`${min}–${max}°C`, `rain ${rain}%`]
  if (forecast.windMaxKmh >= 35) {
    parts.push(`wind ${Math.round(forecast.windMaxKmh)} km/h`)
  }
  return `Forecast for ${dateLabel}: ${parts.join(', ')}`
}

const GENERAL_ITEMS: PackingItem[] = [
  { id: 'gen-water', text: 'Sufficient water for the entire hike' },
  { id: 'gen-food', text: 'Snacks and a packed lunch' },
  { id: 'gen-boots', text: 'Hiking boots or trail shoes with good grip' },
  { id: 'gen-trousers', text: 'Comfortable hiking trousers' },
  { id: 'gen-backpack', text: 'Backpack with your essentials' },
  { id: 'gen-phone', text: 'Charged phone and power bank' },
  { id: 'gen-id', text: 'ID and health insurance card' },
  { id: 'gen-sun', text: 'Sunglasses and sunscreen' },
]

const SEASON_LABELS: Record<ResolvedSeason, string> = {
  winter: 'Winter gear',
  autumn: 'Autumn gear',
  spring: 'Spring gear',
  summer: 'Summer gear',
}

const SEASON_ITEMS: Record<ResolvedSeason, PackingItem[]> = {
  winter: [
    { id: 'win-base', text: 'Thermal base layer' },
    { id: 'win-fleece', text: 'Warm mid-layer (fleece)' },
    { id: 'win-jacket', text: 'Waterproof and windproof jacket' },
    { id: 'win-hat', text: 'Warm hat, gloves, and neck buff' },
    { id: 'win-poles', text: 'Trekking poles (if available)' },
  ],
  autumn: [
    { id: 'aut-base', text: 'Technical or thermal base layer' },
    { id: 'aut-fleece', text: 'Warm mid-layer (fleece)' },
    { id: 'aut-jacket', text: 'Waterproof and windproof jacket' },
    { id: 'aut-hat', text: 'Warm hat, gloves, and neck buff' },
    { id: 'aut-poles', text: 'Trekking poles (if available)' },
    { id: 'aut-umbrella', text: 'Compact umbrella (if rain is forecast)' },
  ],
  spring: [
    { id: 'spr-base', text: 'Breathable base layer' },
    { id: 'spr-mid', text: 'Light fleece or windbreaker' },
    { id: 'spr-rain', text: 'Light waterproof jacket' },
    { id: 'spr-hat', text: 'Sun hat or cap' },
    { id: 'spr-poles', text: 'Trekking poles (if available)' },
  ],
  summer: [
    { id: 'sum-top', text: 'Breathable light top' },
    { id: 'sum-hat', text: 'Sun hat or cap' },
    { id: 'sum-water', text: 'Extra water (at least 2 L)' },
    { id: 'sum-sunscreen', text: 'High-SPF sunscreen' },
    { id: 'sum-shell', text: 'Light windbreaker for the summit' },
  ],
}

export function buildPackingSections(input: {
  eventDateIso: string
  seasonPreset?: SeasonPreset | null
  bringExtra?: string[] | null
  forecast: HikeForecast | null
  /** false for non-hiking activities: a short generic list instead of the hiking list. */
  hiking?: boolean
}): PackingSection[] {
  if (input.hiking === false) return buildGenericPackingSections(input.bringExtra)
  const sections: PackingSection[] = [
    { id: 'general', title: 'General essentials', items: GENERAL_ITEMS },
  ]

  const season = resolveSeason(input.seasonPreset, input.eventDateIso)
  sections.push({
    id: `season-${season}`,
    title: SEASON_LABELS[season],
    items: SEASON_ITEMS[season],
  })

  if (input.forecast) {
    const weatherItems: PackingItem[] = []
    if (input.forecast.rainExpected) {
      weatherItems.push(
        { id: 'wx-umbrella', text: 'Umbrella (a waterproof jacket is best while hiking)' },
        { id: 'wx-raincover', text: 'Rain cover for backpack' },
        { id: 'wx-spare', text: 'Full change of clothes and spare shoes to leave in the car' },
      )
    }
    if (input.forecast.tempMin < 3) {
      weatherItems.push(
        { id: 'wx-cold-layer', text: 'Extra warm insulating layer' },
        { id: 'wx-warmers', text: 'Hand warmers' },
      )
    }
    if (input.forecast.windMaxKmh >= 35) {
      weatherItems.push({ id: 'wx-wind', text: 'Windproof outer layer' })
    }
    if (input.forecast.tempMax > 28) {
      weatherItems.push(
        { id: 'wx-hot-water', text: 'Extra water for heat' },
        { id: 'wx-electrolytes', text: 'Electrolytes' },
      )
    }
    if (weatherItems.length > 0) {
      sections.push({
        id: 'weather',
        title: 'For the forecast',
        items: weatherItems,
      })
    }
  }

  const extras = (input.bringExtra ?? []).map((x) => x.trim()).filter(Boolean)
  if (extras.length > 0) {
    sections.push({
      id: 'organizer',
      title: 'From the organizer',
      items: extras.map((text, idx) => ({ id: `org-${idx}-${text.slice(0, 24)}`, text })),
    })
  }

  return sections
}

function storageKey(eventId: string): string {
  return `hikeflow:packing:${eventId}`
}

export function loadCheckedPackingItems(eventId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(storageKey(eventId))
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((x): x is string => typeof x === 'string'))
  } catch {
    return new Set()
  }
}

export function saveCheckedPackingItems(eventId: string, checked: Set<string>): void {
  try {
    window.localStorage.setItem(storageKey(eventId), JSON.stringify(Array.from(checked)))
  } catch {
    // Ignore storage quota / private-mode errors.
  }
}

const GENERIC_ITEMS: PackingItem[] = [
  { id: 'gen-water', text: 'Water bottle' },
  { id: 'gen-snack', text: 'Snacks or packed lunch' },
  { id: 'gen-clothes', text: 'Clothes suitable for the weather' },
  { id: 'gen-sun', text: 'Sunscreen, sunglasses and a hat' },
  { id: 'gen-cash', text: 'Cash or card' },
  { id: 'gen-phone', text: 'Phone and charger' },
]

/** Short list for activities other than hiking, plus anything the organizer added. */
export function buildGenericPackingSections(bringExtra?: string[] | null): PackingSection[] {
  const sections: PackingSection[] = [{ id: 'generic', title: 'Essentials', items: GENERIC_ITEMS }]
  const extras = (bringExtra ?? []).map((x) => x.trim()).filter(Boolean)
  if (extras.length > 0) {
    sections.push({
      id: 'organizer',
      title: 'From the organizer',
      items: extras.map((text, idx) => ({ id: `org-${idx}-${text.slice(0, 24)}`, text })),
    })
  }
  return sections
}
