import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Payslip, SalaryType, Settings, User } from '../api/types'
import { useToast } from '../components/Toast'
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Person, StatusBadge } from '../components/ui'
import { useI18n } from '../i18n/I18nContext'
import { DEDUCTION_KEYS, EARNING_KEYS, deductionLabel, earningLabel, fmtDate, fmtMoney, fmtMonth, thisMonth } from '../lib/format'
import { useApi } from '../lib/useApi'

interface Suggestion {
  basic_salary: number
  salary_type: SalaryType
  hourly_rate: number
  earnings: Record<string, number>
  deductions: Record<string, number>
  basis: { absent_days: number; late_days: number; overtime_hours: number; daily_rate: number; worked_hours: number; hourly_rate: number; late?: LateBasis; pending_penalties?: { count: number; amount: number } }
}

interface LateDay {
  date: string
  scheduled_start_at: string
  actual_check_in_at: string
  actual_late_minutes: number
  grace_period_minutes: number
  deductible_late_minutes: number
  hourly_rate: number
  late_deduction: number
  excused?: boolean
  excuse_reason?: string | null
}

interface LateBasis {
  enabled: boolean
  days: LateDay[]
  late_days: number
  excused_days?: number
  total_actual_late_minutes: number
  total_deductible_late_minutes: number
  total_deduction: number
  applies: boolean
  paid_by_actual_time: boolean
}

