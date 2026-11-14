# MWISECO Teachers — Native Android

This is a native Kotlin + Jetpack Compose Android application, not a WebView or PWA wrapper.

## Debug APK for testing

Push to the `android-native` branch or run **Build native Android APK** in GitHub Actions. Download the `mwiseco-teachers-debug-apk` artifact from the successful run.

## Signed APK releases through GitHub

The `Publish MWISECO Teachers APK release` workflow builds a signed release APK and attaches it to a GitHub Release.

### One-time signing setup

A permanent Android upload/signing keystore is required. Keep a secure offline backup. Never commit the keystore or passwords to the repository.

Add these repository Actions secrets under Settings → Secrets and variables → Actions:

- `ANDROID_KEYSTORE_BASE64`: Base64-encoded contents of the release keystore file.
- `ANDROID_KEYSTORE_PASSWORD`: keystore password.
- `ANDROID_KEY_ALIAS`: key alias.
- `ANDROID_KEY_PASSWORD`: key password.
- `SUPABASE_URL`: Supabase HTTPS project URL.
- `SUPABASE_PUBLISHABLE_KEY`: Supabase publishable/anon key only; never use a service-role key.

If the signing secrets are absent, the release workflow intentionally stops rather than publishing an unsigned release APK.

### Publish a version

Create and push a version tag, for example:

```bash
git tag v1.0.1
git push origin v1.0.1
```

Alternatively, run **Publish MWISECO Teachers APK release** manually and enter a version name. The workflow uses an incrementing GitHub Actions run number as Android versionCode.

### Distribution limitation while this source repository is private

GitHub Releases attached to this private repository are accessible only to people who have repository access. A public in-app update checker cannot anonymously read private Releases. To distribute APKs publicly while keeping source code private, create a separate public repository used only for signed APK Releases. The Android app's update checker should point to that public releases repository.

## Backend requirement

The existing web portal calls the Supabase Edge Function `teacher-api`. The repository README currently says this function is not implemented/deployed. Login and live teacher features require that Edge Function to be securely implemented and deployed.

## Local build

Install JDK 17, Android SDK (API 35), and Gradle 8.9. See the workflow for the exact Gradle properties and signing environment variables.

Never commit real keys, PINs, signing files, or service-role credentials.
