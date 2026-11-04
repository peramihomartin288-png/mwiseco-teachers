import { useCallback, useEffect, useMemo, useState } from 'react'
import { isSupabaseConfigured } from './lib/supabase.js'
import { teacherApi } from './services/teacherApi.js'

const TOKEN_KEY = 'mwiseco_teacher_session'

function Login({ onLogin }) {
  const [fullName, setFullName] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true)
    try { await onLogin(fullName.trim(), pin) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  return <main className="login-shell"><section className="login-card">
    <div className="brand-mark">M</div><p className="eyebrow">MWISHO WA SHAMBA SECONDARY SCHOOL</p>
    <h1>MWISECO Teachers</h1><p className="muted">Ingia ili kuona kazi za kuingiza matokeo.</p>
    <form onSubmit={submit} className="stack">
      <label>Jina kamili la mwalimu<input value={fullName} onChange={e=>setFullName(e.target.value)} autoComplete="name" required placeholder="Mf. Asha Juma"/></label>
      <label>PIN ya mwalimu<input value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,12))} inputMode="numeric" type="password" autoComplete="current-password" required minLength="4" placeholder="Weka PIN"/></label>
      {error && <p className="alert error">{error}</p>}
      <button disabled={busy || !isSupabaseConfigured}>{busy ? 'Inaingia…' : 'Ingia kwenye mfumo'}</button>
      {!isSupabaseConfigured && <p className="alert warning">Weka mipangilio ya Supabase kwenye faili .env.local kwanza.</p>}
    </form>
  </section></main>
}

function Dashboard({ teacher, token, onLogout }) {
  const [data, setData] = useState({ requests: [], notifications: [], progress: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState(null)
  const [studentName, setStudentName] = useState('')
  const [studentNumber, setStudentNumber] = useState('')
  const [marks, setMarks] = useState('')
  const [saving, setSaving] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true); setError('')
    try { setData(await teacherApi.dashboard(token)) }
    catch (e) { setError(e.message) }
    finally { setLoading(false) }
  }, [token])
  useEffect(() => { refresh() }, [refresh])

  const assigned = useMemo(() => data.requests || [], [data.requests])
  async function save(event) {
    event.preventDefault(); setNotice(''); setError('')
    const score = Number(marks)
    if (!studentName.trim() || !studentNumber.trim() || !Number.isFinite(score) || score < 0 || score > 100) {
      setError('Jaza jina, namba ya mwanafunzi na alama kati ya 0–100.'); return
    }
    setSaving(true)
    try {
      await teacherApi.saveMark(token, { requestSubjectId: selected.id, studentName: studentName.trim(), studentNumber: studentNumber.trim(), marks: score })
      setNotice('Alama zimehifadhiwa. Unaweza kuendelea na mwanafunzi mwingine.')
      setStudentName(''); setStudentNumber(''); setMarks(''); await refresh()
    } catch (e) { setError(e.message) }
    finally { setSaving(false) }
  }
  async function complete(item) {
    if (!window.confirm('Unathibitisha kuwa umemaliza kuingiza matokeo ya somo hili?')) return
    try { await teacherApi.completeSubject(token, item.id); setNotice('Ujumbe wa kukamilisha umetumwa kwa Secretary.'); await refresh() }
    catch (e) { setError(e.message) }
  }

  return <div className="app-shell">
    <header className="topbar"><div><span className="brand-small">M</span><strong>MWISECO Teachers</strong></div><button className="secondary small" onClick={onLogout}>Toka</button></header>
    <main className="content">
      <section className="welcome"><div><p className="eyebrow">DASHBOARD YA MWALIMU</p><h1>Karibu, {teacher?.full_name || 'Mwalimu'}</h1><p className="muted">{teacher?.subject || 'Masomo yako'} · {teacher?.role || 'Mwalimu'}</p></div><button className="secondary small" onClick={refresh}>↻ Sasisha</button></section>
      {error && <p className="alert error">{error}</p>}{notice && <p className="alert success">{notice}</p>}
      <section className="panel"><div className="panel-heading"><div><h2>Maombi ya matokeo</h2><p className="muted">Chagua kazi uliyopewa ili kuingiza alama.</p></div><span className="count">{assigned.length}</span></div>
        {loading ? <p className="muted">Inapakia maombi…</p> : assigned.length === 0 ? <div className="empty">Hakuna ombi ulilopewa kwa sasa.</div> :
          <div className="request-list">{assigned.map(item=><article className="request" key={item.id}>
            <div><strong>{item.subject_name || item.subject?.name || 'Somo'}</strong><p>{item.request?.title || item.title || 'Matokeo'} · {item.request?.form || item.form || 'Kidato'} · {item.request?.year || item.year || ''}</p>
              <small>{item.progress?.students_entered ?? 0} / {item.progress?.students_total ?? '—'} wamejazwa</small></div>
            <div className="request-actions"><button className="secondary small" onClick={()=>setSelected(item)}>Ingiza alama</button><button className="outline small" onClick={()=>complete(item)}>Nimemaliza</button></div>
          </article>)}</div>}
      </section>
      {selected && <section className="panel"><div className="panel-heading"><div><p className="eyebrow">KUINGIZA MATOKEO</p><h2>{selected.subject_name || 'Somo'}</h2></div><button className="icon-button" onClick={()=>setSelected(null)} aria-label="Funga">×</button></div>
        <p className="muted">Hifadhi mwanafunzi mmoja mmoja. Unaweza kurudi baadaye kuendelea.</p>
        <form className="entry-grid" onSubmit={save}>
          <label>Namba ya mwanafunzi<input value={studentNumber} onChange={e=>setStudentNumber(e.target.value)} required placeholder="Mf. S.1234/001"/></label>
          <label>Jina la mwanafunzi<input value={studentName} onChange={e=>setStudentName(e.target.value)} required placeholder="Jina kamili"/></label>
          <label>Alama (0–100)<input type="number" min="0" max="100" step="0.01" value={marks} onChange={e=>setMarks(e.target.value)} required placeholder="0–100"/></label>
          <button disabled={saving}>{saving ? 'Inahifadhi…' : 'Hifadhi alama'}</button>
        </form>
        <p className="hint">Orodha ya wanafunzi itaunganishwa baada ya kuthibitisha chanzo chake. Kwa sasa unaweza kuingiza taarifa ya mwanafunzi kwa mkono.</p>
      </section>}
      <section className="panel"><h2>Taarifa</h2>{(data.notifications || []).length ? data.notifications.map(n=><p className="notification" key={n.id}><strong>{n.title}</strong><br/>{n.message}</p>) : <p className="muted">Hakuna taarifa mpya.</p>}</section>
    </main>
  </div>
}

export default function App() {
  const [session, setSession] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null') } catch { return null }
  })
  async function login(fullName, pin) {
    const result = await teacherApi.login(fullName, pin)
    const next = { token: result.token, teacher: result.teacher }
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify(next)); setSession(next)
  }
  async function logout() {
    try { if (session?.token) await teacherApi.logout(session.token) } finally {
      sessionStorage.removeItem(TOKEN_KEY); setSession(null)
    }
  }
  return session?.token
    ? <Dashboard teacher={session.teacher} token={session.token} onLogout={logout}/>
    : <Login onLogin={login}/>
}
