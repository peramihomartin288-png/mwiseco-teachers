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
import Welcome from './pages/Welcome.jsx'
import Requests from './pages/Requests.jsx'
import Notifications from './pages/Notifications.jsx'
import Profile from './pages/Profile.jsx'
import Settings from './pages/Settings.jsx'
import SubjectApprovals from './pages/SubjectApprovals.jsx'
import TeacherPerformance from './pages/TeacherPerformance.jsx'
import SubjectRoster from './pages/SubjectRoster.jsx'
import Chat from './pages/Chat.jsx'
import AcademicHub from './pages/AcademicHub.jsx'

const SESSION_KEY = 'mwiseco_teacher_session'
const TEACHER_IDENTITY_KEY = 'mwiseco_teacher_notification_identity'
const TIMEOUT_MS = 30 * 60 * 1000
const PWA_INSTALLED_KEY = 'mwiseco_teachers_pwa_installed'

function isStandalonePwa() {
  return window.matchMedia?.('(display-mode: standalone)').matches
    || window.matchMedia?.('(display-mode: fullscreen)').matches
    || window.navigator.standalone === true
}

function InstalledAppRequired({ onUseBrowser }) {
  return (
    <main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24,background:'#071426',color:'#f8fafc',textAlign:'center'}}>
      <section style={{width:'min(100%,440px)',padding:30,border:'1px solid rgba(148,163,184,.25)',borderRadius:22,background:'#10243a'}}>
        <div style={{fontSize:48,marginBottom:16}}>📲</div>
        <h1 style={{fontSize:24,marginBottom:12}}>MWISECO Teachers App</h1>
        <p style={{color:'#c2d0df',lineHeight:1.7}}>App ya MWISECO Teachers inaonekana kuwa imesakinishwa kwenye simu hii. Kama bado unaitumia, fungua kupitia icon ya <strong>MWISECO Teachers</strong> kwenye Home Screen au App Drawer.</p>
        <p style={{color:'#86efac',fontSize:13,marginTop:18}}>Ufunguzi kupitia browser umezuiwa kwa sababu app iliwahi kusakinishwa kwenye kifaa hiki.</p>
        <button type="button" onClick={onUseBrowser} style={{width:'100%',marginTop:22,padding:'13px 16px',border:0,borderRadius:12,background:'#38bdf8',color:'#082f49',fontWeight:700,fontSize:15,cursor:'pointer'}}>Nimefuta app — Tumia Browser</button>
        <p style={{color:'#94a3b8',fontSize:12,lineHeight:1.6,marginTop:12}}>Bonyeza hapa tu ikiwa umeiondoa app kwenye simu. Mfumo utaondoa kizuizi hiki na kukuruhusu kuingia kupitia browser.</p>
      </section>
    </main>
  )
}

function rememberTeacherIdentity(teacher) {
  if (!teacher?.id) return
  // Store only non-secret identity metadata; never persist the PIN or session token here.
  localStorage.setItem(TEACHER_IDENTITY_KEY, JSON.stringify({
    profileId: String(teacher.id),
    fullName: String(teacher.full_name || 'Mwalimu'),
    savedAt: Date.now(),
  }))
}

function Login({ onLogin }) {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pinStatus, setPinStatus] = useState('idle')

  async function submitPin(value) {
    if (busy || value.length !== 4 || !isSupabaseConfigured) return
    setBusy(true)
    setError('')
    setPinStatus('checking')
    try {
      await onLogin(value)
      setPinStatus('success')
    } catch (err) {
      setError(err.message || 'PIN si sahihi. Jaribu tena.')
      setPinStatus('error')
    } finally {
      setBusy(false)
    }
  }

  function handlePinChange(event) {
    const value = event.target.value.replace(/\D/g, '').slice(0, 4)
    setPin(value)
    if (pinStatus === 'error') {
      setPinStatus('idle')
      setError('')
    }
    if (value.length === 4) submitPin(value)
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <img src={logoImg} alt="MWISECO Logo" className="brand-logo" />
        <h1>MWISECO Teachers</h1>
        <p className="muted">Karibu tena, mwalimu. Ingiza PIN yako kuendelea.</p>
        <form onSubmit={event => event.preventDefault()} className="stack login-pin-form">
          <label htmlFor="teacher-pin">PIN ya mwalimu</label>
          <div className={`pin-entry ${pinStatus === 'error' ? 'has-error' : ''} ${pinStatus === 'success' ? 'has-success' : ''}`}>
            <div className="pin-boxes" aria-hidden="true">
              {[0, 1, 2, 3].map(index => (
                <span className={`pin-box ${pinStatus === 'error' ? 'invalid' : ''} ${pinStatus === 'success' ? 'valid' : ''} ${pin.length > index && pinStatus !== 'error' ? 'filled' : ''}`} key={index}>
                  {pin.length > index ? '•' : ''}
                </span>
              ))}
            </div>
            <input id="teacher-pin" className="pin-real-input" value={pin} onChange={handlePinChange} type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} pattern="[0-9]{4}" autoFocus required aria-label="Ingiza PIN ya tarakimu nne" disabled={busy} />
          </div>
          <p className="pin-hint">{busy ? 'Inathibitisha PIN…' : 'Ingiza tarakimu nne. Mfumo utaingia moja kwa moja.'}</p>
          {error && <p className="alert error" role="alert">{error}</p>}
          {!isSupabaseConfigured && <p className="alert warning">Weka mipangilio ya Supabase kwenye .env.local</p>}
        </form>
        <p className="login-footer">MWISHO WA SHAMBA SECONDARY SCHOOL</p>
      </section>
    </main>
  )
}

