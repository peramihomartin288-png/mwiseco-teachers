import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Requests.css'

const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY || ''

function decodeKey(value) {
  const padded = value + '='.repeat((4 - value.length % 4) % 4)
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, char => char.charCodeAt(0))
}

export default function Notifications() {
  const { token, data, refresh } = useOutletContext()
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [pushState, setPushState] = useState('checking')
  const [error, setError] = useState('')

  async function loadMessages() {
    try {
      const result = await teacherApi.staffMessages(token)
      const rows = result.messages || []
      const unreadIncoming = rows.filter(item => item.sender_type === 'secretary' && !item.read_at)
      await Promise.all(unreadIncoming.map(item => teacherApi.readStaffMessage(token, item.id)))
      setMessages(rows.map(item => unreadIncoming.some(unread => unread.id === item.id) ? { ...item, read_at: new Date().toISOString() } : item))
    } catch (e) { setError(e.message) }
  }

  useEffect(() => {
    loadMessages()
    const timer = window.setInterval(loadMessages, 12000)
    return () => window.clearInterval(timer)
  }, [token])

  useEffect(() => {
    let active = true
    async function checkPush() {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !vapidKey) {
        if (active) setPushState('unsupported')
        return
      }
      try {
        const registration = await navigator.serviceWorker.ready
        const subscription = await registration.pushManager.getSubscription()
        if (active) setPushState(subscription ? 'enabled' : 'disabled')
      } catch { if (active) setPushState('disabled') }
    }
    checkPush()
    return () => { active = false }
  }, [])

  async function enablePush() {
    setBusy(true); setError('')
    try {
      if (!vapidKey) throw new Error('VITE_VAPID_PUBLIC_KEY haijawekwa kwenye Cloudflare Pages environment variables.')
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') throw new Error('Ruhusa ya notifications haijatolewa.')
      const registration = await navigator.serviceWorker.ready
      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeKey(vapidKey),
      })
      await teacherApi.pushSubscribe(token, subscription.toJSON())
      setPushState('enabled')
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  async function disablePush() {
    setBusy(true); setError('')
    try {
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        await teacherApi.pushUnsubscribe(token, subscription.endpoint)
        await subscription.unsubscribe()
      }
      setPushState('disabled')
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  async function sendMessage(e) {
    e.preventDefault()
    if (!draft.trim()) return
    setBusy(true); setError('')
    try {
      await teacherApi.sendStaffMessage(token, draft.trim())
      setDraft('')
      await loadMessages()
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  async function markNotificationRead(item) {
    try {
      if (item.event_type) await teacherApi.readStaffNotification(token, item.id)
      await refresh()
    } catch (e) { setError(e.message) }
  }

  const notifications = data?.notifications || []

  return (
    <div className="stack">
      {error && <p className="alert error">{error}</p>}
      <div className="panel">
        <div className="panel-heading"><h2>Taarifa za Mfumo</h2><span className="count">{notifications.filter(n => !n.read_at).length}</span></div>
        {!notifications.length ? <div className="empty">Hakuna taarifa mpya kwa sasa.</div> : (
          <div className="recent-list">
            {notifications.map(item => (
              <article className="recent-item" key={item.id}>
                <div><strong>{item.title}</strong><small>{item.message}</small><small>{new Date(item.created_at).toLocaleString('sw-TZ')}</small></div>
                {!item.read_at && <button className="secondary small" onClick={() => markNotificationRead(item)}>Soma</button>}
              </article>
            ))}
          </div>
        )}
      </div>
      <div className="panel">
        <div className="panel-heading"><h2>Mawasiliano na Secretary</h2><span className="count">{messages.length}</span></div>
        <p className="muted">Tuma ujumbe kwa Secretary. Mazungumzo husasishwa kiotomatiki.</p>
        <div className="recent-list" aria-live="polite">
          {messages.map(item => (
            <article className="recent-item" key={item.id}>
              <div><strong>{item.sender_type === 'teacher' ? 'Wewe' : 'Secretary'}</strong><small>{item.body}</small><small>{new Date(item.created_at).toLocaleString('sw-TZ')}</small></div>
            </article>
          ))}
          {!messages.length && <div className="empty">Bado hamjaanza mazungumzo.</div>}
        </div>
        <form className="entry-grid" onSubmit={sendMessage}>
          <label>Ujumbe<textarea value={draft} onChange={e => setDraft(e.target.value)} maxLength={4000} rows={3} required placeholder="Andika ujumbe kwa Secretary..." /></label>
          <button disabled={busy || !draft.trim()}>{busy ? 'Inatuma…' : 'Tuma ujumbe'}</button>
        </form>
      </div>
      <div className="panel">
        <div className="panel-heading"><h2>Push Notifications</h2></div>
        <p className="muted">Pokea taarifa za ujumbe hata ukiwa nje ya mfumo.</p>
        {pushState === 'enabled'
          ? <button className="secondary" disabled={busy} onClick={disablePush}>Zima notifications</button>
          : <button disabled={busy || pushState === 'unsupported'} onClick={enablePush}>{busy ? 'Inaandaa…' : 'Washa notifications'}</button>}
        {pushState === 'unsupported' && <p className="hint">Kivinjari hiki hakijaunga mkono Push au VAPID public key haijawekwa.</p>}
      </div>
    </div>
  )
}