export function PayrollPage() {
  const toast = useToast()
  const { t } = useI18n()
  const [month, setMonth] = useState(thisMonth())
  const [editing, setEditing] = useState<{ userId: number | null; payslip: Payslip | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const settings = useApi(() => api.get<Settings>('/settings'))
  const { data, error, loading, reload } = useApi(() => api.get<Payslip[]>('/payslips', { month }), [month])
  const cur = settings.data?.currency

  async function bulk(action: 'generate' | 'publish') {
    if (action === 'publish' && !confirm(t('confirm_publish', { month: fmtMonth(month) }))) return
    setBusy(true)
    try {
      const res = await api.post<{ created?: number; published?: number }>(`/payslips/${action}`, { month })
      toast(action === 'generate' ? t('drafts_created', { n: res.created ?? 0 }) : t('published_n', { n: res.published ?? 0 }))
      reload()
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  const drafts = data?.filter((p) => p.status === 'draft').length ?? 0
  const total = data?.reduce((s, p) => s + p.net_salary, 0) ?? 0

  return (
    <>
      <PageHeader
        title={t('pay_title')}
        subtitle={t('pay_subtitle')}
        actions={
          <>
            <Button variant="secondary" icon="wallet" loading={busy} onClick={() => bulk('generate')}>{t('generate_drafts')}</Button>
            <Button icon="check" loading={busy} disabled={!drafts} onClick={() => bulk('publish')}>{t('publish_n', { n: drafts })}</Button>
          </>
        }
      />
      <Card>
        <div className="toolbar">
          <Field label={t('month')}><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
          <span className="spacer" />
          <div className="total-chip"><span className="muted small">{t('total_net')}</span><strong>{fmtMoney(total, cur)}</strong></div>
          <Button variant="secondary" icon="plus" onClick={() => setEditing({ userId: null, payslip: null })}>{t('single_payslip')}</Button>
        </div>
        {loading && !data ? <Loading /> : error ? <ErrorBox error={error} onRetry={reload} /> : !data?.length ? (
          <Empty icon="wallet">{t('no_payslips')}</Empty>
        ) : (
          <div className="table-wrap">
            <table className="clickable">
              <thead><tr><th>{t('employee')}</th><th className="end">{t('basic')}</th><th className="end">{t('earnings')}</th><th className="end">{t('deductions')}</th><th className="end">{t('net')}</th><th>{t('status')}</th></tr></thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id} onClick={() => setEditing({ userId: p.user_id, payslip: p })}>
                    <td><Person name={p.user_name} sub={p.employee_code} /></td>
                    <td className="end">
                      {fmtMoney(p.basic_salary, cur)}
                      {p.salary_type === 'hourly' && <div><Badge tone="gold">{t('salary_hourly')}</Badge></div>}
                    </td>
                    <td className="right text-green">+{fmtMoney(p.total_earnings, cur)}</td>
                    <td className="right text-red">−{fmtMoney(p.total_deductions, cur)}</td>
                    <td className="end"><strong>{fmtMoney(p.net_salary, cur)}</strong></td>
                    <td><StatusBadge kind="payslip" status={p.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && (
        <PayslipEditor month={month} currency={cur} timeZone={settings.data?.timezone} {...editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />
      )}
    </>
  )
}

function PayslipEditor({ month, currency, timeZone, userId, payslip, onClose, onSaved }: {
  month: string; currency?: string; timeZone?: string; userId: number | null; payslip: Payslip | null; onClose: () => void; onSaved: () => void
}) {
  const toast = useToast()
  const { t } = useI18n()
  const users = useApi(() => api.get<User[]>('/users', { active: 'true' }))
  const [uid, setUid] = useState(userId ? String(userId) : '')
  const [basic, setBasic] = useState(payslip?.basic_salary ?? 0)
  const [earnings, setEarnings] = useState<Record<string, number>>(payslip?.earnings ?? Object.fromEntries(EARNING_KEYS.map((k) => [k, 0])))
  const [deductions, setDeductions] = useState<Record<string, number>>(payslip?.deductions ?? Object.fromEntries(DEDUCTION_KEYS.map((k) => [k, 0])))
  const [basis, setBasis] = useState<Suggestion['basis'] | null>(null)
  const [salaryType, setSalaryType] = useState<SalaryType>(payslip?.salary_type ?? 'monthly')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<unknown>(null)

  // For a saved payslip, load the calculation details (late days etc.) without changing the saved figures.
  useEffect(() => {
    if (!payslip) return
    api.get<Suggestion>('/payslips/suggest', { user_id: payslip.user_id, month }).then((s) => setBasis(s.basis), () => {})
  }, [payslip, month])

  async function suggest(forUser = uid) {
    if (!forUser) return
    setFormError(null)
    try {
      const s = await api.get<Suggestion>('/payslips/suggest', { user_id: forUser, month })
      setBasic(s.basic_salary)
      setSalaryType(s.salary_type)
      // Keep manually entered items (tax, insurance…) and refresh the calculated ones.
      setEarnings((e) => ({ ...e, overtime: s.earnings.overtime, reward: s.earnings.reward, other: s.earnings.other }))
      setDeductions((d) => ({ ...d, late: s.deductions.late ?? 0, absence: s.deductions.absence, penalties: s.deductions.penalties }))
      setBasis(s.basis)
    } catch (e) {
      setFormError(e)
    }
  }

  async function save(status: 'draft' | 'published') {
    setBusy(true)
    setFormError(null)
    try {
      await api.put('/payslips', { user_id: Number(uid), month, basic_salary: basic, earnings, deductions, status })
      toast(status === 'published' ? t('payslip_published') : t('draft_saved'))
      onSaved()
    } catch (e) {
      setFormError(e)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!payslip || !confirm(t('confirm_delete_payslip'))) return
    await api.del(`/payslips/${payslip.id}`).then(onSaved, setFormError)
  }

  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + (Number(b) || 0), 0)
  const net = basic + sum(earnings) - sum(deductions)
  const name = payslip?.user_name ?? users.data?.find((u) => String(u.id) === uid)?.name
  const hourly = salaryType === 'hourly'

  return (
    <Modal wide title={name ? t('payslip_title', { name, month: fmtMonth(month) }) : t('new_payslip', { month: fmtMonth(month) })} onClose={onClose} error={formError} footer={
      <>
        {payslip && <Button variant="danger" onClick={remove}>{t('delete')}</Button>}
        <span className="spacer" />
        <Button variant="secondary" loading={busy} disabled={!uid} onClick={() => save('draft')}>{t('save_draft')}</Button>
        <Button icon="check" loading={busy} disabled={!uid} onClick={() => save('published')}>{payslip?.status === 'published' ? t('save') : t('save_publish')}</Button>
      </>
    }>
      <div onChange={() => setFormError(null)}>
      <div className="form-grid">
        {!payslip && (
          <Field label={t('employee')}>
            <select value={uid} onChange={(e) => { setUid(e.target.value); suggest(e.target.value) }}>
              <option value="">{t('select')}</option>
              {users.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
        )}
        <Field label={hourly ? t('pay_from_hours') : t('basic_salary')}><input type="number" min={0} step="0.01" value={basic} onChange={(e) => setBasic(Number(e.target.value))} /></Field>
        <div className="field">
          <span className="field-label">&nbsp;</span>
          <Button variant="secondary" icon="clock" disabled={!uid} onClick={() => suggest()}>{t('recalc')}</Button>
        </div>
      </div>
      {basis && (
        <p className="muted small">
          {hourly
            ? t('basis_hourly_text', { hours: basis.worked_hours, rate: fmtMoney(basis.hourly_rate, currency) })
            : t('basis_text', { absent: basis.absent_days, late: basis.late_days, ot: basis.overtime_hours, rate: fmtMoney(basis.daily_rate, currency) })}
        </p>
      )}
      {!!basis?.pending_penalties?.count && (
        <p className="notice notice-amber small">{t('payslip_pending_penalties', { n: basis.pending_penalties.count, amount: fmtMoney(basis.pending_penalties.amount, currency) })}</p>
      )}
      {basis?.late && <LateDetails late={basis.late} currency={currency} timeZone={timeZone} hourly={hourly} />}
      <div className="grid-2">
        <LineItems title={t('earnings')} keys={EARNING_KEYS} label={earningLabel} values={earnings} onChange={setEarnings} tone="green" />
        <LineItems title={t('deductions')} keys={DEDUCTION_KEYS} label={deductionLabel} values={deductions} onChange={setDeductions} tone="red" />
      </div>
      </div>
      <div className="net-row">{t('net_salary')} <strong>{fmtMoney(Math.round(net * 100) / 100, currency)}</strong></div>
    </Modal>
  )
}

function LateDetails({ late, currency, timeZone, hourly }: { late: LateBasis; currency?: string; timeZone?: string; hourly: boolean }) {
  const { t } = useI18n()
  if (!late.enabled) return <p className="muted small">{t('late_ded_disabled')}</p>
  if (hourly || late.paid_by_actual_time) return <p className="muted small">{t('late_ded_hourly_note')}</p>
  if (!late.days.length) return <p className="muted small">{t('late_ded_none')}</p>
  const time = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))
  return (
    <div className="line-items">
      <h3 className="text-red">{t('late_ded_details')}</h3>
      <p className="muted small">
        {t('late_ded_summary', { actual: late.total_actual_late_minutes, deductible: late.total_deductible_late_minutes, total: fmtMoney(late.total_deduction, currency) })}
        {late.excused_days ? ` ${t('late_excused_days', { n: late.excused_days })}` : ''}
      </p>
      <div className="table-wrap">
        <table>
          <thead><tr>
            <th>{t('date')}</th><th>{t('late_ded_scheduled')}</th><th>{t('late_ded_check_in')}</th><th className="end">{t('late_ded_actual')}</th>
            <th className="end">{t('late_ded_grace')}</th><th className="end">{t('late_ded_deductible')}</th><th className="end">{t('late_ded_rate')}</th><th className="end">{t('amount')}</th>
          </tr></thead>
          <tbody>
            {late.days.map((d) => (
              <tr key={d.date} className={d.excused ? 'row-muted' : undefined}>
                <td className="nowrap">{fmtDate(d.date)}</td>
                <td dir="ltr">{time(d.scheduled_start_at)}</td>
                <td dir="ltr">{time(d.actual_check_in_at)}</td>
                <td className="end">{d.actual_late_minutes}</td>
                <td className="end">{d.grace_period_minutes}</td>
                <td className="end">{d.deductible_late_minutes}</td>
                <td className="end">{fmtMoney(d.hourly_rate, currency)}</td>
                <td className="end text-red">{d.excused
                  ? <span title={d.excuse_reason ?? undefined}><Badge tone="green">{t('late_excused')}</Badge></span>
                  : d.late_deduction ? `−${fmtMoney(d.late_deduction, currency)}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function LineItems({ title, keys, label, values, onChange, tone }: { title: string; keys: readonly string[]; label: (k: string) => string; values: Record<string, number>; onChange: (v: Record<string, number>) => void; tone: string }) {
  return (
    <div className="line-items">
      <h3 className={`text-${tone}`}>{title}</h3>
      {keys.map((k) => (
        <label key={k} className="line-item">
          <span>{label(k)}</span>
          <input type="number" min={0} step="0.01" value={values[k] ?? 0} onChange={(e) => onChange({ ...values, [k]: Number(e.target.value) })} />
        </label>
      ))}
    </div>
  )
}
