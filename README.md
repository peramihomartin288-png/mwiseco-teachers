# MWISECO Teachers

React 19 + Vite 8 teacher portal for Mwisho wa Shamba Secondary School.

## Local setup
1. Install Node.js 20.19+ or 22.12+.
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Vite exposes only variables with the `VITE_` prefix.
4. Run `npm install`, then `npm run dev`.
5. Never put a Supabase secret/service-role key in a `VITE_*` variable or browser environment. Keep it only in the server-side Edge Function secrets.

## GitHub Actions secrets
The deployment workflow expects these repository secrets:
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`

The Supabase URL and publishable key are public client configuration and are embedded into the static frontend during build. The workflow maps the existing GitHub secrets to `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never use a Supabase service-role/secret key here.

## Current application
- Teacher PIN login screen.
- Teacher dashboard and assigned result requests.
- Incremental mark-entry form with manual student identity input.
- Teacher subject-selection approval page.
- API calls are delegated to the `teacher-api` Edge Function.
- Responsive Swahili UI.
