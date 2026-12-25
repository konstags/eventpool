import { useState } from 'react'
import {
  ACTIVITY_PRESETS,
  CUSTOM_ACTIVITY_ICON,
  MAX_ACTIVITY_LENGTH,
  getActivity,
  normalizeCustomActivity,
} from '../lib/activities'

/** Dropdown value + custom text for a stored activity_type. */
export function activityToPicker(type: string | null | undefined): { activity: string; custom: string } {
  const info = getActivity(type)
  return info.isCustom ? { activity: 'other', custom: info.label } : { activity: info.key, custom: '' }
}

/** Stored value for the current picker choice (custom text normalized; blank custom = 'hiking'). */
export function pickerToActivity(activity: string, custom: string): string {
  return activity === 'other' ? normalizeCustomActivity(custom) : activity
}

/** Activities shown as chips straight away, in this order. The rest sit behind "More…". */
const COMMON_KEYS = ['hiking', 'rafting', 'skiing', 'biking', 'climbing', 'beach']

const shortLabel = (a: { label: string; shortLabel?: string }) => a.shortLabel ?? a.label

/** Activity chips with presets plus "More…" / "Other…" and a free-text input, shared by New event and the organizer editor. */
export default function ActivityPicker({
  id,
  activity,
  custom,
  onActivityChange,
  onCustomChange,
  autoFocusCustom = true,
  className = 'hf-pay-field',
}: {
  id: string
  activity: string
  custom: string
  onActivityChange: (v: string) => void
  onCustomChange: (v: string) => void
  autoFocusCustom?: boolean
  className?: string
}) {
  const isOther = activity === 'other'
  const preset = ACTIVITY_PRESETS.find((a) => a.key === activity)
  const isUncommonPreset = !!preset && !COMMON_KEYS.includes(preset.key)
  const [moreOpen, setMoreOpen] = useState(() => isUncommonPreset || isOther)

  const common = COMMON_KEYS.map((k) => ACTIVITY_PRESETS.find((a) => a.key === k)).filter(
    (a): a is (typeof ACTIVITY_PRESETS)[number] => !!a,
  )
  const rest = ACTIVITY_PRESETS.filter((a) => !COMMON_KEYS.includes(a.key))
  const customText = custom.trim()

  const chip = (key: string, icon: string, text: string, selected: boolean, onClick: () => void, title?: string) => (
    <button
      key={key}
      type="button"
      className={'hf-act-chip' + (selected ? ' is-selected' : '')}
      aria-pressed={selected}
      title={title}
      onClick={onClick}
    >
      <span aria-hidden="true">{icon}</span> {text}
    </button>
  )

  const pickPreset = (key: string) => () => onActivityChange(key)
  const pickOther = () => {
    if (!isOther) onActivityChange('other')
  }

  return (
    <div className={className + ' hf-activity-picker'}>
      <span className="hf-activity-label" id={id + '-label'}>Activity</span>
      <div className="hf-act-chips" role="group" aria-labelledby={id + '-label'} id={id}>
        {common.map((a) => chip(a.key, a.icon, shortLabel(a), activity === a.key, pickPreset(a.key), a.label))}
        {/* A chosen activity that is not one of the common ones stays visible while "More…" is closed. */}
        {!moreOpen && isUncommonPreset && preset && chip(preset.key, preset.icon, shortLabel(preset), true, () => {}, preset.label)}
        {!moreOpen && isOther &&
          chip('other-current', CUSTOM_ACTIVITY_ICON, customText || 'Other…', true, pickOther, customText || undefined)}
        <button
          type="button"
          className="hf-act-chip hf-act-chip-more"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        >
          {moreOpen ? 'Less' : 'More…'}
        </button>
        {moreOpen && rest.map((a) => chip(a.key, a.icon, shortLabel(a), activity === a.key, pickPreset(a.key), a.label))}
        {moreOpen && chip('other', CUSTOM_ACTIVITY_ICON, isOther && customText ? customText : 'Other…', isOther, pickOther, isOther && customText ? customText : undefined)}
      </div>
      {isOther && (
        <input
          id={id + '-custom'}
          type="text"
          value={custom}
          maxLength={MAX_ACTIVITY_LENGTH}
          onChange={(e) => onCustomChange(e.target.value)}
          placeholder="Type the activity, e.g. Horse riding"
          aria-label="Other activity"
          autoFocus={autoFocusCustom}
        />
      )}
    </div>
  )
}
