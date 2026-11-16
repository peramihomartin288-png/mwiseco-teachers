import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Requests.css'

export default function Notifications() {
  const { data, token, refresh } = useOutletContext()
  const notifications = data?.notifications || []

  async function markRead(id) {
    await teacherApi.readNotification(token, id)
    await refresh()
  }

  return (
    <div className="panel">
      <div className="panel-heading"><h2>Taarifa</h2><span className="count">{notifications.length}</span></div>
      {notifications.length === 0 ? (
        <div className="empty">Hakuna taarifa mpya kwa sasa.</div>
      ) : (
        <div className="request-list">
          {notifications.map(item => (
            <article className="request" key={item.id}>
              <div>
                <strong>{item.title || 'Taarifa'}</strong>
                <p>{item.message || ''}</p>
                <small>{item.created_at ? new Date(item.created_at).toLocaleString('sw-TZ') : ''}</small>
                {item.read_at && <small> · Imesomwa</small>}
              </div>
              {!item.read_at && item.event_type && (
                <button className="secondary small" onClick={() => markRead(item.id)}>Weka imesomwa</button>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
