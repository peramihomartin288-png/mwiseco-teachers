import { NavLink } from 'react-router-dom'
import logoImg from '../assets/logo.png'
import { teacherHasElectiveSubject } from '../lib/electiveSubjects.js'

export default function Sidebar({ isOpen, closeSidebar, onLogout, teacher }) {
  const navItems = [
    { path: '/', label: 'Dashibodi', icon: '📊' },
    { path: '/maombi', label: 'Smart Markbook', icon: '📝' },
    { path: '/wanafunzi-wa-somo', label: 'Wanafunzi wa Somo', icon: '👥' },
    { path: '/utendaji', label: 'Teacher Performance', icon: '📈' },
    { path: '/taarifa', label: 'Taarifa', icon: '🔔' },
    { path: '/chat', label: 'Teachers Chat', icon: '💬' },
    { path: '/academic-hub', label: 'Academic Hub', icon: '🎓' },
    { path: '/wasifu', label: 'Wasifu Wangu', icon: '👤' },
    { path: '/settings', label: 'Settings', icon: '⚙️' },
  ]
  if (teacherHasElectiveSubject(teacher)) navItems.splice(4, 0, { path: '/uhakiki-masomo', label: 'Uhakiki wa Masomo', icon: '📚' })

  return (
    <>
      <div className={`backdrop ${isOpen ? 'open' : ''}`} onClick={closeSidebar}></div>
      <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <img src={logoImg} alt="Logo" />
          <span>MWISECO</span>
        </div>
        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <NavLink 
              key={item.path} 
              to={item.path} 
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              onClick={closeSidebar}
            >
              <span>{item.icon}</span> {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button className="secondary small" onClick={onLogout} style={{ width: '100%' }}>
            Toka Kwenye Mfumo
          </button>
        </div>
      </aside>
    </>
  )
}
