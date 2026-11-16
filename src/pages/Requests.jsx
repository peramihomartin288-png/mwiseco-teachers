import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Requests.css'

export default function Requests() {
  const { data, token, loading, refresh } = useOutletContext()
  const [selected, setSelected] = useState(null)
  const [studentId, setStudentId] = useState('')
  const [marks, setMarks] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const assigned = data?.requests || []
  const students = selected?.students || []

  async function save(e) {
    e.preventDefault()
    setNotice('')
    setError('')
    const score = Number(marks)
    if (!studentId || !Number.isFinite(score) || score < 0 || score > 100) {
      setError('Chagua mwanafunzi kwenye orodha na weka alama kati ya 0–100.')
      return
    }
    setSaving(true)
    try {
      await teacherApi.saveMark(token, {
        requestSubjectId: selected.id,
        studentId,
        marks: score,
      })
      setNotice('Alama zimehifadhiwa kikamilifu kama rasimu.')
      setStudentId('')
      setMarks('')
      const refreshed = await refresh()
      setSelected(refreshed?.requests?.find(item => item.id === selected.id) || null)
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  async function complete(item) {
    setError('')
    setNotice('')
    try {
      await teacherApi.completeSubject(token, item.id)
      setNotice('Somo limekamilishwa. Taarifa imetumwa kwa Mkuu wa Shule.')
      await refresh()
      setSelected(null)
    } catch (e) {
      setError(e.message)
    }
  }

  if (loading) return <p className="muted">Inapakia maombi…</p>

  return (
    <>
      <div className="welcome">
        <h1 className="page-title">Maombi ya Matokeo</h1>
        <p className="muted" style={{textAlign: 'left'}}>Chagua ombi, kisha chagua mwanafunzi kwenye orodha rasmi ili kuingiza alama.</p>
      </div>
      {error && <p className="alert error">{error}</p>}
      {notice && <p className="alert success">{notice}</p>}

      <div className="panel">
        <div className="panel-heading">
          <h2>Orodha ya Kazi</h2>
          <span className="count">{assigned.length}</span>
        </div>
        {assigned.length === 0 ? (
          <div className="empty">Hakuna ombi ulilopewa kwa sasa.</div>
        ) : (
          <div className="request-list">
            {assigned.map(item => (
              <article className="request" key={item.id}>
                <div>
                  <strong>{item.subject_name || 'Somo'}</strong>
                  <p>{item.request?.title || 'Matokeo'} · Kidato cha {item.request?.form || '—'}</p>
                  <small>{item.progress?.students_entered ?? 0} / {item.progress?.students_total ?? '—'} wamejazwa</small>
                </div>
                <div className="request-actions">
                  <button className="secondary small" onClick={() => { setSelected(item); setStudentId(''); setMarks(''); setError(''); setNotice('') }}>Fungua</button>
                  <button className="secondary small" onClick={() => complete(item)}>Maliza</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div className="panel" style={{borderColor: 'var(--primary)'}}>
          <div className="panel-heading">
            <div>
              <h2>Kuingiza Alama: {selected.subject_name}</h2>
              <p className="muted" style={{textAlign: 'left', marginTop: '4px'}}>{selected.request?.title}</p>
            </div>
            <button className="icon-button" onClick={() => setSelected(null)}>✕</button>
          </div>
          <form className="entry-grid" onSubmit={save}>
            <label>Mwanafunzi (kutoka kwenye orodha rasmi)
              <select value={studentId} onChange={e => setStudentId(e.target.value)} required>
                <option value="">Chagua mwanafunzi</option>
                {students.map(student => (
                  <option key={student.student_id} value={student.student_id}>
                    {student.student_number} · {student.student_name}
                  </option>
                ))}
              </select>
            </label>
            <label>Alama (0–100)
              <input type="number" min="0" max="100" step="0.01" value={marks} onChange={e => setMarks(e.target.value)} required placeholder="0-100" />
            </label>
            <button disabled={saving || students.length === 0}>{saving ? 'Inahifadhi…' : 'Hifadhi Alama'}</button>
          </form>
          {students.length === 0 && <p className="hint">Orodha ya wanafunzi haijapatikana kwenye ombi hili. Wasiliana na Katibu ili ahakikishe roster imeunganishwa.</p>}
          <p className="hint">Alama hizi zinaingia kwenye mfumo kama rasimu (staging). Zitathibitishwa na Mkuu wa Shule kabla ya kuchapishwa.</p>
        </div>
      )}
    </>
  )
}
