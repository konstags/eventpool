import type { ReactNode } from 'react'

type Props = {
  title: string
  summary?: string
  open: boolean
  onToggle: () => void
  children: ReactNode
  /** Label on the right when collapsed (default "Edit"). */
  closedLabel?: string
}

/** A boxed section with a full-width clickable header that expands and collapses. */
export default function Collapsible({ title, summary, open, onToggle, children, closedLabel = 'Edit' }: Props) {
  return (
    <div className={'hf-coll' + (open ? ' is-open' : '')}>
      <button type="button" className="hf-coll-head" aria-expanded={open} onClick={onToggle}>
        <span className="hf-coll-chev" aria-hidden="true">{open ? '▾' : '▸'}</span>
        <span className="hf-coll-title">{title}</span>
        {!open && summary && <span className="hf-coll-sum">{summary}</span>}
        <span className="hf-coll-edit" aria-hidden="true">{open ? 'Close' : closedLabel}</span>
      </button>
      {open && <div className="hf-coll-body">{children}</div>}
    </div>
  )
}