export default function App() {
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    const saved = localStorage.getItem(SESSION_KEY)
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        const lastActive = Number(parsed?.lastActive)
        const age = Date.now() - lastActive
        const validSession = typeof parsed?.data?.token === 'string'
          && parsed.data.token.length > 0
          && parsed.data.teacher
          && Number.isFinite(lastActive)
          && age >= 0
          && age < TIMEOUT_MS
        if (validSession) {
          setSession(parsed.data)
          rememberTeacherIdentity(parsed.data.teacher)
        }
        else localStorage.removeItem(SESSION_KEY)
      } catch {
        localStorage.removeItem(SESSION_KEY)
      }
    }
    setChecking(false)
  }, [])

  useEffect(() => {
    if (!session) return
    const interval = setInterval(() => {
      try {
        const saved = localStorage.getItem(SESSION_KEY)
        if (!saved) { expireSession(); return }
        const parsed = JSON.parse(saved)
        const lastActive = Number(parsed?.lastActive)
        const age = Date.now() - lastActive
        if (!Number.isFinite(lastActive) || age < 0 || age >= TIMEOUT_MS) expireSession()
      } catch { expireSession() }
    }, 1000)
    return () => clearInterval(interval)
  }, [session])

  function expireSession() {
    // Expiry ends access but deliberately preserves the remembered teacher identity
    // so the device remains associated with that teacher's push subscription.
    localStorage.removeItem(SESSION_KEY)
    setSession(null)
  }

  async function login(pin) {
    const result = await teacherApi.login(pin)
    const next = { token: result.token, teacher: result.teacher }
    localStorage.setItem(SESSION_KEY, JSON.stringify({ data: next, lastActive: Date.now() }))
    rememberTeacherIdentity(result.teacher)
    await new Promise(resolve => window.setTimeout(resolve, 450))
    setSession(next)
  }

  async function logout() {
    try {
      if (session?.token) await teacherApi.logout(session.token)
    } finally {
      localStorage.removeItem(SESSION_KEY)
      localStorage.removeItem(TEACHER_IDENTITY_KEY)
      setSession(null)
    }
  }

  const installedPwaInBrowser = (() => {
    try { return localStorage.getItem(PWA_INSTALLED_KEY) === 'yes' && !isStandalonePwa() }
    catch { return false }
  })()

  if (installedPwaInBrowser) {
    return <InstalledAppRequired onUseBrowser={() => {
      try { localStorage.removeItem(PWA_INSTALLED_KEY) } catch { /* storage may be unavailable */ }
      window.location.reload()
    }} />
  }
  if (checking) return <div style={{display:'flex',height:'100vh',justifyContent:'center',alignItems:'center',background:'#000',color:'#fff'}}>Inapakia…</div>
  if (!session?.token) return <Login onLogin={login} />

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<ProtectedRoute session={session} />}>
          <Route path="/" element={<Welcome teacher={session.teacher} token={session.token} />} />
          <Route element={<Layout teacher={session.teacher} token={session.token} onLogout={logout} />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/maombi" element={<Requests />} />
            <Route path="/wanafunzi-wa-somo" element={<SubjectRoster />} />
            <Route path="/utendaji" element={<TeacherPerformance />} />
            <Route path="/uhakiki-masomo" element={teacherHasElectiveSubject(session.teacher) ? <SubjectApprovals /> : <Navigate to="/dashboard" replace />} />
            <Route path="/taarifa" element={<Notifications />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/academic-hub" element={<AcademicHub />} />
            <Route path="/wasifu" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
