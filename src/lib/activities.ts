// Activity types for events. Presets are stored by key (e.g. 'rafting');
// a custom type typed by the organizer is stored as its free text.

export interface ActivityPreset {
  key: string
  label: string
  icon: string
  /** Shorter name for chips; falls back to label. */
  shortLabel?: string
  /** Accent colour for the card stripe and date badge. */
  color?: string
  /** Dark shade of the accent colour, for text on the tinted date badge. */
  ink?: string
}

export const ACTIVITY_PRESETS: ActivityPreset[] = [
  { key: 'hiking', label: 'Hiking', icon: '\u{1F97E}', color: '#15803d', ink: '#14532d' },
  { key: 'rafting', label: 'Rafting', icon: '\u{1F6A3}', color: '#2563eb', ink: '#1e3a8a' },
  { key: 'kayaking', label: 'Kayaking / canoeing', icon: '\u{1F6F6}', shortLabel: 'Kayaking', color: '#0f766e', ink: '#134e4a' },
  { key: 'skiing', label: 'Skiing / snowboarding', icon: '\u26F7\uFE0F', shortLabel: 'Skiing', color: '#0ea5e9', ink: '#075985' },
  { key: 'climbing', label: 'Climbing / via ferrata', icon: '\u{1F9D7}', shortLabel: 'Climbing', color: '#ea580c', ink: '#9a3412' },
  { key: 'biking', label: 'Mountain biking / cycling', icon: '\u{1F6B5}', shortLabel: 'Biking', color: '#d97706', ink: '#92400e' },
  { key: 'canyoning', label: 'Canyoning', icon: '\u{1F3DE}\uFE0F', color: '#0891b2', ink: '#155e75' },
  { key: 'diving', label: 'Diving / snorkeling', icon: '\u{1F93F}', shortLabel: 'Diving', color: '#4f46e5', ink: '#3730a3' },
  { key: 'beach', label: 'Beach day', icon: '\u{1F3D6}\uFE0F', shortLabel: 'Beach', color: '#ca8a04', ink: '#854d0e' },
  { key: 'camping', label: 'Camping', icon: '\u26FA', color: '#6b7240', ink: '#3f4526' },
  { key: 'running', label: 'Trail running', icon: '\u{1F3C3}', shortLabel: 'Running', color: '#dc2626', ink: '#991b1b' },
  { key: 'food', label: 'Wine or food tour', icon: '\u{1F377}', shortLabel: 'Food tour', color: '#9f1239', ink: '#881337' },
  { key: 'outing', label: 'Team outing', icon: '\u{1F3B3}', color: '#9333ea', ink: '#6b21a8' },
]

export const CUSTOM_ACTIVITY_ICON = '\u2728'
export const MAX_ACTIVITY_LENGTH = 40

export interface ActivityInfo {
  /** Stable key used for filtering: preset key, or the lower-cased custom text. */
  key: string
  label: string
  icon: string
  isHiking: boolean
  isCustom: boolean
  /** Accent colour (card stripe, date badge tint). */
  color: string
  /** Dark shade of the accent colour, for text on the tinted date badge. */
  ink: string
}

const clean = (v: string | null | undefined) => (v ?? '').replace(/\s+/g, ' ').trim()

/** Resolve a stored activity_type (missing/empty means hiking). */
export function getActivity(type: string | null | undefined): ActivityInfo {
  const raw = clean(type)
  const lower = raw.toLowerCase()
  if (!raw) {
    const h = ACTIVITY_PRESETS[0]
    return { key: h.key, label: h.label, icon: h.icon, isHiking: true, isCustom: false, ...activityColors(h) }
  }
  const preset = ACTIVITY_PRESETS.find((p) => p.key === lower || p.label.toLowerCase() === lower)
  if (preset) {
    return { key: preset.key, label: preset.label, icon: preset.icon, isHiking: preset.key === 'hiking', isCustom: false, ...activityColors(preset) }
  }
  return { key: 'custom:' + lower, label: raw, icon: CUSTOM_ACTIVITY_ICON, isHiking: false, isCustom: true, color: CUSTOM_ACTIVITY_COLOR, ink: CUSTOM_ACTIVITY_INK }
}

/** Value to send to the database for a custom type: trimmed, or a preset key if it matches one. */
export function normalizeCustomActivity(text: string): string {
  const raw = clean(text)
  if (!raw) return 'hiking'
  const info = getActivity(raw)
  return info.isCustom ? raw : info.key
}

export interface ActivityChip {
  key: string
  label: string
  icon: string
}

/** Distinct activities among the given events, presets in preset order first, then custom types A–Z. */
export function activityChips(types: (string | null | undefined)[]): ActivityChip[] {
  const seen = new Map<string, ActivityInfo>()
  for (const t of types) {
    const a = getActivity(t)
    if (!seen.has(a.key)) seen.set(a.key, a)
  }
  const order = (a: ActivityInfo) => {
    const i = ACTIVITY_PRESETS.findIndex((p) => p.key === a.key)
    return i === -1 ? ACTIVITY_PRESETS.length : i
  }
  return [...seen.values()]
    .sort((a, b) => order(a) - order(b) || a.label.localeCompare(b.label))
    .map((a) => ({ key: a.key, label: a.label, icon: a.icon }))
}

/** Neutral slate for custom activity types. */
export const CUSTOM_ACTIVITY_COLOR = '#64748b'
export const CUSTOM_ACTIVITY_INK = '#334155'

function activityColors(p: ActivityPreset): { color: string; ink: string } {
  return { color: p.color ?? CUSTOM_ACTIVITY_COLOR, ink: p.ink ?? CUSTOM_ACTIVITY_INK }
}

/** Accent colour for a stored activity_type (custom types get neutral slate). */
export function activityColor(type: string | null | undefined): string {
  return getActivity(type).color
}
