import { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { isSupabaseConfigured } from './lib/supabase.js'
import { teacherApi } from './services/teacherApi.js'
import { teacherHasElectiveSubject } from './lib/electiveSubjects.js'
import logoImg from './assets/logo.png'

// Pages & Layout
import Layout from './components/Layout.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Requests from './pages/Requests.jsx'
import Notifications from './pages/Notifications.jsx'
import Profile from './pages/Profile.jsx'
import Settings from './pages/Settings.jsx'
import SubjectApprovals from './pages/SubjectApprovals.jsx'
import TeacherPerformance from './pages/TeacherPerformance.jsx'
import SubjectRoster from './pages/SubjectRoster.jsx'

const SESSION_KEY = 'mwiseco_teacher_session'
const TIMEOUT_MS = 15 * 60 * 1000 // Dakika 15

function Login({ onLogin }) {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true)
    try { await onLogin(pin) }
    catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  
  return (
    <main className="login-shell">
      <section className="login-card">
        <img src={logoImg} alt="MWISECO Logo" className="brand-logo" />
        <h1>MWISECO Teachers</h1>
        <p className="muted">Weka PIN yako ili kuingia kwenye mfumo.</p>
        <form onSubmit={submit} className="stack">
          <label>PIN ya mwalimu
            <input value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,12))} type="password" inputMode="numeric" autoFocus required placeholder="Weka PIN yako"/>
          </label>
          {error && <p className="alert error">{error}</p>}
          <button disabled={busy || !isSupabaseConfigured}>{busy ? 'Inaingia…' : 'Ingia kwenye mfumo'}</button>
          {!isSupabaseConfigured && <p className="alert warning">Weka mipangilio ya Supabase kwenye .env.local</p>}
        </form>
      </section>
    </main>
  )
}

export default function App() {
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(true)

  // Angalia kama kuna session iliyohifadhiwa na ikiwa haijapita muda
  useEffect(() => {
    const saved = localStorage.getItem(SESSION_KEY)
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        const now = Date.now()
        if (parsed.lastActive && (now - parsed.lastActive < TIMEOUT_MS)) {
          setSession(parsed.data)
          localStorage.setItem(SESSION_KEY, JSON.stringify({ ...parsed, lastActive: now }))
        } else {
          localStorage.removeItem(SESSION_KEY)
        }
      } catch (e) {
        localStorage.removeItem(SESSION_KEY)
      }
    }
    setChecking(false)
  }, [])

  // Angalia muda kila sekunde
  useEffect(() => {
    if (!session) return
    const interval = setInterval(() => {
      const saved = localStorage.getItem(SESSION_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Date.now() - parsed.lastActive >= TIMEOUT_MS) {
          logout()
        }
      }
    }, 1000)
    return () => clearInterval(interval)
  }, [session])

  async function login(pin) {
    const result = await teacherApi.login(pin)
    const next = { token: result.token, teacher: result.teacher }
    localStorage.setItem(SESSION_KEY, JSON.stringify({ data: next, lastActive: Date.now() }))
    setSession(next)
  }
  
  async function logout() {
    try { 
      if (session?.token) await teacherApi.logout(session.token) 
    } finally {
      localStorage.removeItem(SESSION_KEY)
      setSession(null)
    }
  }
  
  if (checking) return <div style={{display: 'flex', height: '100vh', justifyContent: 'center', alignItems: 'center', background: '#000', color: '#fff'}}>Inapakia…</div>

  // Kama hana session, mpe Login tu (hakuna routes za ndani)
  if (!session?.token) return <Login onLogin={login} />

  // Kama ana session, mruhusu kuingia kwenye Routes
  return (
    <BrowserRouter>
      <Routes>
        {/* Kila kitu kilicho ndani ya ProtectedRoute kinahitaji token */}
        <Route element={<ProtectedRoute session={session} />}>
          <Route element={<Layout teacher={session.teacher} token={session.token} onLogout={logout} />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/maombi" element={<Requests />} />
            <Route path="/wanafunzi-wa-somo" element={<SubjectRoster />} />
            <Route path="/utendaji" element={<TeacherPerformance />} />
            <Route path="/uhakiki-masomo" element={teacherHasElectiveSubject(session.teacher) ? <SubjectApprovals /> : <Navigate to="/" replace />} />
            <Route path="/taarifa" element={<Notifications />} />
            <Route path="/wasifu" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
