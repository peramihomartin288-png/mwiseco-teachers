import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Welcome.css'

function initials(name) {
  return String(name || 'Mwalimu').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'M'
}

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Habari za asubuhi'
  if (hour < 17) return 'Habari za mchana'
  return 'Habari za jioni'
}

export default function Welcome() {
  const { teacher, data, loading, token } = useOutletContext()
  const [chatUnread, setChatUnread] = useState(0)
  const [imageFailed, setImageFailed] = useState(false)
  const requests = data?.requests || []
  const notifications = data?.notifications || []
  const unreadNotifications = useMemo(() => notifications.filter(item => !item.read_at), [notifications])
  const activeRequests = useMemo(() => requests.filter(item => item.progress?.status !== 'completed'), [requests])
  const forms = Array.isArray(teacher?.forms) ? teacher.forms : (teacher?.forms ? [teacher.forms] : [])
  const subjects = String(teacher?.subject || '').split(/[,;|]/).map(value => value.trim()).filter(Boolean)

  useEffect(() => {
    let active = true
    teacherApi.chatList(token).then(result => {
      if (active) setChatUnread((result?.conversations || []).reduce((total, item) => total + Number(item.unread_count || 0), 0))
    }).catch(error => console.error('Chat unread count failed', error))
    return () => { active = false }
  }, [token])

  const displayName = teacher?.full_name || 'Mwalimu'
  const imageUrl = teacher?.image_url || ''
  const dateLabel = new Intl.DateTimeFormat('sw-TZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())

  return (
    <section className="teacher-welcome">
      <div className="welcome-topline">
        <div><span className="eyebrow">MWISECO TEACHERS</span><p>{dateLabel}</p></div>
        <Link to="/taarifa" className="welcome-bell" aria-label="Fungua taarifa"><span>♧</span>{unreadNotifications.length > 0 && <b>{unreadNotifications.length}</b>}</Link>
      </div>

      <article className="teacher-hero">
        <div className="teacher-identity">
          <div className="teacher-photo">
            {imageUrl && !imageFailed
              ? <img src={imageUrl} alt={displayName} onError={() => setImageFailed(true)} />
              : <span>{initials(displayName)}</span>}
          </div>
          <div className="teacher-greeting">
            <span>{greeting()},</span>
            <h1>{displayName}</h1>
            <p>Karibu Mwisho wa Shamba Secondary School</p>
          </div>
        </div>
        <div className="teacher-academic">
          <div><span>VIDATO UNAVYOFUNDISHA</span><strong>{forms.length ? forms.join(', ') : 'Bado havijapangwa'}</strong></div>
          <div><span>MASOMO</span><strong>{subjects.length ? subjects.join(', ') : 'Bado hayajapangwa'}</strong></div>
        </div>
      </article>

      <div className="welcome-section-heading"><div><span className="eyebrow">MUHTASARI WAKO</span><h2>Taarifa zako</h2></div></div>
      <div className="welcome-stats">
        <Link to="/taarifa" className="welcome-stat"><span className="stat-icon messages">✉</span><strong>{unreadNotifications.length}</strong><span>Ujumbe / taarifa mpya</span></Link>
        <Link to="/maombi" className="welcome-stat"><span className="stat-icon tasks">✓</span><strong>{activeRequests.length}</strong><span>Kazi zinazosubiri</span></Link>
        <Link to="/chat" className="welcome-stat"><span className="stat-icon chats">💬</span><strong>{chatUnread}</strong><span>Ujumbe wa chat</span></Link>
      </div>

      <div className="welcome-columns">
        <section className="welcome-panel">
          <div className="welcome-panel-heading"><div><h2>Kazi ulizopangiwa</h2><p>Kazi zinazohitaji ufuatiliaji wako.</p></div><Link to="/maombi">Ona zote</Link></div>
          {loading ? <p className="welcome-empty">Inapakia kazi zako…</p> : activeRequests.length === 0 ? <p className="welcome-empty">Hakuna kazi mpya inayokusubiri kwa sasa.</p> : activeRequests.slice(0, 5).map(item => (
            <Link to="/maombi" className="welcome-list-item" key={item.id}>
              <span className="list-icon task">📝</span>
              <span className="list-copy"><strong>{item.request?.title || 'Kazi ya matokeo'}</strong><small>{item.subject_name || 'Somo'} · Kidato cha {item.request?.form || '—'}</small><small>{item.progress?.students_entered ?? 0} / {item.progress?.students_total ?? '—'} wanafunzi wamejazwa</small>
                {item.request?.due_at && <small>Mwisho: {new Date(item.request.due_at).toLocaleDateString('sw-TZ', { day: 'numeric', month: 'long', year: 'numeric' })}</small>}
                {item.request?.instructions && <small>{item.request.instructions}</small>}</span>
              <span className="list-arrow">›</span>
            </Link>
          ))}
        </section>

        <section className="welcome-panel">
          <div className="welcome-panel-heading"><div><h2>Ujumbe na matangazo</h2><p>Taarifa mpya kutoka shuleni.</p></div><Link to="/taarifa">Ona zote</Link></div>
          {loading ? <p className="welcome-empty">Inapakia taarifa…</p> : unreadNotifications.length === 0 ? <p className="welcome-empty">Huna ujumbe mpya kwa sasa.</p> : unreadNotifications.slice(0, 5).map(item => (
            <Link to="/taarifa" className="welcome-list-item" key={item.source + item.id}>
              <span className="list-icon notice">🔔</span>
              <span className="list-copy"><strong>{item.title || 'Taarifa ya shule'}</strong><small>{item.message || 'Una taarifa mpya.'}</small><small>{item.created_at ? new Date(item.created_at).toLocaleString('sw-TZ') : ''}</small></span>
              <span className="new-dot" aria-label="Mpya"></span>
            </Link>
          ))}
        </section>
      </div>
      <div className="welcome-quick-links"><Link to="/dashboard">Fungua dashibodi kamili <span>→</span></Link><Link to="/chat">Fungua Teachers Chat <span>→</span></Link></div>
    </section>
  )
}
