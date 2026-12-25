import { useState } from 'react'
import { supabase } from '../lib/supabase'

interface AdminEvent {
  id: string
  title: string
  is_cancelled?: boolean | null
}

type Props<T extends AdminEvent> = {
  event: T
  realJoined: number
  onChanged: (updated: T) => void
  onDeleted: (eventId: string) => void
}

function errText(err: unknown, fallback: string): string {
  return (err as { message?: string })?.message || fallback
}

/** Small Cancel / Delete buttons for the organizer card header, with in-app confirm dialogs. */
export default function HikeAdminActions<T extends AdminEvent>({ event, realJoined, onChanged, onDeleted }: Props<T>) {
  const [dialog, setDialog] = useState<'cancel' | 'delete' | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cancelled = Boolean(event.is_cancelled)

  function close() {
    if (busy) return
    setDialog(null)
    setError(null)
  }

  async function setCancelled(next: boolean) {
    setBusy(true)
    setError(null)
    try {
      const { data, error: rpcError } = await supabase.rpc('set_hike_cancelled', {
        p_event_id: event.id,
        p_cancelled: next,
        p_reason: next ? reason.trim() || null : null,
      })
      if (rpcError) throw rpcError
      onChanged(data as T)
      setDialog(null)
      setReason('')
    } catch (err) {
      const text = errText(err, 'Could not update the event.')
      if (next) setError(text)
      else window.alert(text)
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    setBusy(true)
    setError(null)
    try {
      const { error: rpcError } = await supabase.rpc('delete_hike', { p_event_id: event.id })
      if (rpcError) throw rpcError
      setDialog(null)
      onDeleted(event.id)
    } catch (err) {
      setError(errText(err, 'Could not delete the event.'))
      setBusy(false)
    }
  }

  return (
    <div className="hf-admin-actions">
      <button
        type="button"
        className="hf-admin-btn"
        disabled={busy}
        onClick={() => (cancelled ? setCancelled(false) : setDialog('cancel'))}
      >
        {cancelled ? 'Undo cancel' : 'Cancel event'}
      </button>
      <button
        type="button"
        className="hf-admin-btn hf-admin-btn-danger"
        disabled={busy || realJoined > 0}
        title={realJoined > 0 ? 'People have joined, so you can only cancel.' : 'Delete this event'}
        onClick={() => setDialog('delete')}
      >
        <span aria-hidden="true">🗑</span> Delete
      </button>

      {dialog && (
        <div className="hf-modal-backdrop" onClick={close}>
          <div
            className="hf-modal hf-confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby={'hf-confirm-' + event.id}
            onClick={(e) => e.stopPropagation()}
          >
            <p id={'hf-confirm-' + event.id} className="hf-confirm-text">
              {dialog === 'cancel'
                ? 'Cancel this event? Everyone will see it as cancelled and no one can join.'
                : "Delete this event permanently? This can't be undone."}
            </p>
            {dialog === 'cancel' && (
              <div className="hf-pay-field">
                <label htmlFor={'hf-cancel-reason-' + event.id}>Reason (optional)</label>
                <input
                  id={'hf-cancel-reason-' + event.id}
                  type="text"
                  maxLength={200}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Bad weather"
                  autoFocus
                />
              </div>
            )}
            {error && <p className="hf-min-err" style={{ margin: 0, fontSize: '0.88em' }}>{error}</p>}
            <div className="hf-confirm-actions">
              <button type="button" className="hf-btn-sm" disabled={busy} onClick={close}>
                Keep event
              </button>
              <button
                type="button"
                className={'hf-btn-sm ' + (dialog === 'delete' ? 'hf-btn-danger-solid' : 'hf-btn-primary')}
                disabled={busy}
                onClick={() => (dialog === 'cancel' ? setCancelled(true) : handleDelete())}
              >
                {busy ? 'Working...' : dialog === 'cancel' ? 'Cancel event' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
