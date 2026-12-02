import { useState } from 'react'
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
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPin, setSavingPin] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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

  async function savePin(event) {
    event.preventDefault(); setError(''); setNotice('')
    if (!/^\d{4}$/.test(currentPin) || !/^\d{4}$/.test(newPin)) { setError('PIN lazima iwe na tarakimu nne.'); return }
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
      <div className="welcome"><h1 className="page-title">Settings</h1><p className="muted" style={{textAlign:'left'}}>Simamia taarifa za wasifu na usalama wa akaunti yako.</p></div>
      {error && <p className="alert error">{error}</p>}
      {notice && <p className="alert success">{notice}</p>}
      <section className="panel" style={{background:'var(--surface)',border:'1px solid var(--border)',padding:24,borderRadius:12,marginBottom:20}}>
        <h3>Badilisha Wasifu</h3>
        <form className="edit-form" onSubmit={saveProfile}>
          <label>Jina Kamili<input value={name} onChange={e=>setName(e.target.value)} required maxLength={180}/></label>
          <label>Cheo / Wajibu<input value={teacher?.role || ''} readOnly /></label>
          <label>Somo / Idara<input value={teacher?.subject || ''} readOnly /></label>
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
