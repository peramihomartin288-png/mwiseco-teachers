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
  return 'TSh ' + Number(value || 0).toLocaleString('en-TZ')
}

export default function Payments() {
  const { teacher, token } = useOutletContext()
  const [plans, setPlans] = useState([])
  const [recipient, setRecipient] = useState('Martin Isaya Peramiho')
  const [selectedPlan, setSelectedPlan] = useState('')
  const [phone, setPhone] = useState('')
  const [provider, setProvider] = useState('Airtel')
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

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
      setRecipient(planData.recipient || 'Martin Isaya Peramiho')
      setSelectedPlan(current => current || planData.plans?.[0]?.code || '')
      setStatus(statusData)
    } catch (err) {
      setError(err.message || 'Imeshindikana kupakia taarifa za malipo.')
    } finally {
      setLoading(false)
    }
  }, [invokePayment])

  useEffect(() => { refresh() }, [refresh])

  async function startPayment(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setMessage('')
    try {
      const result = await invokePayment({
        action: 'create_order',
        plan_code: selectedPlan,
        payer_phone: phone,
        provider,
      })
      setMessage(result.message || 'Ombi limetumwa. Fuata maelekezo kwenye simu yako.')
      await refresh()
    } catch (err) {
      setError(err.message || 'Imeshindikana kuanzisha malipo.')
    } finally {
      setSubmitting(false)
    }
  }

  const active = status?.active && status?.subscription

  return (
    <section style={styles.page}>
      <div style={{ marginBottom: 22 }}>
        <p style={{ ...styles.muted, fontSize: 12, fontWeight: 800, letterSpacing: 1.4, textTransform: 'uppercase' }}>Akaunti na usajili</p>
        <h1 style={{ margin: '6px 0', fontSize: 28, fontWeight: 850 }}>Malipo na Subscription</h1>
        <p style={styles.muted}>Simamia kifurushi chako cha Mwiseco Teacher.</p>
      </div>

      <div style={{ ...styles.panel, marginBottom: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ ...styles.muted, fontSize: 12 }}>Hali ya subscription</div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{loading ? 'Inakagua…' : active ? 'Subscription hai' : 'Subscription haijathibitishwa kuwa hai'}</div>
          {active && <div style={{ ...styles.muted, fontSize: 13, marginTop: 5 }}>Inaisha: {new Date(status.subscription.ends_at).toLocaleDateString('sw-TZ')}</div>}
          {!active && <div style={{ ...styles.muted, fontSize: 13, marginTop: 5 }}>Lipa kifurushi ili huduma yako iwe hai.</div>}
        </div>
        <button type="button" style={{ ...styles.button, background: '#334155' }} onClick={refresh} disabled={loading}>Angalia hali</button>
      </div>

      <div style={{ ...styles.panel, marginBottom: 18 }}>
        <div style={{ ...styles.muted, fontSize: 12, marginBottom: 5 }}>LIPA KWA JINA</div>
        <div style={{ fontSize: 22, fontWeight: 850 }}>{recipient}</div>
        <p style={{ ...styles.muted, fontSize: 12, margin: '6px 0 0' }}>Namba ya mpokeaji haionyeshwi kwenye ukurasa huu.</p>
      </div>

      <div style={{ ...styles.panel }}>
        <h2 style={{ margin: '0 0 14px', fontSize: 19, fontWeight: 800 }}>Chagua kifurushi</h2>
        {loading && <p style={styles.muted}>Inapakia vifurushi…</p>}
        {!loading && (
          <form onSubmit={startPayment}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
              {plans.map(plan => (
                <label key={plan.code} style={{ display: 'block', cursor: 'pointer', border: selectedPlan === plan.code ? '2px solid #3b82f6' : '1px solid var(--border, #475569)', borderRadius: 14, padding: 15 }}>
                  <input type="radio" name="plan" value={plan.code} checked={selectedPlan === plan.code} onChange={() => setSelectedPlan(plan.code)} />
                  <div style={{ marginTop: 9, fontWeight: 750 }}>{plan.duration_months === 12 ? 'Annual' : 'Terminal'}</div>
                  <div style={{ fontSize: 25, fontWeight: 900, marginTop: 4 }}>{formatMoney(plan.amount_tzs)}</div>
                  <div style={{ ...styles.muted, fontSize: 12 }}>{plan.duration_months} months</div>
                </label>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 12, marginTop: 20 }}>
              <label style={{ display: 'grid', gap: 7, fontSize: 13, fontWeight: 700 }}>
                Namba yako ya simu ya kulipia
                <input style={styles.input} value={phone} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="Mfano 07XXXXXXXX" required />
              </label>
              <label style={{ display: 'grid', gap: 7, fontSize: 13, fontWeight: 700 }}>
                Mtandao wa malipo
                <select style={styles.input} value={provider} onChange={e => setProvider(e.target.value)}>
                  <option value="Airtel">Airtel Money</option>
                  <option value="Tigo">Tigo Pesa</option>
                  <option value="Halopesa">HaloPesa</option>
                  <option value="Azampesa">AzamPesa</option>
                  <option value="Mpesa">M-Pesa</option>
                </select>
              </label>
            </div>

            <button type="submit" style={{ ...styles.button, marginTop: 18, width: '100%' }} disabled={submitting || !selectedPlan || !phone.trim()}>
              {submitting ? 'Inatuma ombi…' : 'Lipa sasa kupitia AzamPay'}
            </button>
          </form>
        )}
        {message && <p role="status" style={{ marginTop: 14, color: '#16a34a', fontWeight: 700 }}>{message}</p>}
        {error && <p role="alert" style={{ marginTop: 14, color: '#ef4444', fontWeight: 700 }}>{error}</p>}
        <p style={{ ...styles.muted, fontSize: 11, marginTop: 16 }}>Malipo yataanzishwa kwa simu uliyoingiza. Subscription huongezwa baada ya uthibitisho kutoka AzamPay.</p>
      </div>
    </section>
  )
}
