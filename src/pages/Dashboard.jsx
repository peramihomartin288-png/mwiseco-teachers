import { useMemo } from 'react'
import { useOutletContext, Link } from 'react-router-dom'
import './Dashboard.css'

function firstName(value) {
  return String(value || 'Mwalimu').trim().split(/\s+/)[0]
}

export default function Dashboard() {
  const { teacher, data, loading } = useOutletContext()
  const requests = data?.requests || []
  const activeRequests = useMemo(() => requests.filter(item => item.progress?.status !== 'completed'), [requests])
  const completedRequests = useMemo(() => requests.filter(item => item.progress?.status === 'completed'), [requests])
  const nextAction = activeRequests[0]
  const totalStudents = requests.reduce((sum, item) => sum + Number(item.progress?.students_total || 0), 0)
  const enteredStudents = requests.reduce((sum, item) => sum + Number(item.progress?.students_entered || 0), 0)
  const completion = totalStudents ? Math.min(100, Math.round(enteredStudents / totalStudents * 100)) : 0
  const today = new Intl.DateTimeFormat('sw-TZ', { weekday:'long', day:'numeric', month:'long', year:'numeric' }).format(new Date())

  return (
    <section className="dashboard-workspace">
      <header className="dashboard-heading">
        <div><span className="dashboard-kicker">MWISECO · TEACHER WORKSPACE</span><h1>Dashibodi</h1><p>Muhtasari wa majukumu na mwenendo wa kazi zako.</p></div>
        <div className="dashboard-date"><span>LEO</span><strong>{today}</strong></div>
      </header>

      <section className="dashboard-command">
        <div className="command-copy"><span className="command-overline">PERSONAL WORKSPACE</span><h2>Karibu kazini, {firstName(teacher?.full_name)}</h2><p>Hapa ndipo unapoweza kusimamia kazi, kufuatilia maendeleo na kuendelea na majukumu yako ya kila siku.</p><div className="command-actions"><Link to="/maombi" className="command-primary">Fungua kazi zangu <span>↗</span></Link><Link to="/chat" className="command-secondary">Teachers Chat</Link></div></div>
        <div className="command-orbit" aria-hidden="true"><div className="orbit-ring"><span>MW</span></div><i /><b /></div>
      </section>

      <div className="dashboard-section-title"><div><span>OVERVIEW</span><h2>Muhtasari wa utendaji</h2></div><small>Taarifa za akaunti yako</small></div>
      <div className="dashboard-metrics">
        <article className="metric-card"><div className="metric-top"><span className="metric-icon blue">▤</span><span className="metric-label">MAOMBI YOTE</span></div><strong>{loading ? '—' : requests.length}</strong><small>Jumla ya kazi ulizopangiwa</small></article>
        <article className="metric-card"><div className="metric-top"><span className="metric-icon amber">◷</span><span className="metric-label">YANAYOENDELEA</span></div><strong>{loading ? '—' : activeRequests.length}</strong><small>Kazi zinazohitaji ufuatiliaji</small></article>
        <article className="metric-card"><div className="metric-top"><span className="metric-icon green">✓</span><span className="metric-label">YALIYOKAMILIKA</span></div><strong>{loading ? '—' : completedRequests.length}</strong><small>Kazi zilizokamilishwa</small></article>
        <article className="metric-card"><div className="metric-top"><span className="metric-icon violet">◎</span><span className="metric-label">MAENDELEO YA JUMLA</span></div><strong>{loading ? '—' : `${completion}%`}</strong><small>{enteredStudents} kati ya {totalStudents} wanafunzi</small></article>
      </div>

      <div className="dashboard-lower-grid">
        <section className="dashboard-panel featured-task">
          <div className="dashboard-panel-heading"><div><span className="panel-kicker">NEXT ACTION</span><h2>Kazi inayofuata</h2></div><span className="panel-symbol">↗</span></div>
          {loading ? <p className="dashboard-empty">Inapakia kazi zako…</p> : nextAction ? <><div className="featured-task-subject">{nextAction.subject_name || 'Somo'}</div><h3>{nextAction.request?.title || 'Kuingiza matokeo'}</h3><p className="task-meta">Kidato cha {nextAction.request?.form || '—'} · {nextAction.progress?.students_entered ?? 0}/{nextAction.progress?.students_total ?? '—'} wanafunzi</p><div className="task-progress"><span style={{width:`${nextAction.progress?.students_total ? Math.min(100, Math.round(Number(nextAction.progress.students_entered || 0) / Number(nextAction.progress.students_total) * 100)) : 0}%`}} /></div><div className="task-progress-caption"><span>Maendeleo ya kazi</span><strong>{nextAction.progress?.students_total ? Math.round(Number(nextAction.progress.students_entered || 0) / Number(nextAction.progress.students_total) * 100) : 0}%</strong></div>{nextAction.request?.due_at && <p className="task-deadline">Tarehe ya mwisho: {new Date(nextAction.request.due_at).toLocaleDateString('sw-TZ')}</p>}<Link to="/maombi" className="featured-task-link">Endelea na kazi <span>→</span></Link></> : <p className="dashboard-empty">Kwa sasa hakuna kazi inayokusubiri. Kazi mpya zikikupangiwa zitaonekana hapa.</p>}
        </section>

        <section className="dashboard-panel activity-panel">
          <div className="dashboard-panel-heading"><div><span className="panel-kicker">RECENT ACTIVITY</span><h2>Maombi ya hivi karibuni</h2></div><Link to="/maombi" className="panel-view-all">Ona yote ↗</Link></div>
          {loading ? <p className="dashboard-empty">Inapakia…</p> : requests.length === 0 ? <p className="dashboard-empty">Hakuna maombi kwa sasa.</p> : <div className="dashboard-activity-list">{requests.slice(0,5).map(item => <div className="dashboard-activity-item" key={item.id}><span className={`activity-status ${item.progress?.status === 'completed' ? 'done' : 'pending'}`}>{item.progress?.status === 'completed' ? '✓' : '•'}</span><div><strong>{item.subject_name || 'Somo'}</strong><small>{item.request?.title || 'Matokeo'} · Kidato cha {item.request?.form || '—'}</small></div><span className={`activity-state ${item.progress?.status === 'completed' ? 'done' : ''}`}>{item.progress?.status === 'completed' ? 'Imekamilika' : 'Inaendelea'}</span></div>)}</div>}
        </section>
      </div>
    </section>
  )
}
