import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'

export default function SubjectRoster() {
  const { token, teacher } = useOutletContext()
  const [data, setData] = useState({ subjects: [], available_students: [], forms: [] })
  const [subjectId, setSubjectId] = useState('')
  const [filter, setFilter] = useState('')
  const [formFilter, setFormFilter] = useState('Zote')
  const [candidateId, setCandidateId] = useState('')
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const result = await teacherApi.subjectRoster(token)
      setData(result)
      setSubjectId(current => result.subjects.some(s => s.id === current) ? current : (result.subjects[0]?.id || ''))
    } catch (e) { setError(e.message || 'Imeshindikana kupakia wanafunzi wa masomo yako.') }
    finally { setLoading(false) }
  }, [token])

  useEffect(() => { void refresh() }, [refresh])

  const subject = data.subjects.find(item => item.id === subjectId) || data.subjects[0]
  const enrolledIds = useMemo(() => new Set((subject?.students || []).map(s => s.id)), [subject])
  const visible = useMemo(() => (subject?.students || []).filter(student => {
    const matchesForm = formFilter === 'Zote' || student.form === formFilter
    const search = [student.student_number, student.full_name, student.form].join(' ').toLowerCase()
    return matchesForm && search.includes(filter.toLowerCase().trim())
  }), [subject, formFilter, filter])
  const candidates = useMemo(() => (data.available_students || []).filter(student =>
    !enrolledIds.has(student.id) &&
    (formFilter === 'Zote' || student.form === formFilter) &&
    [student.student_number, student.full_name, student.form].join(' ').toLowerCase().includes(filter.toLowerCase().trim())
  ), [data.available_students, enrolledIds, formFilter, filter])

  async function addStudent() {
    if (!subject || !candidateId) return
    setAdding(true); setError(''); setNotice('')
    try {
      await teacherApi.addSubjectStudent(token, subject.id, candidateId)
      const added = data.available_students.find(s => s.id === candidateId)
      setNotice((added?.full_name || 'Mwanafunzi') + ' ameongezwa kwenye ' + subject.name + '.')
      setCandidateId('')
      await refresh()
    } catch (e) { setError(e.message || 'Imeshindikana kuongeza mwanafunzi.') }
    finally { setAdding(false) }
  }

  return <div className="space-y-5">
    <div className="welcome">
      <h1 className="page-title">Wanafunzi wa Somo</h1>
      <p className="muted" style={{textAlign:'left'}}>Orodha kamili ya wanafunzi waliochagua masomo unayofundisha katika vidato ulivyopangiwa.</p>
      <p className="muted" style={{textAlign:'left',fontSize:12}}>Mwalimu: {teacher?.full_name || '—'} · Masomo: {teacher?.subject || '—'}</p>
    </div>
    {error && <p className="alert error">{error}</p>}
    {notice && <p className="alert success">{notice}</p>}
    <section className="panel">
      <div className="panel-heading">
        <div><h2>Orodha ya masomo yako</h2><p className="muted" style={{textAlign:'left'}}>Chagua somo kuona wanafunzi wake wote.</p></div>
        <button className="secondary small" onClick={refresh} disabled={loading}>↻ Sasisha</button>
      </div>
      {loading ? <div className="empty">Inapakia wanafunzi…</div> : !data.subjects.length ? <div className="empty">Hakuna somo lililopangwa kwenye akaunti yako.</div> : <>
        <div className="flex flex-wrap gap-2 mb-4">
          {data.subjects.map(item => <button key={item.id} className={item.id === subject?.id ? '' : 'secondary'} onClick={() => {setSubjectId(item.id);setFilter('');setFormFilter('Zote');setCandidateId('')}}>{item.name}</button>)}
        </div>
        {subject && <>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div><strong>{subject.name}</strong><p className="muted text-sm">{subject.students.length} wanafunzi · {subject.required ? 'Somo la lazima' : 'Somo la kuchagua'}</p></div>
            <span className="count">{subject.students.length} jumla</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
            <input className="w-full rounded-lg border p-3" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Tafuta kwa jina au namba ya mwanafunzi…"/>
            <select className="w-full rounded-lg border p-3" value={formFilter} onChange={e=>setFormFilter(e.target.value)}>
              <option value="Zote">Vidato vyote</option>
              {data.forms.map(form=><option key={form} value={form}>{form}</option>)}
            </select>
          </div>
          {!subject.required && <div className="rounded-xl border p-4 mb-4" style={{borderColor:'var(--border)',background:'var(--surface-hover)'}}>
            <h3 className="font-semibold mb-2">Ongeza mwanafunzi kwenye {subject.name}</h3>
            <p className="muted text-sm mb-3">Chagua mwanafunzi aliyepo kwenye kanzidata ya shule. Mfumo hautatengeneza rekodi mpya.</p>
            <div className="flex flex-wrap gap-2">
              <select className="flex-1 min-w-0 rounded-lg border p-3" value={candidateId} onChange={e=>setCandidateId(e.target.value)}>
                <option value="">Chagua mwanafunzi ({candidates.length} waliopo)</option>
                {candidates.map(student=><option key={student.id} value={student.id}>{student.student_number} · {student.full_name} · {student.form}</option>)}
              </select>
              <button onClick={addStudent} disabled={!candidateId || adding}>{adding?'Inaongeza…':'Ongeza mwanafunzi'}</button>
            </div>
            {candidates.length===0 && <p className="muted text-xs mt-2">Hakuna mwanafunzi mwingine wa kuongeza kwa kichujio hiki.</p>}
          </div>}
          {subject.required && <p className="hint mb-3">Hili ni somo la lazima; wanafunzi wake huunganishwa kiotomatiki kulingana na mtaala.</p>}
          {visible.length===0 ? <div className="empty">Hakuna mwanafunzi aliyepatikana kwa utafutaji huu.</div> : <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse',minWidth:560}}>
              <thead><tr><th style={{textAlign:'left',padding:10}}>Na.</th><th style={{textAlign:'left',padding:10}}>Namba</th><th style={{textAlign:'left',padding:10}}>Jina la mwanafunzi</th><th style={{textAlign:'left',padding:10}}>Kidato</th><th style={{textAlign:'left',padding:10}}>Hali</th></tr></thead>
              <tbody>{visible.map((student,index)=><tr key={student.id} style={{borderTop:'1px solid var(--border)'}}>
                <td style={{padding:10}}>{index+1}</td><td style={{padding:10}}>{student.student_number}</td><td style={{padding:10}}>{student.full_name}</td><td style={{padding:10}}>{student.form}</td>
                <td style={{padding:10}}><span className="count">{student.approval_status==='approved'?'Imeidhinishwa':'Inasubiri uhakiki'}</span></td>
              </tr>)}</tbody>
            </table>
          </div>}
        </>}
      </>}
    </section>
  </div>
}
