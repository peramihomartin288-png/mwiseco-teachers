import { useOutletContext, Link } from 'react-router-dom'
import './Dashboard.css'

export default function Dashboard() {
  const { teacher, data, loading } = useOutletContext()
  const requests = data.requests || []

  // Kuchuja maombi ambayo bado hayajakamilika (Yanayoendelea)
  const activeRequests = requests.filter(r => r.progress?.status !== 'completed')
  const completedRequests = requests.filter(r => r.progress?.status === 'completed')

  // Kuchukua ombi la kwanza lenye "active" kuwa Next Action
  const nextAction = activeRequests[0]

  return (
    <>
      <div className="welcome">
        <h1 className="page-title">Karibu, {teacher?.full_name?.split(' ')[0] || 'Mwalimu'}</h1>
        <p className="muted" style={{textAlign: 'left'}}>{teacher?.subject || 'Masomo yako'} · {teacher?.role || 'Mwalimu'}</p>
      </div>
      
      {/* 1. STAT CARDS */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-title">Jumla ya Maombi</div>
          <div className="stat-value">{requests.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-title">Yanayoendelea</div>
          <div className="stat-value" style={{color: 'var(--primary)'}}>{activeRequests.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-title">Yaliyokamilika</div>
          <div className="stat-value">{completedRequests.length}</div>
        </div>
      </div>

      {/* 2. NEXT ACTION */}
      {!loading && nextAction && (
        <div className="action-card">
          <div className="action-info">
            <p style={{textTransform: 'uppercase', letterSpacing: '1px', fontSize: '11px', fontWeight: 'bold', color: 'var(--primary)', marginBottom: '8px'}}>Kazi Inayofuata</p>
            <h3>Ingiza alama za <span className="subject">{nextAction.subject_name}</span></h3>
            <p>{nextAction.request?.title || 'Matokeo'} · Kidato cha {nextAction.request?.form || '—'}</p>
            <p style={{fontSize: '12px', marginTop: '8px'}}>
              Umejazwa {nextAction.progress?.students_entered ?? 0} kati ya {nextAction.progress?.students_total ?? '—'} wanafunzi.
            </p>
          </div>
          <Link to="/maombi" className="action-btn">Anza Kuingiza</Link>
        </div>
      )}

      {/* 3. RECENT REQUESTS */}
      <div className="panel" style={{background: 'var(--surface)', border: '1px solid var(--border)', padding: '24px', borderRadius: '12px'}}>
        <div className="panel-heading" style={{display: 'flex', justifyContent: 'space-between', marginBottom: '20px'}}>
          <h2 style={{fontSize: '18px'}}>Maombi ya Hivi Karibuni</h2>
          <Link to="/maombi" className="view-all">Ona Yote →</Link>
        </div>
        
        {loading ? (
          <p className="muted">Inapakia…</p>
        ) : requests.length === 0 ? (
          <p className="muted">Hakuna maombi kwa sasa.</p>
        ) : (
          <div className="recent-list">
            {requests.slice(0, 3).map(item => (
              <div className="recent-item" key={item.id}>
                <div>
                  <strong>{item.subject_name}</strong>
                  <small>{item.request?.title || 'Matokeo'} · Kidato cha {item.request?.form}</small>
                </div>
                <span style={{fontSize: '12px', color: item.progress?.status === 'completed' ? 'var(--primary)' : 'var(--text-muted)'}}>
                  {item.progress?.status === 'completed' ? 'Imekamilika' : 'Inaendelea'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
