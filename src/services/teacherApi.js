import { supabase } from '../lib/supabase.js'

async function callTeacherFunction(payload, token) {
  if (!supabase) throw new Error('Supabase haijaunganishwa. Weka mipangilio kwenye .env.local.')
  
  const { data, error } = await supabase.functions.invoke('teacher-api', {
    body: payload,
    headers: token ? { 'x-teacher-session': token } : {},
  })
  
  if (error) throw new Error(error.message || 'Ombi halikufanikiwa.')
  if (data?.error) throw new Error(data.error)
  return data
}

export const teacherApi = {
  login: (pin) => callTeacherFunction({ action: 'login', pin }),
  logout: (token) => callTeacherFunction({ action: 'logout' }, token),
  dashboard: (token) => callTeacherFunction({ action: 'dashboard' }, token),
  saveMark: (token, entry) => callTeacherFunction({ action: 'save_mark', entry }, token),
  completeSubject: (token, requestSubjectId) => callTeacherFunction({ action: 'complete_subject', requestSubjectId }, token),
  staffMessages: (token) => callTeacherFunction({ action: 'staff_messages' }, token),
  sendStaffMessage: (token, message) => callTeacherFunction({ action: 'send_staff_message', message }, token),
  readStaffMessage: (token, messageId) => callTeacherFunction({ action: 'read_staff_message', messageId }, token),
  readStaffNotification: (token, notificationId) => callTeacherFunction({ action: 'read_staff_notification', notificationId }, token),
  pushSubscribe: (token, subscription) => callTeacherFunction({ action: 'push_subscribe', subscription, userAgent: navigator.userAgent }, token),
  pushUnsubscribe: (token, endpoint) => callTeacherFunction({ action: 'push_unsubscribe', endpoint }, token),

  // Match the exact field names expected by the deployed teacher-api Edge Function.
  updateProfile: (token, updates, imageBase64 = null) =>
    callTeacherFunction({
      action: 'update_profile',
      fullName: updates.full_name,
      bio: updates.bio,
      ...(imageBase64 ? { imageBase64 } : {}),
    }, token),
}
