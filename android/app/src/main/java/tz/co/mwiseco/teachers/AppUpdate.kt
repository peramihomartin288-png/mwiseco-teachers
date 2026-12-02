package tz.co.mwiseco.teachers

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.cundong.utils.PatchUtils
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

private const val TEACHER_RELEASE_MANIFEST =
    "https://raw.githubusercontent.com/peramihomartin288-png/mwiseco-releases/main/releases.json"
private const val MAX_UPDATE_FILE_BYTES = 150L * 1024L * 1024L

data class AppDelta(
    val url: String,
    val oldApkSha256: String,
    val patchSha256: String,
    val patchSize: Long
)

data class AppUpdate(
    val versionName: String,
    val versionCode: Int,
    val apkUrl: String,
    val releaseNotesUrl: String,
    val targetApkSha256: String,
    val targetApkSize: Long,
    val delta: AppDelta?
)

suspend fun checkForAppUpdate(context: Context): AppUpdate? = withContext(Dispatchers.IO) {
    val connection = (URL(TEACHER_RELEASE_MANIFEST).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 10000
        readTimeout = 15000
        setRequestProperty("Cache-Control", "no-cache")
        setRequestProperty("Accept", "application/json")
    }
    try {
        require(connection.responseCode in 200..299) {
            "Imeshindikana kukagua toleo jipya (HTTP ${connection.responseCode})."
        }
        val raw = connection.inputStream.bufferedReader().use { it.readText() }
        require(raw.toByteArray(Charsets.UTF_8).size <= 128 * 1024) {
            "Taarifa za matoleo zimezidi ukubwa unaoruhusiwa."
        }
        val teacher = JSONObject(raw).optJSONObject("apps")?.optJSONObject("teacher")
            ?: error("Taarifa za MWISECO Teachers hazipo kwenye releases.json.")
        val latestCode = teacher.optInt("version_code", 0)
        val latestName = teacher.optString("latest_version").trim()
        val apkUrl = teacher.optString("apk_url").trim()
        val notesUrl = teacher.optString("release_notes_url").trim()
        if (latestCode <= BuildConfig.VERSION_CODE || latestName.isBlank()) return@withContext null
        require(isTrustedGitHubUrl(apkUrl)) { "Kiungo cha APK si chanzo salama kinachotambulika." }
        if (notesUrl.isNotBlank()) require(isTrustedGitHubUrl(notesUrl)) {
            "Kiungo cha maelezo ya toleo si salama."
        }

        val targetSha = teacher.optString("target_apk_sha256").trim().lowercase()
        val targetSize = teacher.optLong("target_apk_size", 0L)
        val patchJson = teacher.optJSONObject("patch")
        val delta = patchJson?.let {
            val patchUrl = it.optString("patch_url").trim()
            val oldSha = it.optString("old_apk_sha256").trim().lowercase()
            val patchSha = it.optString("patch_sha256").trim().lowercase()
            val patchSize = it.optLong("patch_size", 0L)
            if (isTrustedGitHubUrl(patchUrl) && isSha256(oldSha) &&
                isSha256(patchSha) && patchSize in 1..MAX_UPDATE_FILE_BYTES
            ) AppDelta(patchUrl, oldSha, patchSha, patchSize) else null
        }
        AppUpdate(latestName, latestCode, apkUrl, notesUrl, targetSha, targetSize, delta)
    } finally {
        connection.disconnect()
    }
}

suspend fun installTeacherAppUpdate(context: Context, update: AppUpdate): String =
    withContext(Dispatchers.IO) {
        val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
        val target = File(updatesDir, "mwiseco-teachers-${update.versionName}.apk")
        var usedDelta = false

        // Delta patches are accepted only for the byte-identical APK currently installed.
        val installedApk = File(context.applicationInfo.sourceDir)
        val delta = update.delta
        if (delta != null && update.targetApkSha256.let(::isSha256) &&
            update.targetApkSize > 0 && delta.patchSize < update.targetApkSize
        ) {
            val rebuilt = File(updatesDir, "mwiseco-teachers-${update.versionName}-rebuilt.apk")
            val patchFile = File(updatesDir, "mwiseco-teachers-${update.versionName}.patch")
            try {
                val installedHash = sha256(installedApk)
                if (installedHash.equals(delta.oldApkSha256, ignoreCase = true)) {
                    downloadVerified(delta.url, patchFile, delta.patchSize, delta.patchSha256)
                    if (rebuilt.exists()) rebuilt.delete()
                    val patchResult = PatchUtils.patch(
                        installedApk.absolutePath, rebuilt.absolutePath, patchFile.absolutePath
                    )
                    require(patchResult == PatchUtils.SUCCESS) {
                        "Kiraka hakikuweza kutengeneza APK mpya (code $patchResult)."
                    }
                    verifyTargetApk(context, rebuilt, update)
                    if (target.exists()) target.delete()
                    check(rebuilt.renameTo(target)) { "Imeshindikana kuhifadhi APK iliyotengenezwa." }
                    usedDelta = true
                }
            } catch (_: Exception) {
                // A failed/mismatched patch must never block the verified full-APK fallback.
                rebuilt.delete()
                target.delete()
            } finally {
                patchFile.delete()
            }
        }

        if (!usedDelta) {
            downloadVerified(
                update.apkUrl,
                target,
                update.targetApkSize.takeIf { it > 0L },
                update.targetApkSha256.takeIf(::isSha256)
            )
            verifyTargetApk(context, target, update)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.packageManager.canRequestPackageInstalls()
        ) {
            val settingsIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(settingsIntent)
            return@withContext "Ruhusu kusakinisha app kutoka chanzo hiki kwenye Settings, kisha rudi hapa na bonyeza update tena."
        }

        val contentUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            target
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
        if (usedDelta) {
            "Mabadiliko yamepakuliwa na APK imetengenezwa. Thibitisha usakinishaji kwenye dirisha la Android."
        } else {
            "APK kamili imepakuliwa kama njia ya akiba. Thibitisha usakinishaji kwenye dirisha la Android."
        }
    }

