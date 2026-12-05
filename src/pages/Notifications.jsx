import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Requests.css'

const filters = [
  { id: 'all', label: 'Zote' },
  { id: 'unread', label: 'Hazijasomwa' },
  { id: 'read', label: 'Zilizosomwa' },
]

function formatDate(value) {
  if (!value) return ''
  return new Intl.DateTimeFormat('sw-TZ', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(value))
}

export default function Notifications() {
  const { data, token, refresh } = useOutletContext()
  const notifications = data?.notifications || []
  const [filter, setFilter] = useState('all')
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const unread = useMemo(() => notifications.filter(item => !item.read_at).length, [notifications])
  const readCount = notifications.length - unread
  const visible = useMemo(() => notifications.filter(item => {
    if (filter === 'unread') return !item.read_at
    if (filter === 'read') return Boolean(item.read_at)
    return true
  }), [notifications, filter])

  async function markRead(item) {
    if (item.read_at || busyId) return
    setBusyId(item.id)
    setError('')
    try {
      await teacherApi.readNotification(token, item.id, item.source)
      await refresh()
    } catch (e) {
      setError(e.message || 'Imeshindikana kusasisha taarifa.')
    } finally {
      setBusyId('')
    }
  }

  async function deleteRead(item) {
    if (!item.read_at || busyId) return
    const confirmed = window.confirm('Una uhakika unataka kufuta taarifa hii uliyokwisha soma? Itafutwa moja kwa moja kwenye Supabase na haitaweza kurejeshwa.')
    if (!confirmed) return
    setBusyId(item.id)
    setError('')
    try {
      await teacherApi.deleteReadNotification(token, item.id, item.source)
      await refresh()
    } catch (e) {
      setError(e.message || 'Imeshindikana kufuta taarifa.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="teacher-notifications-page">
      <header className="notifications-hero">
        <div className="notifications-hero-copy">
          <span className="notifications-eyebrow">MWISECO TEACHERS · MESSAGE CENTRE</span>
          <h1>Taarifa</h1>
          <p>Sehemu moja ya kupokea na kusimamia taarifa muhimu kutoka uongozi wa shule.</p>
        </div>
        <div className="notifications-hero-icon" aria-hidden="true">♢</div>
      </header>

      {error && <div className="notifications-error" role="alert">{error}</div>}

      <section className="notifications-summary">
        <div className="notifications-summary-heading">
          <div><span className="notifications-kicker">MUHTASARI</span><h2>Sanduku la taarifa</h2></div>
          <span className="notifications-total">{notifications.length} jumla</span>
        </div>
        <div className="notifications-stats">
          <div className="notification-stat unread-stat"><span className="notification-stat-icon">●</span><strong>{unread}</strong><small>Hazijasomwa</small></div>
          <div className="notification-stat read-stat"><span className="notification-stat-icon">✓</span><strong>{readCount}</strong><small>Zilizosomwa</small></div>
          <div className="notification-stat total-stat"><span className="notification-stat-icon">▤</span><strong>{notifications.length}</strong><small>Taarifa zote</small></div>
        </div>
      </section>

      <section className="notifications-inbox">
        <div className="notifications-inbox-heading">
          <div><span className="notifications-kicker">INBOX</span><h2>Taarifa zako</h2><p>Unaweza kufuta taarifa baada ya kuisoma.</p></div>
        </div>
        <div className="notifications-filters" role="group" aria-label="Chuja taarifa">
          {filters.map(item => <button key={item.id} type="button" className={filter === item.id ? 'notifications-filter active' : 'notifications-filter'} onClick={() => setFilter(item.id)} aria-pressed={filter === item.id}>{item.label}</button>)}
        </div>

        {!visible.length ? (
          <div className="notifications-empty"><span aria-hidden="true">✉</span><strong>{notifications.length ? 'Hakuna taarifa kwenye kichujio hiki' : 'Bado huna taarifa'}</strong><p>{notifications.length ? 'Jaribu kuchagua kichujio kingine.' : 'Taarifa mpya kutoka uongozi wa shule zitaonekana hapa.'}</p></div>
        ) : (
          <div className="notifications-list">
            {visible.map(item => {
              const isRead = Boolean(item.read_at)
              const busy = busyId === item.id
              return (
                <article key={item.source + ':' + item.id} className={isRead ? 'notification-item is-read' : 'notification-item is-unread'}>
                  <div className={isRead ? 'notification-item-symbol read' : 'notification-item-symbol unread'} aria-hidden="true">{isRead ? '✓' : '●'}</div>
                  <div className="notification-item-content">
                    <div className="notification-item-heading">
                      <h3>{item.title || 'Taarifa ya shule'}</h3>
                      <span className={isRead ? 'notification-state read' : 'notification-state unread'}>{isRead ? 'Imesomwa' : 'Mpya'}</span>
                    </div>
                    <p className="notification-message">{item.message}</p>
                    <div className="notification-item-footer">
                      <time dateTime={item.created_at || undefined}>{formatDate(item.created_at)}</time>
                      <div className="notification-actions">
                        {!isRead && <button type="button" className="notification-read-button" disabled={busy} onClick={() => markRead(item)}>{busy ? 'Inasubiri…' : 'Weka kuwa imesomwa'}</button>}
                        {isRead && <button type="button" className="notification-delete-button" disabled={busy} onClick={() => deleteRead(item)}><span aria-hidden="true">⌫</span>{busy ? 'Inafuta…' : 'Futa taarifa'}</button>}
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
      <p className="notifications-privacy-note"><span aria-hidden="true">ⓘ</span> Kufuta taarifa hapa huifuta rekodi yake kwenye Supabase. Taarifa ambazo bado hazijasomwa haziwezi kufutwa.</p>
    </div>
  )
}
