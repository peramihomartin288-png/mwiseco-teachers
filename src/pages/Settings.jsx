import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Profile.css'

export default function Settings() {
  const { teacher, setTeacher, token, refresh } = useOutletContext()
  const [name, setName] = useState(teacher?.full_name || '')
  const [bio, setBio] = useState(teacher?.bio || '')
  const [image, setImage] = useState('')
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [catalog, setCatalog] = useState({ subjects: [], forms: [], selectedSubjectIds: [], selectedFormIds: [] })
  const [subjectToAdd, setSubjectToAdd] = useState('')
  const [loadingPreferences, setLoadingPreferences] = useState(true)
  const [savingPreferences, setSavingPreferences] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPin, setSavingPin] = useState(false)
  const [testingPush, setTestingPush] = useState(false)
  const [pushTestResult, setPushTestResult] = useState('')
  const [pushTestError, setPushTestError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let alive = true
    teacherApi.teachingPreferences(token).then(data => {
      if (alive) setCatalog(data)
    }).catch(e => {
      if (alive) setError(e.message)
    }).finally(() => {
      if (alive) setLoadingPreferences(false)
    })
    return () => { alive = false }
  }, [token])

  function chooseImage(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) { setError('Tumia picha ya JPG, PNG au WebP.'); return }
    if (file.size > 5 * 1024 * 1024) { setError('Picha isizidi MB 5.'); return }
    const reader = new FileReader()
    reader.onloadend = () => setImage(String(reader.result || ''))
    reader.readAsDataURL(file)
    setError('')
  }

  function addSubject() {
    if (!subjectToAdd || catalog.selectedSubjectIds.includes(subjectToAdd)) return
    setCatalog(old => ({ ...old, selectedSubjectIds: [...old.selectedSubjectIds, subjectToAdd] }))
    setSubjectToAdd('')
  }

  async function saveTeachingPreferences(event) {
    event.preventDefault(); setError(''); setNotice(''); setSavingPreferences(true)
    try {
      const result = await teacherApi.saveTeachingPreferences(token, catalog.selectedSubjectIds, catalog.selectedFormIds)
      setCatalog(old => ({ ...old, selectedSubjectIds: result.selectedSubjectIds, selectedFormIds: result.selectedFormIds }))
      setNotice('Mapendeleo ya masomo na vidato yamehifadhiwa. Mgawo rasmi wa Secretary haujabadilika.')
    } catch (e) { setError(e.message) } finally { setSavingPreferences(false) }
  }

  async function saveProfile(event) {
    event.preventDefault(); setError(''); setNotice(''); setSavingProfile(true)
    try {
      const result = await teacherApi.updateProfile(token, { full_name: name.trim(), bio: bio.trim() }, image || null)
      if (result?.teacher) setTeacher(result.teacher)
      setImage('')
      await refresh()
      setNotice('Wasifu umehifadhiwa kikamilifu.')
    } catch (e) { setError(e.message) } finally { setSavingProfile(false) }
  }

  async function testPushNotifications() {
    setTestingPush(true)
    setPushTestResult('')
    setPushTestError('')
    try {
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('Kivinjari hiki hakitumii Push Notifications. Tumia Chrome au app iliyosakinishwa.')
      }
      if (Notification.permission !== 'granted') {
        throw new Error('Ruhusa ya Notifications haijatolewa. Washa ruhusa kupitia sehemu ya Arifa kwenye ukurasa wa Karibu kwanza.')
      }
      const registration = await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        throw new Error('Kifaa hiki hakijasajiliwa kupokea Push. Rudi ukurasa wa Karibu, kisha bonyeza Unganisha Notifications.')
      }
      const result = await teacherApi.pushTest(token)
      setPushTestResult(`Ombi la Push limekubaliwa: ${result.sent} limetumwa kati ya ${result.subscriptions} usajili wa kifaa. Angalia sehemu ya juu ya simu.`)
    } catch (e) {
      setPushTestError(e.message || 'Jaribio la Push limeshindwa. Jaribu tena.')
    } finally {
      setTestingPush(false)
    }
  }

  async function savePin(event) {
    event.preventDefault(); setError(''); setNotice('')
    if (!/^\d{4}$/.test(currentPin)) { setError('PIN ya sasa lazima iwe na tarakimu nne.'); return }
    if (!/^\d{4}$/.test(newPin)) { setError('PIN mpya lazima iwe na tarakimu nne.'); return }
    if (!/^\d{4}$/.test(confirmPin)) { setError('Thibitisha PIN mpya kwa tarakimu nne.'); return }
    if (newPin !== confirmPin) { setError('PIN mpya na uthibitisho wake havifanani.'); return }
    if (currentPin === newPin) { setError('PIN mpya lazima iwe tofauti na ya sasa.'); return }
    setSavingPin(true)
    try {
      await teacherApi.changePin(token, currentPin, newPin)
      setCurrentPin(''); setNewPin(''); setConfirmPin('')
      setNotice('PIN imebadilishwa kikamilifu. Tumia PIN mpya utakapoingia tena.')
    } catch (e) { setError(e.message) } finally { setSavingPin(false) }
  }

  return (
    <>
      <div className="welcome"><h1 className="page-title">Settings</h1><p className="muted" style={{textAlign:'left'}}>Simamia taarifa za wasifu, masomo unayopendelea kufundisha na usalama wa akaunti.</p></div>
      {error && <p className="alert error">{error}</p>}
      {notice && <p className="alert success">{notice}</p>}
      <section className="panel" style={{background:'var(--surface)',border:'1px solid var(--border)',padding:24,borderRadius:12,marginBottom:20}}>
        <h3>Jaribu Push Notifications</h3>
        <p className="muted">Tuma notification ya majaribio kwenye kifaa hiki ili kuthibitisha kama Push imeunganishwa. Ruhusa ya Notifications na usajili wa kifaa lazima viwe vimewashwa kwanza.</p>
        {pushTestResult && <p className="alert success" role="status">{pushTestResult}</p>}
        {pushTestError && <p className="alert error" role="alert">{pushTestError}</p>}
        <button className="btn-primary" type="button" onClick={testPushNotifications} disabled={testingPush}>
          {testingPush ? 'Inatuma jaribio…' : '🔔 Jaribu Push Notification'}
        </button>
        <p className="muted" style={{fontSize:13,marginTop:10}}>Kumbuka: ujumbe wa mafanikio unathibitisha kuwa huduma ya Push imekubali ombi; hakikisha pia notification imeonekana kwenye simu.</p>
      </section>
      <section className="panel" style={{background:'var(--surface)',border:'1px solid var(--border)',padding:24,borderRadius:12,marginBottom:20}}>
        <h3>Masomo na Vidato Ninavyofundisha</h3>
        <p className="muted">Chagua masomo kutoka kwenye orodha rasmi ya shule. Unaweza kuongeza masomo mengi na kuchagua vidato zaidi ya kimoja.</p>
        <p className="muted"><strong>Muhimu:</strong> Haya ni mapendeleo ya mwalimu tu. Secretary ndiye anayepanga mgawo rasmi. Kubadilisha hapa hakubadilishi Result Request, kazi ulizokabidhiwa, wala ruhusa zako.</p>
        {loadingPreferences ? <p className="muted">Inapakia masomo na vidato…</p> : (
          <form className="edit-form" onSubmit={saveTeachingPreferences}>
            <label>Ongeza Somo
              <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
                <select value={subjectToAdd} onChange={e=>setSubjectToAdd(e.target.value)} style={{flex:'1 1 220px'}}>
                  <option value="">Chagua somo</option>
                  {catalog.subjects.filter(s=>!catalog.selectedSubjectIds.includes(s.id)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <button className="btn-primary" type="button" onClick={addSubject} disabled={!subjectToAdd}>+ Add Somo</button>
              </div>
            </label>
            <div>
              <strong>Masomo Yangu</strong>
              {catalog.selectedSubjectIds.length === 0 ? <p className="muted">Bado hujachagua somo.</p> : <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}}>
                {catalog.selectedSubjectIds.map(id => {
                  const subject = catalog.subjects.find(s=>s.id===id)
                  return <span key={id} style={{display:'inline-flex',gap:8,alignItems:'center',padding:'7px 10px',border:'1px solid var(--border)',borderRadius:20}}>{subject?.name || 'Somo'} <button type="button" aria-label="Ondoa somo" onClick={()=>setCatalog(old=>({...old,selectedSubjectIds:old.selectedSubjectIds.filter(x=>x!==id)}))}>×</button></span>
                })}
              </div>}
            </div>
            <div>
              <strong>Vidato Ninavyopendelea Kufundisha</strong>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(130px,1fr))',gap:10,marginTop:10}}>
                {catalog.forms.map(form=><label key={form.id} style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={catalog.selectedFormIds.includes(form.id)} onChange={e=>setCatalog(old=>({...old,selectedFormIds:e.target.checked?[...old.selectedFormIds,form.id]:old.selectedFormIds.filter(x=>x!==form.id)}))}/>{form.name}</label>)}
              </div>
            </div>
            <button className="btn-primary" type="submit" disabled={savingPreferences}>{savingPreferences ? 'Inahifadhi…' : 'Hifadhi Masomo na Vidato'}</button>
          </form>
        )}
      </section>
      <section className="panel" style={{background:'var(--surface)',border:'1px solid var(--border)',padding:24,borderRadius:12,marginBottom:20}}>
        <h3>Badilisha Wasifu</h3>
        <form className="edit-form" onSubmit={saveProfile}>
          <label>Jina Kamili<input value={name} onChange={e=>setName(e.target.value)} required maxLength={180}/></label>
          <label>Cheo / Wajibu<input value={teacher?.role || ''} readOnly /></label>
          <label>Somo / Idara Rasmi<input value={teacher?.subject || ''} readOnly /></label>
          <label>Maelezo Mafupi (Bio)<textarea value={bio} onChange={e=>setBio(e.target.value)} rows="4" maxLength={1000}/></label>
          <label>Picha ya Wasifu<input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseImage}/></label>
          <small className="muted">JPG, PNG au WebP; isizidi MB 5.</small>
          <button className="btn-primary" type="submit" disabled={savingProfile}>{savingProfile ? 'Inahifadhi…' : 'Hifadhi Wasifu'}</button>
        </form>
      </section>
      <section className="panel" style={{background:'var(--surface)',border:'1px solid var(--border)',padding:24,borderRadius:12}}>
        <h3>Badilisha PIN</h3>
        <p className="muted">Thibitisha PIN yako ya sasa kabla ya kuweka PIN mpya ya tarakimu nne.</p>
        <form className="edit-form" onSubmit={savePin}>
          <label>PIN ya Sasa<input type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} value={currentPin} onChange={e=>setCurrentPin(e.target.value.replace(/\D/g,'').slice(0,4))} required /></label>
          <label>PIN Mpya<input type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={newPin} onChange={e=>setNewPin(e.target.value.replace(/\D/g,'').slice(0,4))} required /></label>
          <label>Thibitisha PIN Mpya<input type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={confirmPin} onChange={e=>setConfirmPin(e.target.value.replace(/\D/g,'').slice(0,4))} required /></label>
          <button className="btn-primary" type="submit" disabled={savingPin}>{savingPin ? 'Inabadilisha…' : 'Badilisha PIN'}</button>
        </form>
      </section>
    </>
  )
}
