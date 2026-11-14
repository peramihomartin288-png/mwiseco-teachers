# MWISECO Teachers — Native Android

This is a native Kotlin + Jetpack Compose Android application, not a WebView or PWA wrapper.

## Build an APK with GitHub Actions

1. Open repository Settings → Secrets and variables → Actions.
2. Add repository secrets:
   - `SUPABASE_URL`: the project's HTTPS Supabase URL.
   - `SUPABASE_PUBLISHABLE_KEY`: the Supabase publishable/anon key (never a service-role secret).
3. Push the `android-native` branch or run **Build native Android APK** from Actions.
4. Download the `mwiseco-teachers-debug-apk` artifact from the successful workflow run.

## Backend requirement

The existing web portal calls the Supabase Edge Function `teacher-api`. The repository README currently says this function is not implemented/deployed. The Android app uses the same action names for login, logout, and dashboard. It does not bypass authentication or write directly to database tables. Login and live teacher features require that Edge Function to be securely implemented and deployed.

## Local build

Install JDK 17, Android SDK (API 35), and Gradle 8.9, then run:

```bash
cd android
gradle assembleDebug -PSUPABASE_URL=https://YOUR_PROJECT.supabase.co -PSUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Never commit real keys, PINs, or service-role credentials.
