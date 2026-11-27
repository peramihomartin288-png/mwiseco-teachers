import { useMemo } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Requests.css'

export default function Notifications() {
  const { data, token, refresh } = useOutletContext()
  const notifications = data?.notifications || []
  const unread = useMemo(() => notifications.filter(item => !item.read_at).length, [notifications])
  async function markRead(item) {
    if (item.read_at) return
    try { await teacherApi.readNotification(token, item.id, item.source); await refresh() }
    catch (error) { console.error('Notification update failed', error); window.alert(error.message || 'Imeshindikana kusasisha taarifa.') }
  }
  return <div className="space-y-4">
    <div className="panel">
      <div className="panel-heading"><div><h2>Taarifa zako</h2><p className="muted">Ujumbe na maombi kutoka uongozi wa shule.</p></div><span className="count">{unread} mpya</span></div>
      {!notifications.length ? <div className="empty">Hakuna taarifa mpya kwa sasa.</div> : <div className="space-y-3">{notifications.map(item=><article key={item.id} className="rounded-xl border p-4" style={{borderColor:item.read_at?'var(--border)':'var(--primary)',background:item.read_at?'var(--surface)':'var(--bg)'}}><div className="flex items-start justify-between gap-3"><div><strong>{item.title || 'Taarifa ya shule'}</strong><p className="mt-1 text-sm">{item.message}</p><small className="muted">{item.created_at ? new Date(item.created_at).toLocaleString('sw-TZ') : ''}</small></div>{!item.read_at && <button className="secondary small" onClick={()=>markRead(item)}>Nimesoma</button>}</div></article>)}</div>}
    </div>
  </div>
}
