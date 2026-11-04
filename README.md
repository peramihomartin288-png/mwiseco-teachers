# MWISECO Teachers

React 19 + Vite 8 teacher portal for Mwisho wa Shamba Secondary School.

## Local setup
1. Install Node.js 20.19+ or 22.12+.
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never expose a Supabase secret/service-role key in browser variables.
4. Run `npm install`, then `npm run dev`.

## Current application
- Teacher PIN login screen.
- Teacher dashboard and assigned result requests.
- Incremental mark-entry form with manual student identity input.
- Session stored in sessionStorage; API calls are delegated to the `teacher-api` Edge Function.
- Responsive Swahili UI.

## Supabase integration status
The existing project contains `profiles`, `teacher_credentials`, `teacher_sessions`, `teacher_login_attempts`, `result_requests`, `result_request_subjects`, `teacher_result_progress`, and `teacher_notifications`. The browser client expects a deployed Edge Function named `teacher-api`.

The Edge Function is not yet implemented/deployed. PIN verification, rate limiting, session creation, assignment authorization, mark persistence, and notifications therefore are not live. Do not bypass this by writing directly from the browser.

## Marks and student roster
The database inspection did not identify a canonical student roster table. The UI currently accepts student number and name manually. A proposed private staging table migration is in `supabase/migrations`; it has not been applied. Before production, agree how staged marks should be reconciled into `results_school`, `terminal_results`, or `annual_results`, preserving existing JSON subject values and the established grading calculations.

## Safety
No existing Secretary files, result records, or production tables were changed by this repository scaffold. No real PINs or privileged keys are committed.
