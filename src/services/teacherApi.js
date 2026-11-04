import { supabase } from '../lib/supabase.js'

async function callTeacherFunction(payload, token) {
  if (!supabase) throw new Error('Supabase haijaunganishwa. Weka VITE_SUPABASE_URL na VITE_SUPABASE_PUBLISHABLE_KEY.')
  const { data, error } = await supabase.functions.invoke('teacher-api', {
    body: payload,
    headers: token ? { 'x-teacher-session': token } : {},
  })
  if (error) throw new Error(error.message || 'Ombi halikufanikiwa.')
  if (data?.error) throw new Error(data.error)
  return data
}

export const teacherApi = {
  login: (fullName, pin) => callTeacherFunction({ action: 'login', fullName, pin }),
  logout: (token) => callTeacherFunction({ action: 'logout' }, token),
  dashboard: (token) => callTeacherFunction({ action: 'dashboard' }, token),
  saveMark: (token, entry) => callTeacherFunction({ action: 'save_mark', entry }, token),
  completeSubject: (token, requestSubjectId) => callTeacherFunction({ action: 'complete_subject', requestSubjectId }, token),
}
