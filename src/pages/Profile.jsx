import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { teacherApi } from '../services/teacherApi.js'
import './Profile.css'

export default function Profile() {
  const { teacher, setTeacher, token, refresh } = useOutletContext()
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  
  const [formData, setFormData] = useState({
    full_name: teacher?.full_name || '',
    subject: teacher?.subject || '',
    role: teacher?.role || '',
    bio: teacher?.bio || '',
  })
  const [previewImage, setPreviewImage] = useState(teacher?.image_url || '')
  const [imageLoadFailed, setImageLoadFailed] = useState(false)

  function handleImageChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Tumia picha ya JPG, PNG au WebP.')
      e.target.value = ''
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Picha isizidi MB 5.')
      e.target.value = ''
      return
    }
    setError('')
    setImageLoadFailed(false)
    const reader = new FileReader()
    reader.onloadend = () => setPreviewImage(String(reader.result || ''))
    reader.readAsDataURL(file)
  }

  async function handleSave(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    setSaving(true)
    const base64Image = (previewImage || '').startsWith('data:image') ? previewImage : null

    try {
      const result = await teacherApi.updateProfile(token, {
        full_name: formData.full_name.trim(),
        bio: formData.bio.trim(),
      }, base64Image)
      if (result?.teacher) setTeacher(result.teacher)
      setNotice('Taarifa zako zimehifadhiwa!')
      setIsEditing(false)
      await refresh()
      setPreviewImage(null)
      setImageLoadFailed(false)
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const imageUrl = previewImage || teacher?.image_url || ''
  const avatarContent = imageUrl && !imageLoadFailed ? (
    <img className="profile-photo" src={imageUrl} alt="Picha ya wasifu" onError={() => setImageLoadFailed(true)} />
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
              <div className="profile-avatar-large profile-avatar-edit">
                {avatarContent}
              </div>
              <div>
                <label style={{marginBottom: '8px', display: 'block', fontSize: '13px'}}>Badilisha Picha</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageChange}
                  style={{padding: '8px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--text)', width: '100%'}}
                />
                <small className="muted" style={{textAlign: 'left', display: 'block', marginTop: '8px'}}>JPG, PNG au WebP; isizidi MB 5. Picha nzima itaonekana.</small>
              </div>
            </div>

            <label>Jina Kamili
              <input value={formData.full_name} onChange={e => setFormData({...formData, full_name: e.target.value})} required />
            </label>
            <label>Cheo / Wajibu
              <input value={formData.role} readOnly />
            </label>
            <label>Somo / Idara
              <input value={formData.subject} readOnly />
            </label>
            <label>Maelezo Mafupi (Bio)
              <textarea value={formData.bio} onChange={e => setFormData({...formData, bio: e.target.value})} rows="4" style={{padding: '12px', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text)', fontFamily: 'inherit'}} />
            </label>
            <div className="edit-actions">
              <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Inahifadhi…' : 'Hifadhi Taarifa'}</button>
              <button type="button" className="btn-secondary" onClick={() => { setIsEditing(false); setPreviewImage(teacher?.image_url || ''); setImageLoadFailed(false) }} disabled={saving}>Ghairi</button>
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
              <div className="bio-text">{teacher?.bio || 'Hakuna maelezo yaliyowekwa bado.'}</div>
            </div>
          </div>
        </>
      )}
    </>
  )
}
