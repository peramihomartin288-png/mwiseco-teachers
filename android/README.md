# MWISECO Teachers — Native Android

Native Kotlin + Jetpack Compose client for the MWISECO Teachers portal. The UI follows the web portal's Swahili navigation, black/green visual system and bundled official logo.

## Features
- Teacher PIN login through the `teacher-api` Edge Function.
- Dashboard totals, active/completed requests and next action.
- Assigned result requests, roster-based student selection, draft mark entry and subject completion.
- Teacher notifications with read acknowledgement for staff notifications.
- Teacher profile editing, bio and profile photo upload to the existing Storage bucket.
- Teacher-to-Secretary messaging through the existing staff message actions.
- Server-driven OTA feature manifest and in-app feature modules; new supported content/modules are fetched inside the installed app without APK installation.
- Network errors are shown without automatically clearing a valid session; an expired server session returns the user to login.

## Backend contract
The app calls the existing `teacher-api` Edge Function. Its source is tracked in `supabase/functions/teacher-api/index.ts`; the deployed function uses custom teacher-session authentication, so `verify_jwt=false` is intentional. Do not expose the service-role key in the APK. Only the Supabase project URL and publishable key are included at build time.

Supported actions used by the app: `login`, `logout`, `dashboard`, `save_mark`, `complete_subject`, `update_profile`, `read_staff_notification`, `staff_messages`, and `send_staff_message`.

Marks are saved as staging entries for the assigned request and roster student. The app does not publish student results.

## In-app OTA update model
The app now fetches the versioned JSON manifest at `android/ota/teacher-features.json` from the repository and renders supported remote feature modules in the `Vipya` screen. The `Angalia updates` control refreshes this manifest; `Pakua vipengele vipya` fetches the latest enabled modules. Updates to the manifest and supported module data do not require a new APK. The renderer accepts bounded text fields and does not execute downloaded code, scripts, DEX files, or arbitrary HTML.

**Important platform boundary:** this is a functional server-driven UI/content module system, not arbitrary native-code hot swapping. New module types, new Kotlin/Compose screens, Android permissions, native libraries, application ID, and compiled logic still require a signed app update. Google Play on-demand code feature delivery is a separate App Bundle + Play distribution architecture and is not enabled by the current direct APK release flow. PIN/session storage and existing app data are not cleared by an OTA manifest refresh.

## Release build
The signed release workflow builds the APK with JDK 17, Gradle 8.9 and Android SDK 35. Required Actions secrets:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_PASSWORD`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `MWISECO_RELEASES_TOKEN`

The release workflow reads the keystore alias from the keystore itself. Never commit signing material, PINs, publishable keys, or service-role credentials.

## Debug build
Run **Build native Android APK** from GitHub Actions on the `android-native` branch and download the `mwiseco-teachers-debug-apk` artifact.

## Notes
- Android native push delivery is not enabled in this build; the Edge Function's Web Push subscription actions are for web push clients. The app includes in-app notifications and message refresh.
- Profile photo upload uses the existing `teacher-avatars` Supabase Storage bucket. Verify the bucket is public for image display, as the Edge Function returns public object URLs.
