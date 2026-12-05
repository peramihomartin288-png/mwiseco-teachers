import { useEffect, useState } from 'react'
import { teacherApi } from '../services/teacherApi.js'

function decodeVapidKey(value) {
  const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4)
  const raw = atob(padded)
  return Uint8Array.from(raw, char => char.charCodeAt(0))
}

function encodeKey(value) {
  if (!value) return ''
  const bytes = new Uint8Array(value)
  let binary = ''
  bytes.forEach(byte => { binary += String.fromCharCode(byte) })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export default function PushNotificationSetup({ token, teacherId }) {
  const completionKey = `mwiseco_push_prompt_completed_${teacherId || 'teacher'}`
  const [supported, setSupported] = useState(true)
  const [permission, setPermission] = useState('default')
  const [subscribed, setSubscribed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  // Do not trust the old completion flag by itself: Android may grant permission
  // while the browser/PWA still has no PushSubscription registered on the server.
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    let alive = true
    async function inspect() {
      const available = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window
      if (!alive) return
      setSupported(available)
      if (!available) { setVisible(true); return }
      const currentPermission = Notification.permission
      setPermission(currentPermission)
      try {
        const registration = await navigator.serviceWorker.ready
        const subscription = await registration.pushManager.getSubscription()
        if (subscription && currentPermission === 'granted') {
          await teacherApi.pushSubscribe(token, subscription.toJSON())
          localStorage.setItem(completionKey, 'yes')
          if (alive) {
            setSubscribed(true)
            setVisible(false)
          }
        } else if (alive) {
          setSubscribed(false)
          setVisible(true)
          if (currentPermission === 'granted') {
            setMessage('Ruhusa ya simu tayari imeruhusiwa. Bado tunahitaji kuunganisha kifaa hiki na mfumo wa arifa.')
          }
        }
      } catch (err) {
        if (alive) {
          setSubscribed(false)
          setVisible(true)
          setError(err?.message || 'Imeshindikana kukagua usajili wa arifa. Jaribu kuunganisha tena.')
        }
      }
    }
    inspect()
    return () => { alive = false }
  }, [token, completionKey])

  async function enableNotifications() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (!supported) throw new Error('Kivinjari hiki hakitumii Push Notifications. Fungua mfumo kwa Chrome kwenye Android.')
      let nextPermission = Notification.permission
      if (nextPermission !== 'granted') {
        nextPermission = await Notification.requestPermission()
        setPermission(nextPermission)
      }
      if (nextPermission !== 'granted') {
        if (nextPermission === 'denied') throw new Error('Ruhusa imekataliwa. Badilisha ruhusa ya Notifications kwenye mipangilio ya Chrome au ya app ya simu.')
        throw new Error('Ruhusa ya Notifications haijatolewa.')
      }

      const config = await teacherApi.pushConfig(token)
      if (!config?.configured || !config?.publicKey) {
        throw new Error('VAPID haijasanidiwa vizuri kwenye Supabase. Msimamizi ahakiki VAPID_SUBJECT, VAPID_PUBLIC_KEY na VAPID_PRIVATE_KEY.')
      }

      const registration = await navigator.serviceWorker.ready
      let subscription = await registration.pushManager.getSubscription()
      if (subscription) {
        const existingKey = subscription.options?.applicationServerKey
        if (existingKey && encodeKey(existingKey) !== config.publicKey) {
          await subscription.unsubscribe()
          subscription = null
        }
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(config.publicKey),
        })
      }

      await teacherApi.pushSubscribe(token, subscription.toJSON())
      const test = await teacherApi.pushTest(token)
      if (!(test.sent > 0)) {
        throw new Error('Usajili umehifadhiwa lakini arifa ya majaribio haikufika. Bonyeza Jaribu tena au wasiliana na msimamizi.')
      }
      localStorage.setItem(completionKey, 'yes')
      setVisible(false)
      setSubscribed(true)
      setMessage('Arifa za simu zimewashwa na jaribio limefanikiwa. Ujumbe mpya utaonekana kama notification ya simu.')
    } catch (err) {
      setError(err?.message || 'Imeshindikana kuwasha arifa.')
    } finally {
      setBusy(false)
    }
  }

  async function sendTestAgain() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await teacherApi.pushTest(token)
      setMessage(result.sent > 0 ? 'Arifa ya majaribio imetumwa kwenye kifaa hiki.' : 'Arifa haikutumwa. Hakiki ruhusa za notifications kwenye mipangilio ya simu.')
    } catch (err) {
      setError(err?.message || 'Jaribio la arifa limeshindwa.')
    } finally {
      setBusy(false)
    }
  }

  if (!visible) return null

  return (
    <section className="push-setup-card" aria-live="polite">
      <div className="push-setup-icon" aria-hidden="true">🔔</div>
      <div className="push-setup-copy">
        <strong>Arifa za ujumbe kwenye simu</strong>
        <p>Unganisha kifaa hiki ili upokee arifa za ujumbe mpya kutoka kwa walimu na Secretary hata ukiwa nje ya mfumo.</p>
        {!supported && <small>Kivinjari hiki hakitumii Push Notifications. Tumia Chrome kwenye Android au app iliyosakinishwa.</small>}
        {supported && permission === 'denied' && <small>Ruhusa imezimwa kwenye mipangilio ya kifaa/kivinjari. Iwashe huko kisha bonyeza kitufe hapa chini.</small>}
        {message && <small className="push-setup-success">{message}</small>}
        {error && <small className="push-setup-error">{error}</small>}
        <div className="push-setup-actions">
          {subscribed && permission === 'granted'
            ? <button type="button" onClick={sendTestAgain} disabled={busy}>{busy ? 'Inatuma…' : 'Jaribu notification'}</button>
            : <button type="button" onClick={enableNotifications} disabled={busy || !supported || permission === 'denied'}>{busy ? 'Inaunganisha…' : permission === 'granted' ? 'Unganisha Notifications' : 'Ruhusu Notifications'}</button>}
          {subscribed && permission === 'granted' && <span>Arifa zimewashwa kwenye kifaa hiki</span>}
        </div>
      </div>
    </section>
  )
}