private fun verifyTargetApk(context: Context, apk: File, update: AppUpdate) {
    require(apk.isFile && apk.length() > 100_000L) { "APK iliyotengenezwa haijakamilika." }
    if (isSha256(update.targetApkSha256)) {
        require(sha256(apk).equals(update.targetApkSha256, ignoreCase = true)) {
            "SHA-256 ya APK haijalingana; usakinishaji umesitishwa."
        }
    }
    @Suppress("DEPRECATION")
    val flags = if (Build.VERSION.SDK_INT >= 28) {
        PackageManager.GET_SIGNING_CERTIFICATES
    } else {
        PackageManager.GET_SIGNATURES
    }
    @Suppress("DEPRECATION")
    val archive = context.packageManager.getPackageArchiveInfo(apk.absolutePath, flags)
        ?: error("Faili iliyopakuliwa si APK halali.")
    require(archive.packageName == context.packageName) { "APK si ya MWISECO Teachers." }
    val archiveVersion = if (Build.VERSION.SDK_INT >= 28) archive.longVersionCode.toInt() else archive.versionCode
    require(archiveVersion == update.versionCode) { "Toleo la APK halilingani na taarifa za update." }

    val installedSigners = signerDigests(context, installed = true)
    val candidateSigners = signerDigests(context, installed = false, apk = apk)
    require(installedSigners.isNotEmpty() && installedSigners == candidateSigners) {
        "Sahihi ya kidijitali ya APK haifanani na app iliyopo; usakinishaji umesitishwa."
    }
}

@Suppress("DEPRECATION")
private fun signerDigests(context: Context, installed: Boolean, apk: File? = null): Set<String> {
    val flags = if (Build.VERSION.SDK_INT >= 28) {
        PackageManager.GET_SIGNING_CERTIFICATES
    } else {
        PackageManager.GET_SIGNATURES
    }
    val info = if (installed) {
        context.packageManager.getPackageInfo(context.packageName, flags)
    } else {
        context.packageManager.getPackageArchiveInfo(requireNotNull(apk).absolutePath, flags)
            ?: return emptySet()
    }
    val signatures = if (Build.VERSION.SDK_INT >= 28) {
        info.signingInfo?.apkContentsSigners
    } else {
        info.signatures
    }
    return signatures.orEmpty().map {
        MessageDigest.getInstance("SHA-256").digest(it.toByteArray())
            .joinToString("") { byte -> "%02x".format(byte) }
    }.toSet()
}

private fun downloadVerified(url: String, destination: File, expectedSize: Long?, expectedSha256: String?) {
    require(isTrustedGitHubUrl(url)) { "Kiungo cha faili si salama." }
    val temporary = File(destination.parentFile, destination.name + ".part")
    val connection = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 15000
        readTimeout = 90000
        instanceFollowRedirects = true
        setRequestProperty("Cache-Control", "no-cache")
    }
    try {
        require(connection.responseCode in 200..299) {
            "Imeshindikana kupakua update (HTTP ${connection.responseCode})."
        }
        val headerSize = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
        require(headerSize <= MAX_UPDATE_FILE_BYTES) { "Faili ya update imezidi ukubwa unaoruhusiwa." }
        var total = 0L
        connection.inputStream.use { input ->
            temporary.outputStream().buffered().use { output ->
                val buffer = ByteArray(32 * 1024)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    total += count
                    require(total <= MAX_UPDATE_FILE_BYTES) { "Faili ya update imezidi ukubwa unaoruhusiwa." }
                    output.write(buffer, 0, count)
                }
            }
        }
        require(total > 0L) { "Faili ya update ni tupu." }
        if (expectedSize != null) require(total == expectedSize) { "Ukubwa wa faili ya update haujalingana." }
        if (expectedSha256 != null) require(sha256(temporary).equals(expectedSha256, ignoreCase = true)) {
            "Uthibitishaji wa faili ya update umeshindwa."
        }
        if (destination.exists()) destination.delete()
        check(temporary.renameTo(destination)) { "Imeshindikana kuhifadhi faili ya update." }
    } catch (e: Exception) {
        temporary.delete()
        throw e
    } finally {
        connection.disconnect()
    }
}

private fun sha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().buffered().use { input ->
        val buffer = ByteArray(64 * 1024)
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            digest.update(buffer, 0, count)
        }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
}

private fun isSha256(value: String): Boolean = value.matches(Regex("^[a-f0-9]{64}$"))

private fun isTrustedGitHubUrl(value: String): Boolean = try {
    val uri = Uri.parse(value)
    uri.scheme == "https" && uri.host == "github.com"
} catch (_: Exception) {
    false
}
