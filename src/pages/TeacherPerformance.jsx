import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'

const filters = [
  { id: 'all', label: 'Yote' },
  { id: 'completed', label: 'Imekamilika' },
  { id: 'progress', label: 'Inaendelea' },
  { id: 'late', label: 'Imechelewa' },
]

function MetricCard({ icon, label, value, note, tone = 'green' }) {
  return (
    <article className={`performance-metric performance-tone-${tone}`}>
      <div className="performance-metric-top">
        <span className="performance-metric-icon" aria-hidden="true">{icon}</span>
        <span className="performance-metric-label">{label}</span>
      </div>
      <strong className="performance-metric-value">{value}</strong>
      <span className="performance-metric-note">{note}</span>
    </article>
  )
}

function ProgressRing({ value = 0 }) {
  const safeValue = Math.max(0, Math.min(100, Number(value) || 0))
  const radius = 43
  const circumference = 2 * Math.PI * radius
  return (
    <div className="performance-ring" role="img" aria-label={`Ukamilishaji wa kazi ${safeValue} asilimia`}>
      <svg viewBox="0 0 108 108" aria-hidden="true">
        <circle className="performance-ring-track" cx="54" cy="54" r={radius} />
        <circle className="performance-ring-value" cx="54" cy="54" r={radius}
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - safeValue / 100)} />
      </svg>
      <div className="performance-ring-center"><strong>{safeValue}%</strong><span>Ukamilishaji</span></div>
    </div>
  )
}

export default function TeacherPerformance() {
  const { token } = useOutletContext()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const result = await teacherApi.performance(token)
        if (live) setData(result)
      } catch (e) {
        if (live) setError(e.message || 'Imeshindikana kupakia tathmini')
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => { live = false }
  }, [token])

  const metrics = data?.metrics || {}
  const tasks = Array.isArray(data?.tasks) ? data.tasks : []
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    if (filter === 'completed') return task.status === 'completed'
    if (filter === 'late') return Boolean(task.late) && task.status !== 'completed'
    if (filter === 'progress') return task.status !== 'completed' && !task.late
    return true
  }), [tasks, filter])

  const completion = Number(metrics.completionRate) || 0
  const marksCompletion = Number(metrics.marksCompletionRate) || 0

  return (
    <div className="teacher-performance-page">
      <header className="performance-hero">
        <div className="performance-hero-copy">
          <span className="performance-eyebrow">MWISECO TEACHERS · UCHAMBUZI</span>
          <h1 className="page-title">Teacher Performance</h1>
          <p>Fuatilia maendeleo ya majukumu yako na uwasilishaji wa matokeo kwa muhtasari mmoja.</p>
        </div>
        <div className="performance-hero-mark" aria-hidden="true"><span>↗</span></div>
      </header>

      {error && <div className="alert error" role="alert">{error}</div>}

      {loading ? (
        <div className="performance-loading"><span className="performance-loading-dot" /> Inapakia takwimu zako…</div>
      ) : (
        <>
          <section className="performance-overview" aria-label="Muhtasari wa utendaji">
            <div className="performance-overview-main">
              <div>
                <span className="performance-section-kicker">MUHTASARI WAKO</span>
                <h2>Maendeleo ya kazi</h2>
                <p>Hali ya jumla ya majukumu uliyopewa.</p>
              </div>
              <ProgressRing value={completion} />
            </div>
            <div className="performance-overview-divider" />
            <div className="performance-overview-stats">
              <div><strong>{metrics.tasks || 0}</strong><span>Majukumu yote</span></div>
              <div><strong>{metrics.completed || 0}</strong><span>Yaliyokamilika</span></div>
              <div><strong>{metrics.pending || 0}</strong><span>Yanayosubiri</span></div>
            </div>
          </section>

          <section className="performance-metrics-grid" aria-label="Vipimo vya utendaji">
            <MetricCard icon="✓" label="Yaliyokamilika" value={metrics.completed || 0} note="Majukumu yaliyofungwa" tone="green" />
            <MetricCard icon="◷" label="Yanayosubiri" value={metrics.pending || 0} note="Yanahitaji kuendelea" tone="blue" />
            <MetricCard icon="!" label="Yaliyochelewa" value={metrics.late || 0} note="Yaliyopita muda uliopangwa" tone="amber" />
            <MetricCard icon="▤" label="Alama zilizoingizwa" value={`${marksCompletion}%`} note="Ukamilishaji wa uingizaji alama" tone="violet" />
          </section>

          <section className="performance-history">
            <div className="performance-history-heading">
              <div>
                <span className="performance-section-kicker">REKODI ZA KAZI</span>
                <h2>Historia ya Majukumu</h2>
                <p>Angalia maendeleo ya kila somo na mtihani.</p>
              </div>
              <span className="performance-task-count">{tasks.length} jumla</span>
            </div>

            <div className="performance-filters" role="group" aria-label="Chuja historia ya majukumu">
              {filters.map((item) => (
                <button key={item.id} type="button" className={filter === item.id ? 'performance-filter active' : 'performance-filter'}
                  onClick={() => setFilter(item.id)} aria-pressed={filter === item.id}>{item.label}</button>
              ))}
            </div>

            {!visibleTasks.length ? (
              <div className="performance-empty">
                <span aria-hidden="true">▤</span>
                <strong>{tasks.length ? 'Hakuna majukumu kwenye kichujio hiki' : 'Bado hakuna historia ya majukumu'}</strong>
                <p>{tasks.length ? 'Chagua kichujio kingine kuona rekodi zako.' : 'Takwimu zitaonekana hapa kadiri majukumu yanavyotolewa na kukamilishwa.'}</p>
              </div>
            ) : (
              <div className="performance-task-list">
                {visibleTasks.map((task) => {
                  const percent = Math.max(0, Math.min(100, Number(task.percent) || 0))
                  const completed = task.status === 'completed'
                  const late = Boolean(task.late) && !completed
                  return (
                    <article className="performance-task" key={task.requestSubjectId}>
                      <div className="performance-task-icon" aria-hidden="true">▤</div>
                      <div className="performance-task-body">
                        <div className="performance-task-title-row">
                          <h3>{task.subject} <span>·</span> {task.title}</h3>
                          <span className={`performance-status ${completed ? 'is-completed' : late ? 'is-late' : 'is-progress'}`}>
                            {completed ? 'Imekamilika' : late ? 'Imechelewa' : 'Inaendelea'}
                          </span>
                        </div>
                        <p>{task.examType} <span>·</span> {task.form} <span>·</span> {task.year}</p>
                        <div className="performance-task-progress-meta">
                          <span>{task.entered || 0} / {task.total || 0} wanafunzi</span>
                          <strong>{percent}%</strong>
                        </div>
                        <div className="performance-task-track"><span style={{ width: `${percent}%` }} /></div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <aside className="performance-note">
            <span aria-hidden="true">ⓘ</span>
            <p>Takwimu hizi zinaonyesha ukamilishaji wa majukumu na uwasilishaji wa alama. Hazitumii ufaulu wa wanafunzi pekee kuhukumu ubora wa mwalimu.</p>
          </aside>
        </>
      )}
    </div>
  )
}
