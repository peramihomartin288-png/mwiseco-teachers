import { useOutletContext } from 'react-router-dom'
import { useState } from 'react'
import './Profile.css'

export default function Profile() {
  const { teacher } = useOutletContext()
  const [imageFailed, setImageFailed] = useState(false)
  const imageUrl = teacher?.image_url || ''
  return (
    <>
      <div className="welcome">
        <h1 className="page-title">Wasifu Wangu</h1>
        <p className="muted" style={{textAlign:'left'}}>Taarifa zako binafsi na za kitaaluma. Mabadiliko hufanyika kupitia Settings.</p>
      </div>
      <div className="profile-card">
        <div className="profile-avatar-large">
          {imageUrl && !imageFailed ? <img className="profile-photo" src={imageUrl} alt="Picha ya wasifu" onError={() => setImageFailed(true)} /> : (teacher?.full_name?.charAt(0) || 'M')}
        </div>
        <div className="profile-info">
          <h2>{teacher?.full_name || 'Mwalimu'}</h2>
          <span className="role">{teacher?.role || 'Mwalimu'}</span>
          <span className="subject">Somo: {teacher?.subject || '—'}</span>
        </div>
      </div>
      <div className="profile-details">
        <div className="detail-box"><div className="detail-label">Jina Kamili</div><div className="detail-value">{teacher?.full_name || '—'}</div></div>
        <div className="detail-box"><div className="detail-label">Cheo / Wajibu</div><div className="detail-value">{teacher?.role || '—'}</div></div>
        <div className="detail-box"><div className="detail-label">Somo / Idara</div><div className="detail-value">{teacher?.subject || '—'}</div></div>
        <div className="detail-box"><div className="detail-label">Hali ya Akaunti</div><div className="detail-value" style={{color:'var(--primary)'}}>Inafanya Kazi</div></div>
        <div className="detail-box bio-box"><div className="detail-label">Maelezo Mafupi (Bio)</div><div className="bio-text">{teacher?.bio || 'Hakuna maelezo yaliyowekwa bado.'}</div></div>
      </div>
    </>
  )
}
