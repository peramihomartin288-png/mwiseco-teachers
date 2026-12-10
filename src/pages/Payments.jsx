import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'

const styles = {
  page: { maxWidth: 960, margin: '0 auto', padding: '24px 16px 48px', color: 'var(--text-primary, #e5e7eb)' },
  muted: { color: 'var(--text-secondary, #94a3b8)' },
  panel: { border: '1px solid var(--border, rgba(148,163,184,.22))', borderRadius: 18, padding: 20, background: 'var(--card, rgba(15,23,42,.45))' },
  button: { border: 0, borderRadius: 12, padding: '12px 16px', fontWeight: 700, cursor: 'pointer', background: '#2563eb', color: '#fff' },
  input: { width: '100%', boxSizing: 'border-box', padding: 12, borderRadius: 10, border: '1px solid var(--border, #475569)', background: 'var(--input, #0f172a)', color: 'inherit' },
}

function formatMoney(value) {
  return ''TSh ' + Number(value || 0).toLocaleString('en-TZ')
}

function formatRemaining(endsAt, now) {
  const total = Math.max(0, new Date(endsAt).getTime() - now)
  const days = Math.floor(total / 86400000)
  const hours = Math.floor((total % 86400000) / 3600000)
  const minutes = Math.floor((total % 3600000) / 60000)
  const seconds = Math.floor((total % 60000) / 1000)
  return `${days} siku · ${hours} saa · ${minutes} dakika · ${seconds} sekunde`
}

export default function Payments() {
  const { token } = useOutletContext()
  const [plans, setPlans] = useState([])
  const [selectedPlan, setSelectedPlan] = useState('')
  const [phone, setPhone] = useState('')
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [clock, setClock] = useState(Date.now())

  const invokePayment = useCallback(async (body) => {
    if (!supabase) throw new Error('Supabase haijaunganishwa.')
    const { data, error: invokeError } = await supabase.functions.invoke('mwiseco-payment', {
      body,
      headers: token ? { 'x-teacher-session': token } : {},
    })
    if (invokeError) {
      const response = invokeError.context
      let detail = ''
      if (response?.clone) {
        try { detail = (await response.clone().json())?.error || '' } catch {}
      }
      throw new Error(detail || invokeError.message || 'Ombi la malipo halikufanikiwa.')
    }
    if (data?.error) throw new Error(data.error)
    return data
  }, [token])

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [planData, statusData] = await Promise.all([
        invokePayment({ action: 'plans', app: 'teacher' }),
        invokePayment({ action: 'status' }),
      ])
      setPlans(planData.plans || [])
      setSelectedPlan(current => current || planData.plans?.[0]?.code || '')
      setStatus(statusData)
    } catch (err) {
      setError(err.message || 'Imeshindikana kupakia taarifa za malipo.')
    } finally {
      setLoading(false)
    }
  }, [invokePayment])

  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000)
    return (
    <section className="payment-page" style={{ color: 'var(--text-primary, #e5e7eb)' }}>
      <header className="payment-hero">
        <div className="eyebrow">MWISECO TEACHER · AKAUNTI</div>
        <h1>Malipo ya Akaunti</h1>
        <p>Chagua kifurushi chako na ulipie huduma ya MWISECO Teacher kwa njia salama.</p>
      </header>

      <section className="payment-status" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div className="status-label">Hali ya subscription</div>
            <div className="status-value">{loading ? 'Inakagua…' : active ? 'Subscription hai' : 'Subscription haijathibitishwa kuwa hai'}</div>
            {active && <div style={{ color: 'var(--text-secondary, #94a3b8)', fontSize: 12, marginTop: 6 }}>Inaisha: {new Date(status.subscription.ends_at).toLocaleDateString('sw-TZ')}</div>}
            {active && <div style={{ marginTop: 11, padding: '11px 13px', borderRadius: 12, background: 'rgba(34,197,94,.10)', color: '#16a34a', fontWeight: 800, fontSize: 13 }}>Muda uliobaki: {formatRemaining(status.subscription.ends_at, clock)}</div>}
            {!active && <div style={{ color: 'var(--text-secondary, #94a3b8)', fontSize: 12, marginTop: 6 }}>Lipa kifurushi ili huduma yako iwe hai.</div>}
          </div>
          <button type="button" className="payment-refresh" style={{ ...styles.button, background: '#334155' }} onClick={refresh} disabled={loading}>Angalia hali</button>
        </div>
      </section>

      <section className="payment-plans">
        <h2 style={{ margin: '0 0 16px', fontWeight: 850 }}>Chagua kifurushi</h2>
        {loading && <p style={styles.muted}>Inapakia vifurushi…</p>}
        {!loading && (
          <form onSubmit={startPayment}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(145px,1fr))', gap: 12 }}>
              {plans.map(plan => (
                <label key={plan.code} className="payment-plan">
                  <input type="radio" name="plan" value={plan.code} checked={selectedPlan === plan.code} onChange={() => setSelectedPlan(plan.code)} />
                  <div className="plan-name">{plan.duration_months === 12 ? 'Mwaka' : 'Muhula'}</div>
                  <div className="plan-price">{formatMoney(plan.amount_tzs)}</div>
                  <div className="plan-duration">{plan.duration_months} miezi</div>
                </label>
              ))}
            </div>

            <div style={{ marginTop: 20 }}>
              <label className="payment-phone-label">
                Namba ya simu ya malipo
                <input style={styles.input} value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="Mfano 07XXXXXXXX" required />
              </label>
            </div>

            <button type="submit" className="payment-submit" style={{ ...styles.button, marginTop: 18 }} disabled={submitting || !selectedPlan || !phone.trim()}>
              {submitting ? 'Inatuma ombi…' : 'LIPA SALAMA'}
            </button>
          </form>
        )}
        {message && <p role="status" style={{ marginTop: 14, color: '#16a34a', fontWeight: 700 }}>{message}</p>}
        {error && <p role="alert" style={{ marginTop: 14, color: '#ef4444', fontWeight: 700 }}>{error}</p>}
        <div className="payment-note" style={{ marginTop: 16 }}>
          <span aria-hidden="true">🔒</span>
          <span>Malipo yanathibitishwa baada ya taarifa salama kutoka kwa mtoa huduma wa malipo. Subscription huongezwa baada ya uthibitisho.</span>
        </div>
      </section>
    </section>
  )

}
