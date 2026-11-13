import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Requests.css'

export default function Requests() {
  const { data, token, loading, refresh } = useOutletContext()
  const [selectedId, setSelectedId] = useState(null)
  const [marks, setMarks] = useState({})
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const assigned = data?.requests || []
  const selected = assigned.find(item => item.id === selectedId) || null
  const students = selected?.students || []
  const savedCount = useMemo(() => students.filter(s => s.mark !== null && s.mark !== undefined).length, [students])

  function selectRequest(item) {
    setSelectedId(item.id)
    setMarks(Object.fromEntries((item.students || []).map(s => [s.student_id, s.mark == null ? '' : String(s.mark)])))
    setError(''); setNotice('')
  }

  async function save(student) {
    setError(''); setNotice('')
    const value = marks[student.student_id]
    const score = Number(value)
    if (value === '' || !Number.isFinite(score) || score < 0 || score > 100) {
      setError('Weka alama kati ya 0–100 kwa ' + student.student_name + '.'); return
    }
    setSavingId(student.student_id)
    try {
      await teacherApi.saveMark(token, {
        requestSubjectId: selected.id,
        studentId: student.student_id,
        marks: score,
      })
      setNotice('Alama ya ' + student.student_name + ' imehifadhiwa.')
      await refresh()
    } catch (e) { setError(e.message || 'Imeshindikana kuhifadhi alama.') }
    finally { setSavingId('') }
  }

  async function complete(item) {
    const missing = (item.students || []).filter(s => s.mark === null || s.mark === undefined)
    if (missing.length) {
      setError('Bado kuna wanafunzi ' + missing.length + ' ambao hawajawekewa alama.')
      return
    }
    if (!window.confirm('Unathibitisha kumaliza somo hili?')) return
    try {
      await teacherApi.completeSubject(token, item.id)
      setNotice('Somo limekamilika na taarifa imetumwa kwa Secretary.')
      await refresh()
    } catch (e) { setError(e.message || 'Imeshindikana kukamilisha.') }
  }

  if (loading) return <p className="muted">Inapakia maombi…</p>

  return <>
    <div className="welcome">
      <h1 className="page-title">Maombi ya Matokeo</h1>
      <p className="muted" style={{textAlign:'left'}}>Chagua ombi kuona wanafunzi walioandikishwa kwenye somo lako.</p>
    </div>
    {error && <p className="alert error" role="alert">{error}</p>}
    {notice && <p className="alert success" role="status">{notice}</p>}
    <div className="panel">
      <div className="panel-heading"><h2>Orodha ya Kazi</h2><span className="count">{assigned.length}</span></div>
      {assigned.length === 0 ? <div className="empty">Hakuna ombi ulilopewa kwa sasa.</div> :
        <div className="request-list">{assigned.map(item => {
          const list = item.students || []
          const completed = list.filter(s => s.mark !== null && s.mark !== undefined).length
          return <article className="request" key={item.id}>
            <div><strong>{item.subject_name || 'Somo'}</strong>
              <p>{item.request?.title || 'Matokeo'} · {item.request?.form || 'Kidato'}</p>
              <small>{completed} / {list.length} alama zimehifadhiwa</small>
            </div>
            <div className="request-actions">
              <button className="secondary small" onClick={()=>selectRequest(item)}>Fungua Orodha</button>
              <button className="secondary small" disabled={!list.length || completed !== list.length} onClick={()=>complete(item)}>Maliza</button>
            </div>
          </article>
        })}</div>}
    </div>
    {selected && <section className="panel">
      <div className="panel-heading">
        <div><h2>{selected.subject_name} — {selected.request?.form || ''}</h2>
          <p className="muted" style={{textAlign:'left'}}>Weka alama kwa kila mwanafunzi na bonyeza Hifadhi.</p>
        </div>
        <button className="icon-button" onClick={()=>setSelectedId(null)} aria-label="Funga">✕</button>
      </div>
      {!students.length ? <div className="empty">Ombi hili halina wanafunzi. Secretary anatakiwa kuingiza wanafunzi na kuunda upya ombi.</div> :
        <div className="overflow-x-auto">
          <table style={{width:'100%',borderCollapse:'collapse',minWidth:480}}>
            <thead><tr style={{textAlign:'left',borderBottom:'1px solid var(--border)'}}>
              <th style={{padding:10}}>Namba</th><th style={{padding:10}}>Jina la Mwanafunzi</th><th style={{padding:10}}>Alama / 100</th><th style={{padding:10}}>Hifadhi</th>
            </tr></thead>
            <tbody>{students.map(student=><tr key={student.student_id} style={{borderBottom:'1px solid var(--border)'}}>
              <td style={{padding:10,fontSize:13}}>{student.student_number}</td>
              <td style={{padding:10,fontSize:13}}>{student.student_name}</td>
              <td style={{padding:10}}><input aria-label={'Alama '+student.student_name} type="number" min="0" max="100" step="0.01"
                value={marks[student.student_id] ?? (student.mark == null ? '' : String(student.mark))}
                onChange={e=>setMarks(current=>({...current,[student.student_id]:e.target.value}))}
                style={{width:100,padding:8,border:'1px solid var(--border)',borderRadius:8}} placeholder="0–100"/></td>
              <td style={{padding:10}}><button className="secondary small" disabled={savingId===student.student_id} onClick={()=>save(student)}>
                {savingId===student.student_id?'Inahifadhi…':'Hifadhi'}
              </button></td>
            </tr>)}</tbody>
          </table>
        </div>}
      <p className="hint">Alama huhifadhiwa kama rasimu ya matokeo na zitapitia uthibitishaji uliopo kabla ya kuchapishwa.</p>
    </section>}
  </>
}
