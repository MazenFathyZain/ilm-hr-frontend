import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { Adjustment, User } from '../api/types'
import { Icon } from '../components/Icon'
import { useToast } from '../components/Toast'
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Person } from '../components/ui'
import { useI18n } from '../i18n/I18nContext'
import { fmtDate, fmtMoney, today } from '../lib/format'
import { useApi } from '../lib/useApi'

export function AdjustmentsPage() {
  const toast = useToast()
  const { t } = useI18n()
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('')
  const [userId, setUserId] = useState('')
  const [adding, setAdding] = useState(false)
  const users = useApi(() => api.get<User[]>('/users', { active: 'true' }))
  const { data, error, loading, reload } = useApi(() => api.get<Adjustment[]>('/adjustments', { kind, status, user_id: userId }), [kind, status, userId])
  const pending = useApi(() => api.get<Adjustment[]>('/adjustments', { status: 'pending' }), [data])
  const [reviewing, setReviewing] = useState<number | null>(null)

  async function review(a: Adjustment, decision: 'approve' | 'reject') {
    setReviewing(a.id)
    try {
      await api.patch(`/adjustments/${a.id}/${decision}`)
      toast(decision === 'approve' ? t('penalty_approved') : t('penalty_rejected'))
      reload()
    } catch (e) {
      toast.error(e)
    } finally {
      setReviewing(null)
    }
  }

  async function remove(a: Adjustment) {
    if (!confirm(t('confirm_delete_entry'))) return
    await api.del(`/adjustments/${a.id}`).then(() => { toast(t('deleted')); reload() }, (e) => toast.error(e))
  }

  return (
    <>
      <PageHeader title={t('adj_title')} subtitle={t('adj_subtitle')} actions={<Button icon="plus" onClick={() => setAdding(true)}>{t('add_entry')}</Button>} />
      {!!pending.data?.length && (
        <div className="notice notice-amber">
          <Icon name="alert" size={16} />
          <span>{t('pending_penalties_notice', { n: pending.data.length })}</span>
          {status !== 'pending' && <Button size="sm" variant="secondary" onClick={() => setStatus('pending')}>{t('show_pending')}</Button>}
        </div>
      )}
      <Card>
        <div className="toolbar">
          <Field label={t('type')}>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">{t('all')}</option><option value="reward">{t('rewards')}</option><option value="penalty">{t('penalties')}</option>
            </select>
          </Field>
          <Field label={t('adj_status')}>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t('all')}</option>
              <option value="pending">{t('adj_status_pending')}</option>
              <option value="approved">{t('adj_status_approved')}</option>
              <option value="rejected">{t('adj_status_rejected')}</option>
            </select>
          </Field>
          <Field label={t('employee')}>
            <select value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">{t('all')}</option>
              {users.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
        </div>
        {loading && !data ? <Loading /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data?.length ? <Empty icon="award">{t('nothing_recorded')}</Empty> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>{t('date')}</th><th>{t('employee')}</th><th>{t('type')}</th><th>{t('reason')}</th><th className="end">{t('amount')}</th><th>{t('adj_status')}</th><th>{t('by')}</th><th /></tr></thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id} className={a.status === 'rejected' ? 'row-muted' : undefined}>
                    <td className="nowrap">{fmtDate(a.date)}</td>
                    <td><Person name={a.user_name} /></td>
                    <td><Badge tone={a.kind === 'reward' ? 'green' : 'red'}><Icon name={a.kind === 'reward' ? 'award' : 'alert'} size={12} />{a.kind === 'reward' ? t('reward') : t('penalty')}</Badge></td>
                    <td className="wrap">
                      {a.reason}
                      {a.source === 'late_auto' && <div><Badge tone="blue"><Icon name="clock" size={12} />{t('adj_auto_late')}</Badge></div>}
                    </td>
                    <td className={`end ${a.kind === 'reward' ? 'text-green' : 'text-red'}`}>
                      {a.amount ? `${a.kind === 'reward' ? '+' : '−'}${fmtMoney(a.amount)}` : '—'}
                      {a.hours ? <div className="small muted">{t('hours_count', { n: Number(a.hours) })}</div> : null}
                      {a.days ? <div className="small muted">{t('days_count', { n: Number(a.days) })}</div> : null}
                    </td>
                    <td>
                      <Badge tone={a.status === 'pending' ? 'amber' : a.status === 'rejected' ? 'gray' : 'green'}>{t(a.status === 'pending' ? 'adj_status_pending' : a.status === 'rejected' ? 'adj_status_rejected' : 'adj_status_approved')}</Badge>
                    </td>
                    <td className="small muted">
                      {a.source === 'late_auto' ? t('adj_by_system') : a.created_by_name}
                      {a.reviewed_by_name && <div>{t('adj_reviewed_by', { name: a.reviewed_by_name })}</div>}
                    </td>
                    <td className="end nowrap">
                      {a.status === 'pending' ? (
                        <>
                          <Button size="sm" icon="check" loading={reviewing === a.id} onClick={() => review(a, 'approve')}>{t('approve')}</Button>
                          {' '}
                          <Button size="sm" variant="ghost" disabled={reviewing === a.id} onClick={() => review(a, 'reject')}>{t('reject')}</Button>
                        </>
                      ) : a.source === 'late_auto' && a.status === 'rejected' ? null : (
                        <Button size="sm" variant="ghost" onClick={() => remove(a)}>{a.source === 'late_auto' ? t('cancel_penalty') : t('delete')}</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {adding && <AdjustmentForm users={users.data ?? []} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload() }} />}
    </>
  )
}

