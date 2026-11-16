# MWISECO Teachers

React 19 + Vite teacher portal and native Kotlin + Jetpack Compose Android client for Mwisho wa Shamba Secondary School.

## Web setup
1. Install Node.js 20.19+ or 22.12+.
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never expose a Supabase secret/service-role key in browser variables.
4. Run `npm install`, then `npm run dev`.

## Teacher features
- Four-digit teacher PIN login.
- Teacher dashboard with assigned request totals, progress and next action.
- Assigned result requests and roster-based student selection.
- Mark entry saved as staging records; it does not publish final school results.
- Teacher notifications and read status.
- Profile details, bio and profile photo upload.
- Native Android includes teacher-to-Secretary messages, official MWISECO logo, update checker and logout.
- Responsive Swahili web interface and native Android UI.

## Supabase backend
The linked Supabase project has an active `teacher-api` Edge Function (version 20 at the time of this update). Its source and Deno import configuration are tracked under `supabase/functions/teacher-api/`.

The function uses its own teacher PIN verification and hashed teacher-session token. `verify_jwt=false` is intentional because login starts before a Supabase Auth JWT exists; protected actions require the `x-teacher-session` token. The service-role key is only read by the Edge Function and must never be included in web or APK builds. Client builds receive only the project URL and publishable key.

The function implements login rate limiting, session creation/renewal/logout, dashboard aggregation, assignment checks, roster-based staged mark entry, subject completion, profile updates and avatar upload, staff notifications, staff messages and Web Push subscription actions.

## Main data tables
- `profiles`, `teacher_credentials`, `teacher_sessions`, `teacher_login_attempts`
- `result_requests`, `result_request_subjects`, `result_request_students`
- `teacher_result_progress`, `teacher_result_entries`, `teacher_notifications`
- `staff_messages`, `staff_notifications`, `staff_push_subscriptions`

Staff communication tables have RLS enabled and direct `anon`/`authenticated` table reads revoked; the Edge Function accesses them server-side. Schema changes are tracked under `supabase/migrations/`.

## Marks and student privacy
Teachers select a student from the roster assigned to their request; the client does not accept arbitrary student identities for mark submission. The Edge Function independently checks the teacher's assignment, roster membership and open request before writing a mark. Entries remain staging records and require school-side review before publication. The app must not publish student-level results publicly.

## Android build and release
The Android app is native Kotlin + Jetpack Compose. It includes the same portal sections and official logo. See `android/README.md` for build and release details. Signed APKs are published to the separate `mwiseco-releases` repository; update metadata is read from its public `releases.json`.

Native Android push delivery is not enabled; in-app notifications and teacher-to-Secretary messages are available. The Edge Function's VAPID Web Push actions are for web push clients.

## Secrets and safety
Never commit PINs, tokens, keystore files, keystore passwords, service-role credentials or student personal data. Keep privileged credentials in Supabase Edge Function secrets or GitHub Actions secrets as appropriate.
