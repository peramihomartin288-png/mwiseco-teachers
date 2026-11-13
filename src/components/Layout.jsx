import { useState, useEffect, useCallback } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar.jsx'
import { teacherApi } from '../services/teacherApi.js'

const SESSION_KEY = 'mwiseco_teacher_session'

export default function Layout({ teacher, token, onLogout }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [currentTeacher, setCurrentTeacher] = useState(teacher)
  const [data, setData] = useState({ requests: [], notifications: [] })
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const result = await teacherApi.dashboard(token)
      setData(result)
      if (result?.teacher) setCurrentTeacher(result.teacher)
    }
    catch (e) { console.error(e) }
    finally { setLoading(false) }
  }, [token])

  useEffect(() => { refresh() }, [refresh])

  // Sasisha muda kila mtu anapofanya kitu (kubonyeza, kusogeza, n.k.)
  useEffect(() => {
    const updateActivity = () => {
      const saved = localStorage.getItem(SESSION_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        localStorage.setItem(SESSION_KEY, JSON.stringify({ ...parsed, lastActive: Date.now() }))
      }
    }

    // Sasisha kila sekunde 30 ikiwa bado anatumia
    const interval = setInterval(updateActivity, 30 * 1000)
    
    // Sasisha pia anapogusa/bonyeza
    window.addEventListener('mousemove', updateActivity)
    window.addEventListener('keydown', updateActivity)
    window.addEventListener('touchstart', updateActivity)

    return () => {
      clearInterval(interval)
      window.removeEventListener('mousemove', updateActivity)
      window.removeEventListener('keydown', updateActivity)
      window.removeEventListener('touchstart', updateActivity)
    }
  }, [])

  return (
    <div className="app-layout">
      <Sidebar isOpen={isSidebarOpen} closeSidebar={() => setIsSidebarOpen(false)} onLogout={onLogout} />
      
      <div className="main-wrapper">
        <header className="topbar">
          <button className="menu-btn" onClick={() => setIsSidebarOpen(true)}>☰</button>
          <div className="topbar-right">
             <div className="avatar">{currentTeacher?.image_url ? <img src={currentTeacher.image_url} alt="" onError={e => { e.currentTarget.style.display = "none"; e.currentTarget.parentElement.textContent = currentTeacher?.full_name?.charAt(0) || "M" }} style={{width: "100%", height: "100%", objectFit: "contain", objectPosition: "center", display: "block"}} /> : (currentTeacher?.full_name?.charAt(0) || "M")}</div>
          </div>
        </header>

        <main className="content">
          <Outlet context={{ teacher: currentTeacher, setTeacher: setCurrentTeacher, token, data, loading, refresh }} />
        </main>
      </div>
    </div>
  )
}
