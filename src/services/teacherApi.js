import { supabase } from '../lib/supabase.js'
async function callTeacherFunction(payload, token) {
  if (!supabase) throw new Error('Supabase haijaunganishwa. Weka mipangilio kwenye .env.local.')
  const { data, error } = await supabase.functions.invoke('teacher-api', { body: payload, headers: token ? { 'x-teacher-session': token } : {} })
  if (error) throw new Error(error.message || 'Ombi halikufanikiwa.')
  if (data?.error) throw new Error(data.error)
  return data
}
export const teacherApi = {
  login: (pin) => callTeacherFunction({ action: 'login', pin }),
  logout: (token) => callTeacherFunction({ action: 'logout' }, token),
  dashboard: (token) => callTeacherFunction({ action: 'dashboard' }, token),
  listSubjectApprovals: (token) => callTeacherFunction({ action: 'list_subject_approvals' }, token),
  reviewStudentSubject: (token, enrollmentId, status, note = '') => callTeacherFunction({ action: 'review_student_subject', enrollmentId, status, note }, token),
  saveMark: (token, entry) => callTeacherFunction({ action: 'save_mark', entry }, token),
  saveMarksBulk: (token, requestSubjectId, entries) => callTeacherFunction({ action: 'save_marks_bulk', requestSubjectId, entries }, token),
  performance: (token) => callTeacherFunction({ action: 'teacher_performance' }, token),
  completeSubject: (token, requestSubjectId) => callTeacherFunction({ action: 'complete_subject', requestSubjectId }, token),
  readNotification: (token, notificationId, source) => callTeacherFunction({ action: 'read_notification', notificationId, source }, token),
  updateProfile: (token, updates, imageBase64 = null) => callTeacherFunction({ action: 'update_profile', fullName: updates.full_name, bio: updates.bio, ...(imageBase64 ? { imageBase64 } : {}) }),
}