function AdjustmentForm({ users, onClose, onSaved }: { users: User[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const { t } = useI18n()
  const [form, setForm] = useState({ user_id: '', kind: 'reward', amount: '', hours: '', reason: '', date: today() })
  const [byHours, setByHours] = useState(false)
  const selected = users.find((u) => String(u.id) === form.user_id)
  const rate = selected?.salary_type === 'hourly' ? Number(selected.hourly_rate ?? 0) : 0
  const useHours = byHours && rate > 0
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<unknown>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setFormError(null)
    try {
      const { hours, ...rest } = form
      await api.post('/adjustments', useHours
        ? { ...rest, user_id: Number(form.user_id), hours: Number(hours) }
        : { ...rest, user_id: Number(form.user_id), amount: Number(form.amount || 0) })
      toast(t('saved_notified'))
      onSaved()
    } catch (err) {
      setFormError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={t('add_adj_title')} onClose={onClose} error={formError} footer={
      <><Button variant="secondary" onClick={onClose}>{t('cancel')}</Button><Button type="submit" form="adj-form" icon="check" loading={busy}>{t('save')}</Button></>
    }>
      <form id="adj-form" className="form-grid" onSubmit={submit} onChange={() => setFormError(null)}>
        <Field label={`${t('employee')} *`}>
          <select required value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}>
            <option value="">{t('select')}</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label={`${t('type')} *`}>
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="reward">{t('reward')}</option><option value="penalty">{t('penalty')}</option>
          </select>
        </Field>
        {rate > 0 && (
          <Field label={t('adj_calc_by')} hint={t('adj_hourly_rate_hint', { rate: fmtMoney(rate) })}>
            <select value={byHours ? 'hours' : 'amount'} onChange={(e) => setByHours(e.target.value === 'hours')}>
              <option value="amount">{t('adj_by_amount')}</option><option value="hours">{t('adj_by_hours')}</option>
            </select>
          </Field>
        )}
        {useHours ? (
          <Field label={`${t('hours')} *`} hint={t('adj_hours_total', { amount: fmtMoney(Math.round(Number(form.hours || 0) * rate * 100) / 100) })}>
            <input type="number" required min={0.01} step="0.01" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
          </Field>
        ) : (
          <Field label={t('amount')} hint={t('amount_hint')}><input type="number" min={0} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
        )}
        <Field label={`${t('date')} *`}><input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
        <Field label={`${t('reason')} *`} wide><textarea required rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
      </form>
    </Modal>
  )
}
