import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const STORAGE_KEY = 'mwiseco_teacher_theme_preference'
const ThemeContext = createContext(null)

function getTimeTheme(date = new Date()) {
  const hour = date.getHours()
  return hour >= 6 && hour < 18 ? 'light' : 'dark'
}

function readPreference() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return ['auto', 'light', 'dark'].includes(saved) ? saved : 'auto'
  } catch {
    return 'auto'
  }
}

export function ThemeProvider({ children }) {
  const [preference, setPreferenceState] = useState(readPreference)
  const [timeTheme, setTimeTheme] = useState(() => getTimeTheme())

  const setPreference = useCallback((next) => {
    if (!['auto', 'light', 'dark'].includes(next)) return
    setPreferenceState(next)
    try { localStorage.setItem(STORAGE_KEY, next) } catch {}
  }, [])

  useEffect(() => {
    const updateTimeTheme = () => setTimeTheme(getTimeTheme())
    const timer = window.setInterval(updateTimeTheme, 60000)
    window.addEventListener('focus', updateTimeTheme)
    document.addEventListener('visibilitychange', updateTimeTheme)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', updateTimeTheme)
      document.removeEventListener('visibilitychange', updateTimeTheme)
    }
  }, [])

  const activeTheme = preference === 'auto' ? timeTheme : preference

  useEffect(() => {
    document.documentElement.dataset.theme = activeTheme
    document.documentElement.style.colorScheme = activeTheme
    const themeColor = document.querySelector('meta[name="theme-color"]')
    if (themeColor) themeColor.setAttribute('content', activeTheme === 'dark' ? '#101b18' : '#f3f7f5')
  }, [activeTheme])

  const value = useMemo(() => ({
    preference,
    activeTheme,
    setPreference,
    toggleTheme: () => setPreference(activeTheme === 'dark' ? 'light' : 'dark'),
  }), [preference, activeTheme, setPreference])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme lazima itumike ndani ya ThemeProvider')
  return context
}
