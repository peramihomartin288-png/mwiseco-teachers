package tz.co.mwiseco.teachers

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

private const val TEACHER_RELEASE_MANIFEST =
    "https://raw.githubusercontent.com/peramihomartin288-png/mwiseco-releases/main/releases.json"

data class AppUpdate(
    val versionName: String,
    val versionCode: Int,
    val apkUrl: String,
    val releaseNotesUrl: String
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
        val apkUri = Uri.parse(apkUrl)
        require(apkUri.scheme == "https" && apkUri.host == "github.com") {
            "Kiungo cha APK si chanzo salama kinachotambulika."
        }
        if (notesUrl.isNotBlank()) {
            val notesUri = Uri.parse(notesUrl)
            require(notesUri.scheme == "https" && notesUri.host == "github.com") {
                "Kiungo cha maelezo ya toleo si salama."
            }
        }
        AppUpdate(latestName, latestCode, apkUrl, notesUrl)
    } finally {
        connection.disconnect()
    }
}

suspend fun installTeacherAppUpdate(context: Context, update: AppUpdate): String {
    val apkFile = withContext(Dispatchers.IO) {
        val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
        val target = File(updatesDir, "mwiseco-teachers-${update.versionName}.apk")
        val temporary = File(updatesDir, "mwiseco-teachers-${update.versionName}.apk.part")
        val connection = (URL(update.apkUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 60000
            instanceFollowRedirects = true
            setRequestProperty("Accept", "application/vnd.android.package-archive")
        }
        try {
            require(connection.responseCode in 200..299) {
                "Imeshindikana kupakua APK (HTTP ${connection.responseCode})."
            }
            val expected = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
            require(expected <= 150L * 1024L * 1024L) { "APK imezidi ukubwa unaoruhusiwa." }
            var total = 0L
            connection.inputStream.use { input ->
                temporary.outputStream().buffered().use { output ->
                    val buffer = ByteArray(16 * 1024)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= 150L * 1024L * 1024L) { "APK imezidi ukubwa unaoruhusiwa." }
                        output.write(buffer, 0, count)
                    }
                }
            }
            require(total > 100_000L) { "Faili ya APK haijakamilika au si sahihi." }
            if (target.exists()) target.delete()
            check(temporary.renameTo(target)) { "Imeshindikana kuhifadhi APK iliyopakuliwa." }
            target
        } catch (e: Exception) {
            temporary.delete()
            throw e
        } finally {
            connection.disconnect()
        }
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
        !context.packageManager.canRequestPackageInstalls()
    ) {
        val settingsIntent = Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.parse("package:${context.packageName}")
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(settingsIntent)
        return "Ruhusu kusakinisha app kutoka chanzo hiki kwenye Settings, kisha rudi hapa na bonyeza Pakua update tena."
    }

    val contentUri = FileProvider.getUriForFile(
        context,
        "${context.packageName}.fileprovider",
        apkFile
    )
    val installIntent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(contentUri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    context.startActivity(installIntent)
    return "APK imepakuliwa. Thibitisha usakinishaji kwenye dirisha la Android."
}
