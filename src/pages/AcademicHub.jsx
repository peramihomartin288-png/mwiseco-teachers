import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './AcademicHub.css'

const tabs = [
  ['groups', 'Makundi ya Masomo'],
  ['resources', 'Nyenzo'],
  ['lessons', 'Maandalio'],
  ['assessments', 'Mitihani'],
  ['notices', 'Matangazo'],
]

function dateLabel(value) {
  if (!value) return 'Haijawekwa'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Haijawekwa' : date.toLocaleString('sw-TZ', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function AcademicHub() {
  const { teacher, token } = useOutletContext()
  const [tab, setTab] = useState('groups')
  const [data, setData] = useState({ subjects: [], groups: [], resources: [], lessonPlans: [], assessments: [], notices: [] })
  const [people, setPeople] = useState([])
  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [groupForm, setGroupForm] = useState({ subjectId: '', title: '', description: '' })
  const [memberId, setMemberId] = useState('')
  const [resourceForm, setResourceForm] = useState({ title: '', url: '', resourceType: 'link', description: '' })
  const [lessonForm, setLessonForm] = useState({ title: '', topic: '', objectives: '', content: '', lessonDate: '', durationMinutes: 40 })
  const [assessmentForm, setAssessmentForm] = useState({ title: '', assessmentType: 'exam', instructions: '', dueAt: '' })
  const [assessmentQuestions, setAssessmentQuestions] = useState([
    { questionText: '', questionType: 'multiple_choice', options: ['', '', '', ''], answerKey: '', marks: 1 },
  ])
  const [noticeForm, setNoticeForm] = useState({ title: '', body: '', expiresAt: '' })

  const isAcademicLead = ['head academic teacher', 'mkuu wa shule'].includes(String(teacher?.role || '').trim().toLowerCase())
  const selectedGroup = useMemo(() => data.groups.find(group => group.id === selectedGroupId) || data.groups[0] || null, [data.groups, selectedGroupId])

  const refresh = useCallback(async () => {
    const [hub, directory] = await Promise.all([teacherApi.academicHub(token), teacherApi.chatPeople(token)])
    setData({
      subjects: hub.subjects || [],
      groups: hub.groups || [],
      resources: hub.resources || [],
      lessonPlans: hub.lessonPlans || [],
      assessments: hub.assessments || [],
      notices: (hub.notices || []).filter(item => !item.expires_at || new Date(item.expires_at).getTime() > Date.now()),
    })
    setPeople(directory.people || [])
    setSelectedGroupId(current => current || hub.groups?.[0]?.id || '')
    setGroupForm(current => ({ ...current, subjectId: current.subjectId || hub.subjects?.[0]?.id || '' }))
  }, [token])

  useEffect(() => {
    let alive = true
    refresh().catch(err => { if (alive) setError(err.message || 'Imeshindikana kupakia Academic Hub.') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [refresh])

  async function runAction(action, message) {
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await action()
      await refresh()
      setSuccess(message)
    } catch (err) {
      setError(err.message || 'Ombi halikufanikiwa.')
    } finally {
      setBusy(false)
    }
  }

  function createGroup(event) {
    event.preventDefault()
    runAction(async () => {
      const result = await teacherApi.createAcademicGroup(token, groupForm.subjectId, groupForm.title, groupForm.description)
      if (result.group?.id) setSelectedGroupId(result.group.id)
      setGroupForm(current => ({ ...current, title: '', description: '' }))
    }, 'Kundi la somo limeundwa.')
  }

  function addMember(event) {
    event.preventDefault()
    if (!selectedGroup || !memberId) return
    runAction(async () => {
      await teacherApi.addAcademicGroupMember(token, selectedGroup.id, memberId)
      setMemberId('')
    }, 'Mwalimu ameongezwa kwenye kundi.')
  }

  function createResource(event) {
    event.preventDefault()
    if (!selectedGroup) return
    runAction(async () => {
      await teacherApi.createAcademicResource(token, selectedGroup.id, resourceForm.title, resourceForm.url, resourceForm.resourceType, resourceForm.description)
      setResourceForm({ title: '', url: '', resourceType: 'link', description: '' })
    }, 'Nyenzo imehifadhiwa.')
  }

  function createLesson(event) {
    event.preventDefault()
    if (!selectedGroup) return
    runAction(async () => {
      await teacherApi.createLessonPlan(token, {
        groupId: selectedGroup.id, title: lessonForm.title, topic: lessonForm.topic,
        objectives: lessonForm.objectives.split('\n').map(item => item.trim()).filter(Boolean),
        content: lessonForm.content, lessonDate: lessonForm.lessonDate,
        durationMinutes: Number(lessonForm.durationMinutes),
      })
      setLessonForm({ title: '', topic: '', objectives: '', content: '', lessonDate: '', durationMinutes: 40 })
    }, 'Andalio la somo limehifadhiwa.')
  }

  function updateAssessmentQuestion(index, changes) {
    setAssessmentQuestions(current => current.map((question, i) => i === index ? { ...question, ...changes } : question))
  }

  function addAssessmentQuestion() {
    setAssessmentQuestions(current => current.length >= 200 ? current : [
      ...current,
      { questionText: '', questionType: 'multiple_choice', options: ['', '', '', ''], answerKey: '', marks: 1 },
    ])
  }

  function removeAssessmentQuestion(index) {
    setAssessmentQuestions(current => current.length <= 1 ? current : current.filter((_, i) => i !== index))
  }

  function addAssessmentOption(questionIndex) {
    setAssessmentQuestions(current => current.map((question, i) =>
      i === questionIndex && question.options.length < 6
        ? { ...question, options: [...question.options, ''] }
        : question
    ))
  }

  function removeAssessmentOption(questionIndex, optionIndex) {
    setAssessmentQuestions(current => current.map((question, i) => {
      if (i !== questionIndex || question.options.length <= 2) return question
      const removed = question.options[optionIndex]
      return {
        ...question,
        options: question.options.filter((_, option) => option !== optionIndex),
        answerKey: question.answerKey === removed ? '' : question.answerKey,
      }
    }))
  }

  const assessmentTotalMarks = assessmentQuestions.reduce((sum, question) => sum + (Number(question.marks) || 0), 0)

  function createAssessment(event) {
    event.preventDefault()
    if (!selectedGroup) return
    const invalidIndex = assessmentQuestions.findIndex(question => {
      const options = question.options.map(option => option.trim()).filter(Boolean)
      if (!question.questionText.trim() || Number(question.marks) <= 0) return true
      if (question.questionType === 'multiple_choice') return options.length < 2 || !options.includes(question.answerKey)
      if (question.questionType === 'true_false') return !['Kweli', 'Si kweli'].includes(question.answerKey)
      return false
    })
    if (invalidIndex >= 0) {
      setError('Kagua swali ' + (invalidIndex + 1) + ': jaza swali, alama na jibu sahihi/chaguo zinazohitajika.')
      return
    }
    runAction(async () => {
      await teacherApi.createAcademicAssessment(token, {
        groupId: selectedGroup.id, title: assessmentForm.title, assessmentType: assessmentForm.assessmentType,
        instructions: assessmentForm.instructions,
        dueAt: assessmentForm.dueAt ? new Date(assessmentForm.dueAt).toISOString() : '',
        questions: assessmentQuestions.map(question => ({
          questionText: question.questionText,
          questionType: question.questionType,
          options: question.questionType === 'true_false' ? ['Kweli', 'Si kweli'] : question.options.map(option => option.trim()).filter(Boolean),
          answerKey: question.answerKey,
          marks: Number(question.marks),
        })),
      })
      setAssessmentForm({ title: '', assessmentType: 'exam', instructions: '', dueAt: '' })
      setAssessmentQuestions([{ questionText: '', questionType: 'multiple_choice', options: ['', '', '', ''], answerKey: '', marks: 1 }])
    }, 'Tathmini pamoja na maswali yake imehifadhiwa.')
  }

  function createNotice(event) {
    event.preventDefault()
    runAction(async () => {
      await teacherApi.createAcademicNotice(token, {
        title: noticeForm.title, body: noticeForm.body,
        expiresAt: noticeForm.expiresAt ? new Date(noticeForm.expiresAt).toISOString() : '',
      })
      setNoticeForm({ title: '', body: '', expiresAt: '' })
    }, 'Tangazo limechapishwa.')
  }

  const groupResources = data.resources.filter(item => item.group_id === selectedGroup?.id)
  const groupLessons = data.lessonPlans.filter(item => item.group_id === selectedGroup?.id)
  const groupAssessments = data.assessments.filter(item => item.group_id === selectedGroup?.id)

  return (
    <section className="academic-page">
      <header className="academic-heading">
        <div><p className="academic-eyebrow">MWISECO TEACHERS</p><h1>Academic Hub</h1><p className="muted">Sehemu ya walimu kushirikiana katika ufundishaji na maandalizi ya kitaaluma.</p></div>
        <span className="academic-cap">🎓</span>
      </header>

      <nav className="academic-tabs" aria-label="Academic Hub sections">
        {tabs.map(([id, label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
      </nav>

      {error && <p className="alert error" role="alert">{error}</p>}
      {success && <p className="academic-success" role="status">{success}</p>}
      {loading ? <div className="panel"><p className="muted">Inapakia Academic Hub…</p></div> : (
        <>
          <div className="academic-group-bar">
            <label>Kundi la somo
              <select value={selectedGroup?.id || ''} onChange={event => setSelectedGroupId(event.target.value)}>
                {data.groups.length === 0 && <option value="">Bado huna kundi</option>}
                {data.groups.map(group => <option key={group.id} value={group.id}>{group.subject_name} · {group.title}</option>)}
              </select>
            </label>
            {selectedGroup && <span>{selectedGroup.members?.length || 0} walimu</span>}
          </div>

          {tab === 'groups' && <div className="academic-grid">
            <article className="panel academic-panel">
              <h2>Unda kundi la somo</h2>
              <p className="muted">Unda sehemu ya walimu wa somo moja kushirikiana na kuhifadhi kazi za kitaaluma.</p>
              <form className="academic-form" onSubmit={createGroup}>
                <label>Somo<select required value={groupForm.subjectId} onChange={event => setGroupForm({ ...groupForm, subjectId: event.target.value })}>
                  {data.subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                </select></label>
                <label>Jina la kundi<input required minLength={2} maxLength={100} value={groupForm.title} onChange={event => setGroupForm({ ...groupForm, title: event.target.value })} placeholder="Mfano: Biology — Walimu" /></label>
                <label>Maelezo<textarea maxLength={1000} rows={3} value={groupForm.description} onChange={event => setGroupForm({ ...groupForm, description: event.target.value })} /></label>
                <button disabled={busy || !data.subjects.length}>Unda kundi</button>
              </form>
            </article>
            <article className="panel academic-panel">
              <h2>Wanachama wa kundi</h2>
              {!selectedGroup ? <p className="muted">Unda kundi au subiri mwalimu akuongeze.</p> : <>
                <ul className="academic-member-list">{selectedGroup.members?.map(member => <li key={member.profile_id}><span>{member.full_name}</span><small>{member.member_role === 'admin' ? 'Msimamizi' : 'Mwanachama'}</small></li>)}</ul>
                {selectedGroup.created_by === teacher?.id || selectedGroup.members?.some(member => member.profile_id === teacher?.id && member.member_role === 'admin') ? (
                  <form className="academic-form academic-inline-form" onSubmit={addMember}>
                    <label>Ongeza mwalimu<select value={memberId} onChange={event => setMemberId(event.target.value)} required>
                      <option value="">Chagua mwalimu</option>
                      {people.map(person => <option key={person.id} value={person.id}>{person.full_name} · {person.subject || person.role}</option>)}
                    </select></label>
                    <button disabled={busy || !memberId}>Ongeza</button>
                  </form>
                ) : null}
              </>}
            </article>
          </div>}

          {tab === 'resources' && <div className="academic-grid">
            <article className="panel academic-panel"><h2>Ongeza nyenzo ya kufundishia</h2>
              {selectedGroup ? <form className="academic-form" onSubmit={createResource}>
                <label>Jina la nyenzo<input required value={resourceForm.title} onChange={event => setResourceForm({ ...resourceForm, title: event.target.value })} /></label>
                <label>Aina<select value={resourceForm.resourceType} onChange={event => setResourceForm({ ...resourceForm, resourceType: event.target.value })}><option value="link">Kiungo</option><option value="document">Hati</option><option value="video">Video</option></select></label>
                <label>Kiungo cha HTTPS<input type="url" required placeholder="https://" value={resourceForm.url} onChange={event => setResourceForm({ ...resourceForm, url: event.target.value })} /></label>
                <label>Maelezo<textarea rows={3} value={resourceForm.description} onChange={event => setResourceForm({ ...resourceForm, description: event.target.value })} /></label>
                <button disabled={busy}>Hifadhi nyenzo</button>
              </form> : <p className="muted">Chagua au unda kundi kwanza.</p>}
            </article>
            <article className="panel academic-panel"><h2>Nyenzo zilizohifadhiwa</h2>
              {groupResources.length ? groupResources.map(item => <div className="academic-item" key={item.id}><div><strong>{item.title}</strong><p>{item.description}</p><small>{item.resource_type} · {dateLabel(item.created_at)}</small></div><a href={item.resource_url} target="_blank" rel="noopener noreferrer">Fungua ↗</a></div>) : <p className="muted">Hakuna nyenzo kwenye kundi hili.</p>}
            </article>
          </div>}

          {tab === 'lessons' && <div className="academic-grid">
            <article className="panel academic-panel"><h2>Andaa somo</h2>
              {selectedGroup ? <form className="academic-form" onSubmit={createLesson}>
                <label>Kichwa cha andalio<input required value={lessonForm.title} onChange={event => setLessonForm({ ...lessonForm, title: event.target.value })} /></label>
                <label>Mada<input value={lessonForm.topic} onChange={event => setLessonForm({ ...lessonForm, topic: event.target.value })} /></label>
                <label>Malengo (kila lengo mstari mpya)<textarea rows={3} value={lessonForm.objectives} onChange={event => setLessonForm({ ...lessonForm, objectives: event.target.value })} /></label>
                <label>Maelezo ya somo<textarea required rows={6} value={lessonForm.content} onChange={event => setLessonForm({ ...lessonForm, content: event.target.value })} /></label>
                <div className="academic-two-fields"><label>Tarehe<input type="date" value={lessonForm.lessonDate} onChange={event => setLessonForm({ ...lessonForm, lessonDate: event.target.value })} /></label><label>Muda (dakika)<input type="number" min="10" max="240" value={lessonForm.durationMinutes} onChange={event => setLessonForm({ ...lessonForm, durationMinutes: event.target.value })} /></label></div>
                <button disabled={busy}>Hifadhi andalio</button>
              </form> : <p className="muted">Chagua kundi kwanza.</p>}
            </article>
            <article className="panel academic-panel"><h2>Maandalio ya kundi</h2>
              {groupLessons.length ? groupLessons.map(item => <div className="academic-item academic-stacked" key={item.id}><strong>{item.title}</strong><small>{item.topic || 'Mada haijawekwa'} · {dateLabel(item.lesson_date)} · Dakika {item.duration_minutes}</small><p>{item.content}</p>{item.objectives?.length > 0 && <ul>{item.objectives.map((objective,index)=><li key={index}>{objective}</li>)}</ul>}</div>) : <p className="muted">Hakuna andalio lililohifadhiwa.</p>}
            </article>
          </div>}

          {tab === 'assessments' && <div className="academic-grid">
            <article className="panel academic-panel"><h2>Unda mtihani wenye maswali</h2>
              {selectedGroup ? <form className="academic-form" onSubmit={createAssessment}>
                <label>Jina la mtihani/kazi<input required minLength={2} maxLength={160} value={assessmentForm.title} onChange={event => setAssessmentForm({ ...assessmentForm, title: event.target.value })} /></label>
                <label>Aina<select value={assessmentForm.assessmentType} onChange={event => setAssessmentForm({ ...assessmentForm, assessmentType: event.target.value })}><option value="exam">Mtihani</option><option value="test">Jaribio</option><option value="quiz">Quiz</option><option value="assignment">Kazi ya nyumbani</option></select></label>
                <label>Maelekezo<textarea rows={3} maxLength={6000} value={assessmentForm.instructions} onChange={event => setAssessmentForm({ ...assessmentForm, instructions: event.target.value })} /></label>
                <label>Tarehe ya mwisho<input type="datetime-local" value={assessmentForm.dueAt} onChange={event => setAssessmentForm({ ...assessmentForm, dueAt: event.target.value })} /></label>
                <div className="academic-question-heading"><h3>Maswali ({assessmentQuestions.length})</h3><strong>Jumla: {assessmentTotalMarks.toFixed(2)} alama</strong></div>
                {assessmentQuestions.map((question, index) => <section className="academic-question-card" key={index}>
                  <div className="academic-question-top"><strong>Swali {index + 1}</strong><button type="button" className="academic-remove-question" disabled={busy || assessmentQuestions.length <= 1} onClick={() => removeAssessmentQuestion(index)}>Ondoa</button></div>
                  <label>Maandishi ya swali<textarea required minLength={2} maxLength={3000} rows={3} value={question.questionText} onChange={event => updateAssessmentQuestion(index, { questionText: event.target.value })} /></label>
                  <div className="academic-two-fields">
                    <label>Aina ya swali<select value={question.questionType} onChange={event => updateAssessmentQuestion(index, { questionType: event.target.value, options: ['', '', '', ''], answerKey: '' })}><option value="multiple_choice">Chagua jibu (MCQ)</option><option value="true_false">Kweli / Si kweli</option><option value="short_answer">Jibu fupi</option></select></label>
                    <label>Alama<input type="number" min="0.5" max="1000" step="0.5" required value={question.marks} onChange={event => updateAssessmentQuestion(index, { marks: event.target.value })} /></label>
                  </div>
                  {question.questionType === 'multiple_choice' && <div className="academic-options"><strong>Chaguo za majibu ({question.options.length}/6)</strong>
                    {question.options.map((option, optionIndex) => <div className="academic-option-row" key={optionIndex}>
                      <label>Chaguo {optionIndex + 1}<input value={option} maxLength={500} onChange={event => updateAssessmentQuestion(index, { options: question.options.map((value, i) => i === optionIndex ? event.target.value : value), ...(question.answerKey === option ? { answerKey: '' } : {}) })} /></label>
                      <button type="button" className="academic-remove-option" disabled={busy || question.options.length <= 2} aria-label={`Ondoa chaguo ${optionIndex + 1}`} onClick={() => removeAssessmentOption(index, optionIndex)}>Ondoa</button>
                    </div>)}
                    <button type="button" className="academic-add-option" disabled={busy || question.options.length >= 6} onClick={() => addAssessmentOption(index)}>+ Ongeza chaguo</button>
                    <label>Jibu sahihi<select required value={question.answerKey} onChange={event => updateAssessmentQuestion(index, { answerKey: event.target.value })}><option value="">Chagua jibu sahihi</option>{question.options.filter(option => option.trim()).map((option, i) => <option key={i} value={option}>{option}</option>)}</select></label>
                  </div>}
                  {question.questionType === 'true_false' && <label>Jibu sahihi<select required value={question.answerKey} onChange={event => updateAssessmentQuestion(index, { answerKey: event.target.value })}><option value="">Chagua jibu</option><option value="Kweli">Kweli</option><option value="Si kweli">Si kweli</option></select></label>}
                  {question.questionType === 'short_answer' && <label>Jibu elekezi (hiari)<input maxLength={3000} value={question.answerKey} onChange={event => updateAssessmentQuestion(index, { answerKey: event.target.value })} /></label>}
                </section>)}
                <button type="button" className="academic-add-question" disabled={busy || assessmentQuestions.length >= 200} onClick={addAssessmentQuestion}>+ Ongeza swali</button>
                <button disabled={busy || assessmentTotalMarks <= 0}>Hifadhi mtihani ({assessmentTotalMarks.toFixed(2)} alama)</button>
              </form> : <p className="muted">Chagua kundi kwanza.</p>}
            </article>
            <article className="panel academic-panel"><h2>Mitihani na kazi zilizohifadhiwa</h2>
              {groupAssessments.length ? groupAssessments.map(item => <div className="academic-item academic-stacked" key={item.id}><strong>{item.title}</strong><small>{item.assessment_type} · Mwisho: {dateLabel(item.due_at)} · Alama: {item.max_score} · Maswali: {item.questions?.length || 0}</small><p>{item.instructions || 'Hakuna maelekezo yaliyoongezwa.'}</p>
                {item.questions?.map(question => <div className="academic-saved-question" key={question.id}><strong>{question.question_number}. {question.question_text}</strong><small>{question.marks} alama · {question.question_type === 'multiple_choice' ? 'Chagua jibu' : question.question_type === 'true_false' ? 'Kweli/Si kweli' : 'Jibu fupi'}</small>
                  {question.options?.length > 0 && <ul>{question.options.map((option, i) => <li key={i}>{option}{option === question.answer_key ? ' ✓' : ''}</li>)}</ul>}
                  {question.question_type === 'short_answer' && question.answer_key && <p>Jibu elekezi: {question.answer_key}</p>}
                </div>)}
              </div>) : <p className="muted">Hakuna tathmini zilizohifadhiwa.</p>}
            </article>
          </div>}

          {tab === 'notices' && <div className="academic-grid">
            {isAcademicLead && <article className="panel academic-panel"><h2>Chapisha tangazo la shule</h2><form className="academic-form" onSubmit={createNotice}>
              <label>Kichwa<input required value={noticeForm.title} onChange={event => setNoticeForm({ ...noticeForm, title: event.target.value })} /></label>
              <label>Ujumbe<textarea required rows={6} value={noticeForm.body} onChange={event => setNoticeForm({ ...noticeForm, body: event.target.value })} /></label>
              <label>Tarehe ya mwisho (hiari)<input type="datetime-local" value={noticeForm.expiresAt} onChange={event => setNoticeForm({ ...noticeForm, expiresAt: event.target.value })} /></label>
              <button disabled={busy}>Chapisha tangazo</button>
            </form></article>}
            <article className="panel academic-panel"><h2>Matangazo ya shule</h2>
              {data.notices.length ? data.notices.map(item => <div className="academic-item academic-stacked" key={item.id}><strong>{item.title}</strong><small>{dateLabel(item.published_at)}</small><p>{item.body}</p></div>) : <p className="muted">Hakuna tangazo jipya.</p>}
              {!isAcademicLead && <p className="muted">Matangazo mapya yanachapishwa na Mkuu wa Shule au Head Academic Teacher.</p>}
            </article>
          </div>}
        </>
      )}
    </section>
  )
}
