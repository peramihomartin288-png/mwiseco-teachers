import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Profile.css'

export default function Profile() {
  const { teacher, token, refresh } = useOutletContext()
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  
  // Hali ya fomu
  const [formData, setFormData] = useState({
    full_name: teacher?.full_name || '',
    subject: teacher?.subject || '',
    role: teacher?.role || '',
    bio: teacher?.bio || '',
  })
  const [previewImage, setPreviewImage] = useState(teacher?.image_url || '')

  // Kushughulikia picha iliyochaguliwa
  function handleImageChange(e) {
    const file = e.target.files[0]
    if (file) {
      const reader = new FileReader()
      reader.onloadend = () => setPreviewImage(reader.result) // Inaonyesha picha kabla ya kuhifadhi
      reader.readAsDataURL(file)
    }
  }

  async function handleSave(e) {
    e.preventDefault(); setError(''); setNotice(''); setSaving(true)
    
    // Kama picha imebadilishwa (inaanza na data:image), tunaipitisha kwenye API
    const base64Image = previewImage.startsWith('data:image') ? previewImage : null

    try {
      await teacherApi.updateProfile(token, {
        full_name: formData.full_name.trim(),
        subject: formData.subject.trim(),
        role: formData.role.trim(),
        bio: formData.bio.trim(),
      }, base64Image)
      
      setNotice('Taarifa zako zimehifadhiwa!')
      setIsEditing(false)
      await refresh() 
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const avatarContent = previewImage ? (
    <img src={previewImage} alt="Profile" style={{width: '100%', height: '100%', objectFit: 'contain', borderRadius: '50%'}} />
  ) : (
    formData.full_name?.charAt(0) || 'M'
  )

  return (
    <>
      <div className="welcome" style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end'}}>
        <div>
          <h1 className="page-title">Wasifu Wangu</h1>
          <p className="muted" style={{textAlign: 'left'}}>Taarifa zako binafsi na za kitaaluma.</p>
        </div>
        {!isEditing && (
          <button className="btn-primary small" onClick={() => setIsEditing(true)} style={{padding: '10px 16px'}}>
            ✎ Hariri Wasifu
          </button>
        )}
      </div>

      {error && <p className="alert error">{error}</p>}
      {notice && <p className="alert success">{notice}</p>}

      {isEditing ? (
        <div className="panel" style={{background: 'var(--surface)', border: '1px solid var(--border)', padding: '24px', borderRadius: '12px'}}>
          <h3 style={{marginBottom: '16px'}}>Hariri Taarifa Zako</h3>
          <form className="edit-form" onSubmit={handleSave}>
            <div style={{display: 'flex', gap: '20px', alignItems: 'center', marginBottom: '16px'}}>
              <div className="profile-avatar-large" style={{width: '80px', height: '80px', fontSize: '24px'}}>
                {avatarContent}
              </div>
              <div>
                <label style={{marginBottom: '8px', display: 'block', fontSize: '13px'}}>Badilisha Picha</label>
                <input 
                  type="file" 
                  accept="image/*"
                  onChange={handleImageChange}
                  style={{padding: '8px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--text)', width: '100%'}}
                />
                <small className="muted" style={{textAlign: 'left', display: 'block', marginTop: '8px'}}>Chagua picha kutoka kwenye simu yako.</small>
              </div>
            </div>

            <label>Jina Kamili
              <input value={formData.full_name} onChange={e => setFormData({...formData, full_name: e.target.value})} required />
            </label>
            <label>Cheo / Wajibu
              <input value={formData.role} onChange={e => setFormData({...formData, role: e.target.value})} required />
            </label>
            <label>Somo / Idara
              <input value={formData.subject} onChange={e => setFormData({...formData, subject: e.target.value})} required />
            </label>
            <label>Maelezo Mafupi (Bio)
              <textarea value={formData.bio} onChange={e => setFormData({...formData, bio: e.target.value})} rows="4" style={{padding: '12px', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontFamily: 'inherit'}} />
            </label>
            <div className="edit-actions">
              <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Inahifadhi…' : 'Hifadhi Taarifa'}</button>
              <button type="button" className="btn-secondary" onClick={() => setIsEditing(false)} disabled={saving}>Ghairi</button>
            </div>
          </form>
        </div>
      ) : (
        <>
          <div className="profile-card">
            <div className="profile-avatar-large">{avatarContent}</div>
            <div className="profile-info">
              <h2>{teacher?.full_name || 'Mwalimu'}</h2>
              <span className="role">{teacher?.role || 'Mwalimu'}</span>
              <span className="subject">Somo: {teacher?.subject || '—'}</span>
            </div>
          </div>

          <div className="profile-details">
            <div className="detail-box">
              <div className="detail-label">Jina Kamili</div>
              <div className="detail-value">{teacher?.full_name || '—'}</div>
            </div>
            <div className="detail-box">
              <div className="detail-label">Cheo / Wajibu</div>
              <div className="detail-value">{teacher?.role || '—'}</div>
            </div>
            <div className="detail-box">
              <div className="detail-label">Somo / Idara</div>
              <div className="detail-value">{teacher?.subject || '—'}</div>
            </div>
            <div className="detail-box">
              <div className="detail-label">Hali ya Akaunti</div>
              <div className="detail-value" style={{color: 'var(--primary)'}}>Inafanya Kazi</div>
            </div>
            <div className="detail-box bio-box">
              <div className="detail-label">Maelezo Mafupi (Bio)</div>
              <div className="bio-text">
                {teacher?.bio || 'Hakuna maelezo yaliyowekwa bado.'}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  )
}
