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

  async function save(e) {
    e.preventDefault(); setNotice(''); setError('')
    const score = Number(marks)
    
    if (!studentId || !Number.isFinite(score) || score < 0 || score > 100) {
      setError('Chagua mwanafunzi kwenye orodha na weka alama kati ya 0–100.'); return
    }
    
    setSaving(true)
    try {
      await teacherApi.saveMark(token, { 
        requestSubjectId: selected.id, 
        studentId, 
        marks: score 
      })
      setNotice('Alama zimehifadhiwa kikamilifu.')
      setStudentId(''); setMarks('')
      await refresh() // Inasasisha data ya dashboard na progress
    } catch (e) { 
      setError(e.message) 
    } finally { 
      setSaving(false) 
    }
  }

  async function complete(item) {
    if (!window.confirm('Unathibitisha kumaliza somo hili?')) return
    try { 
      await teacherApi.completeSubject(token, item.id)
      setNotice('Ujumbe wa kukamilisha umetumwa kwa Mkuu wa Shule.')
      await refresh() 
    } catch (e) { 
      setError(e.message) 
    }
  }

  if (loading) return <p className="muted">Inapakia maombi…</p>

  return (
    <>
      <div className="welcome">
        <h1 className="page-title">Maombi ya Matokeo</h1>
        <p className="muted" style={{textAlign: 'left'}}>Chagua ombi ili kuingiza alama za wanafunzi.</p>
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
                  <button className="secondary small" onClick={()=>setSelected(item)}>Ingiza Alama</button>
                  <button className="secondary small" onClick={()=>complete(item)}>Maliza</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Fomu Inayojitokeza pale Ombi Linapochaguliwa */}
      {selected && (
        <div className="panel" style={{borderColor: 'var(--primary)'}}>
          <div className="panel-heading">
            <div>
              <h2>Kuingiza Alama: {selected.subject_name}</h2>
              <p className="muted" style={{textAlign: 'left', marginTop: '4px'}}>
                {selected.request?.title}
              </p>
            </div>
            <button className="icon-button" onClick={()=>setSelected(null)}>✕</button>
          </div>
          
          <div className="mb-3 rounded-xl border p-3">
            <label className="block text-sm font-semibold">Mwanafunzi
              <select className="mt-2 w-full rounded-lg border p-3" value={studentId} onChange={e=>setStudentId(e.target.value)} required>
                <option value="">Chagua mwanafunzi</option>
                {(selected.students || []).map(student=><option key={student.student_id} value={student.student_id}>{student.student_number} — {student.student_name}{student.mark !== null ? ` (Alama: ${student.mark})` : ''}</option>)}
              </select>
            </label>
            <p className="hint">Orodha hii imetolewa na Secretary kwa ombi hili. Huwezi kuingiza alama kwa mwanafunzi asiye kwenye orodha.</p>
          </div>
          <form className="entry-grid" onSubmit={save}>
            <label>Alama (0–100)
              <input type="number" min="0" max="100" step="0.01" value={marks} onChange={e=>setMarks(e.target.value)} required placeholder="0-100"/>
            </label>
            <button disabled={saving}>{saving ? 'Inahifadhi…' : 'Hifadhi Alama'}</button>
          </form>
          <p className="hint">Alama hizi zinaingia kwenye mfumo kama rasimu (staging). Zitathibitishwa na Mkuu wa Shule kabla ya kuchapishwa.</p>
        </div>
      )}
    </>
  )
}
