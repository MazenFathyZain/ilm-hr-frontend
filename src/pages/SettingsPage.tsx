import { useState, type FormEvent } from 'react'
import { api } from '../api/client'
import type { Holiday, LatePenaltyTier, Settings } from '../api/types'
import { Icon } from '../components/Icon'
import { useToast } from '../components/Toast'
import { Button, Card, ErrorBox, Field, Loading, PageHeader } from '../components/ui'
import { useI18n } from '../i18n/I18nContext'
import { fmtLongDate, weekdayLabel } from '../lib/format'
import { useApi } from '../lib/useApi'

export function SettingsPage() {
  const { data, error, loading, reload } = useApi(() => api.get<Settings>('/settings'))
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={reload} />
  return data && <SettingsForm initial={data} />
}

function SettingsForm({ initial }: { initial: Settings }) {
  const toast = useToast()
  const { t } = useI18n()
  const holidays = useApi(() => api.get<Holiday[]>('/holidays'))
  const [form, setForm] = useState(initial)
  const [docs, setDocs] = useState(initial.required_documents.join('\n'))
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<unknown>(null)
  const [holiday, setHoliday] = useState({ date: '', name: '' })

  async function save(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (form.work_end <= form.work_start) return setFormError(new Error(t('end_after_start')))
    setBusy(true)
    try {
      const saved = await api.patch<Settings>('/settings', { ...form, required_documents: docs.split('\n').map((d) => d.trim()).filter(Boolean) })
      setForm(saved)
      toast(t('settings_saved'))
    } catch (err) {
      setFormError(err)
    } finally {
      setBusy(false)
    }
  }

  async function addHoliday(e: FormEvent) {
    e.preventDefault()
    await api.put('/holidays', holiday).then(() => { setHoliday({ date: '', name: '' }); holidays.reload() }, (err) => toast.error(err))
  }

  const tiers = form.late_penalty_tiers ?? []
  const setTiers = (next: LatePenaltyTier[]) => setForm({ ...form, late_penalty_tiers: next })
  const setTier = (i: number, tier: LatePenaltyTier) => setTiers(tiers.map((x, j) => (j === i ? tier : x)))

  const toggleDay = (d: number) => setForm({ ...form, weekend_days: form.weekend_days.includes(d) ? form.weekend_days.filter((x) => x !== d) : [...form.weekend_days, d] })

  return (
    <>
      <PageHeader title={t('set_title')} subtitle={t('set_subtitle')} />
      <form onSubmit={save} onChange={() => setFormError(null)}>
        <Card title={t('company_hours')} icon="clock" actions={<Button type="submit" icon="check" loading={busy}>{t('save_settings')}</Button>}>
          <ErrorBox compact error={formError} />
          <div className="form-grid">
            <Field label={t('company_name')}><input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} /></Field>
            <Field label={t('timezone')} hint={t('tz_hint')}><input dir="ltr" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} /></Field>
            <Field label={t('work_starts')}><input type="time" value={form.work_start} onChange={(e) => setForm({ ...form, work_start: e.target.value })} /></Field>
            <Field label={t('work_ends')}><input type="time" value={form.work_end} onChange={(e) => setForm({ ...form, work_end: e.target.value })} /></Field>
            <Field label={t('grace')} hint={t('grace_hint')}><input type="number" min={0} value={form.late_grace_minutes} onChange={(e) => setForm({ ...form, late_grace_minutes: Number(e.target.value) })} /></Field>
            <Field label={t('currency')}><input dir="ltr" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></Field>
            <label className="switch-row field-wide">
              <input type="checkbox" checked={form.auto_checkout_on_leave ?? true}
                onChange={(e) => setForm({ ...form, auto_checkout_on_leave: e.target.checked })} />
              <span>
                <strong>{t('auto_checkout_title')}</strong>
                <span className="field-hint" style={{ display: 'block' }}>{t('auto_checkout_hint')}</span>
              </span>
            </label>
            <fieldset className="field-wide plain-fieldset">
              <legend className="field-label">{t('weekend_days')}</legend>
              <div className="chips">
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <label key={i} className={`chip ${form.weekend_days.includes(i) ? 'active' : ''}`}>
                    <input type="checkbox" className="sr-only" checked={form.weekend_days.includes(i)} onChange={() => toggleDay(i)} />{weekdayLabel(i)}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </Card>
        <Card title={t('late_deduction_title')} icon="clock">
          <div className="form-grid">
            <label className="switch-row field-wide">
              <input type="checkbox" checked={form.auto_late_deduction ?? true}
                onChange={(e) => setForm({ ...form, auto_late_deduction: e.target.checked })} />
              <span>
                <strong>{t('auto_late_deduction_title')}</strong>
                <span className="field-hint" style={{ display: 'block' }}>{t('auto_late_deduction_hint', { grace: form.late_grace_minutes })}</span>
              </span>
            </label>
            <Field label={t('standard_daily_hours')} hint={t('standard_daily_hours_hint')}>
              <input type="number" min={1} max={24} step="0.5" value={form.standard_daily_hours ?? 9} onChange={(e) => setForm({ ...form, standard_daily_hours: Number(e.target.value) })} />
            </Field>
          </div>
        </Card>
        <Card title={t('late_penalty_title')} icon="alert">
          <div className="form-grid">
            <label className="switch-row field-wide">
              <input type="checkbox" checked={form.late_penalty_enabled ?? true}
                onChange={(e) => setForm({ ...form, late_penalty_enabled: e.target.checked })} />
              <span>
                <strong>{t('late_penalty_switch')}</strong>
                <span className="field-hint" style={{ display: 'block' }}>{t('late_penalty_hint')}</span>
              </span>
            </label>
            <fieldset className="field-wide plain-fieldset" disabled={form.late_penalty_enabled === false}>
              <legend className="field-label">{t('late_penalty_tiers')}</legend>
              <div className="tier-list">
                {tiers.map((tier, i) => (
                  <div key={i} className="tier-row">
                    <span>{t('tier_from')}</span>
                    <input type="number" min={1} max={31} step={1} value={tier.count} aria-label={t('tier_count')}
                      onChange={(e) => setTier(i, { ...tier, count: Number(e.target.value) })} />
                    <span>{t('tier_count_suffix')}</span>
                    <input type="number" min={0.25} max={30} step={0.25} value={tier.days} aria-label={t('tier_days')}
                      onChange={(e) => setTier(i, { ...tier, days: Number(e.target.value) })} />
                    <span>{t('tier_days_suffix')}</span>
                    <Button size="sm" variant="ghost" type="button" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>{t('remove')}</Button>
                  </div>
                ))}
                <div>
                  <Button size="sm" variant="secondary" type="button" icon="plus"
                    onClick={() => setTiers([...tiers, { count: (tiers.at(-1)?.count ?? 2) + 1, days: tiers.at(-1)?.days ?? 0.25 }])}>{t('add_tier')}</Button>
                </div>
                <span className="field-hint">{t('late_penalty_tiers_hint')}</span>
              </div>
            </fieldset>
          </div>
        </Card>
        <Card title={t('leave_docs')} icon="file">
          <div className="form-grid">
            <Field label={t('default_annual')} hint={t('applied_new')}><input type="number" min={0} value={form.default_annual_leave} onChange={(e) => setForm({ ...form, default_annual_leave: Number(e.target.value) })} /></Field>
            <Field label={t('default_casual')} hint={t('applied_new')}><input type="number" min={0} value={form.default_casual_leave} onChange={(e) => setForm({ ...form, default_casual_leave: Number(e.target.value) })} /></Field>
            <Field label={t('required_docs')} hint={t('required_docs_hint')} wide>
              <textarea rows={6} value={docs} onChange={(e) => setDocs(e.target.value)} />
            </Field>
          </div>
        </Card>
      </form>
      <Card title={t('holidays')} icon="calendar" actions={<span className="muted small">{t('holidays_hint')}</span>}>
        <form className="toolbar" onSubmit={addHoliday}>
          <Field label={t('date')}><input type="date" required value={holiday.date} onChange={(e) => setHoliday({ ...holiday, date: e.target.value })} /></Field>
          <Field label={t('holiday_name')}><input required value={holiday.name} onChange={(e) => setHoliday({ ...holiday, name: e.target.value })} /></Field>
          <Button type="submit" variant="secondary" icon="plus">{t('add_holiday')}</Button>
        </form>
        <ul className="list">
          {holidays.data?.map((h) => (
            <li key={h.date} className="list-row">
              <span className="person"><span className="team-emblem small"><Icon name="calendar" size={15} /></span><span className="person-text"><strong>{h.name}</strong><span className="muted small">{fmtLongDate(h.date)}</span></span></span>
              <Button size="sm" variant="ghost" onClick={() => api.del(`/holidays/${h.date}`).then(holidays.reload, toast.error)}>{t('remove')}</Button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}
