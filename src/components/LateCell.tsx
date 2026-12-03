import { useState } from 'react'
import { api } from '../api/client'
import type { AttendanceRecord } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { useI18n } from '../i18n/I18nContext'
import { fmtDate, fmtMinutes } from '../lib/format'
import { useToast } from './Toast'
import { Badge, Button, Field, Modal } from './ui'

/**
 * Late minutes of an attendance record. An excused day shows an "excused" badge (with who excused it and why on
 * hover); managers can excuse a late day or undo the excuse from here.
 */
export function LateCell({ rec, name, onChanged }: { rec: AttendanceRecord | null | undefined; name: string; onChanged: () => void }) {
  const { isManager } = useAuth()
  const { t } = useI18n()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!rec?.late_minutes && !rec?.late_excused) return <>—</>

  async function undo() {
    if (!rec) return
    setBusy(true)
    try {
      await api.put('/attendance/late-excuse', { user_id: rec.user_id, work_date: rec.work_date, excused: false })
      toast(t('late_excuse_removed'))
      onChanged()
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  const tip = rec.late_excused
    ? [rec.late_excused_by_name && t('late_excused_by', { name: rec.late_excused_by_name }), rec.late_excuse_reason].filter(Boolean).join(' — ')
    : undefined
  return (
    <div className="late-cell">
      <span className={rec.late_excused ? 'late-excused' : undefined}>
        <Badge tone={rec.late_excused ? 'gray' : 'amber'}>{fmtMinutes(rec.late_minutes)}</Badge>
      </span>
      {rec.late_excused && <span title={tip}><Badge tone="green">{t('late_excused')}</Badge></span>}
      {isManager && (rec.late_excused
        ? <Button size="sm" variant="ghost" loading={busy} onClick={undo}>{t('late_excuse_undo')}</Button>
        : <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{t('late_excuse')}</Button>)}
      {rec.late_excused && rec.late_excuse_reason && <div className="muted small">{rec.late_excuse_reason}</div>}
      {open && <ExcuseModal rec={rec} name={name} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onChanged() }} />}
    </div>
  )
}

function ExcuseModal({ rec, name, onClose, onSaved }: { rec: AttendanceRecord; name: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await api.put('/attendance/late-excuse', { user_id: rec.user_id, work_date: rec.work_date, excused: true, reason: reason.trim() || undefined })
      toast(t('late_excuse_saved'))
      onSaved()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={t('late_excuse_title', { name })} onClose={onClose} error={error} footer={
      <>
        <span className="spacer" />
        <Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>
        <Button onClick={save} loading={busy} icon="check">{t('late_excuse')}</Button>
      </>
    }>
      <p className="muted small">{t('late_excuse_hint', { date: fmtDate(rec.work_date), time: fmtMinutes(rec.late_minutes) })}</p>
      <Field label={t('reason')} wide><input value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} placeholder={t('late_excuse_reason_ph')} autoFocus /></Field>
    </Modal>
  )
}
