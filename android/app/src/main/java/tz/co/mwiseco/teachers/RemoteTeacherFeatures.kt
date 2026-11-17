package tz.co.mwiseco.teachers

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private const val TEACHER_FEATURE_MANIFEST = "https://raw.githubusercontent.com/peramihomartin288-png/mwiseco-teachers/android-native/android/ota/teacher-features.json"

data class RemoteTeacherFeature(
    val id: String,
    val type: String,
    val title: String,
    val summary: String,
    val body: String,
    val version: Int,
    val actionLabel: String,
    val actionUrl: String
)

private fun parseTeacherFeatures(root: JSONObject): List<RemoteTeacherFeature> {
    require(root.optInt("schema_version") == 1) { "Muundo wa OTA hautumiki." }
    val items = root.optJSONArray("features") ?: JSONArray()
    require(items.length() <= 50) { "Manifest ina moduli nyingi kuliko kikomo." }
    return (0 until items.length()).mapNotNull { index ->
        val item = items.optJSONObject(index) ?: return@mapNotNull null
        if (!item.optBoolean("enabled", true)) return@mapNotNull null
        val id = item.optString("id").take(64)
        val title = item.optString("title").take(100)
        val type = item.optString("type", "announcement")
        if (id.isBlank() || title.isBlank()) return@mapNotNull null
        require(type in setOf("announcement", "resource_link", "help_article")) {
            "Aina ya moduli '$type' haitumiki."
        }
        val actionUrl = item.optString("action_url").take(500)
        if (actionUrl.isNotBlank()) {
            val uri = Uri.parse(actionUrl)
            require(uri.scheme == "https" && uri.host != null) { "Kiungo cha moduli lazima kiwe HTTPS." }
        }
        RemoteTeacherFeature(
            id, type, title, item.optString("summary").take(240),
            item.optString("body").take(4000), item.optInt("version", 1).coerceAtLeast(1),
            item.optString("action_label").take(60), actionUrl
        )
    }
}

suspend fun fetchTeacherFeatures(context: Context): List<RemoteTeacherFeature> = withContext(Dispatchers.IO) {
    val connection = (URL(TEACHER_FEATURE_MANIFEST).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 10000
        readTimeout = 15000
        setRequestProperty("Cache-Control", "no-cache")
        setRequestProperty("Accept", "application/json")
    }
    try {
        require(connection.responseCode in 200..299) { "Imeshindikana kupakua vipengele vipya (HTTP ${connection.responseCode})." }
        val raw = connection.inputStream.bufferedReader().use { it.readText() }
        require(raw.toByteArray(Charsets.UTF_8).size <= 256 * 1024) { "Manifest imezidi ukubwa unaoruhusiwa." }
        val root = JSONObject(raw)
        val parsed = parseTeacherFeatures(root)
        // Keep last-known-good manifest locally so the feature shelf remains available offline.
        context.getSharedPreferences("teacher_ota", Context.MODE_PRIVATE)
            .edit().putString("manifest_json", raw)
            .putInt("manifest_version", root.optInt("manifest_version", 1)).apply()
        parsed
    } finally {
        connection.disconnect()
    }
}

fun loadCachedTeacherFeatures(context: Context): List<RemoteTeacherFeature> {
    val raw = context.getSharedPreferences("teacher_ota", Context.MODE_PRIVATE)
        .getString("manifest_json", null) ?: return emptyList()
    return try { parseTeacherFeatures(JSONObject(raw)) } catch (_: Exception) { emptyList() }
}

@Composable
fun RemoteTeacherFeatures(
    features: List<RemoteTeacherFeature>,
    loading: Boolean,
    error: String,
    onOpenLink: (String) -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Vipengele vya MWISECO", color = Color(0xFFEDEDED), fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Text("Vipengele vinavyotolewa na seva na kuhifadhiwa ndani ya app.", color = Color(0xFFA1A1AA), fontSize = 12.sp)
        if (loading) CircularProgressIndicator(color = Color(0xFF22C55E))
        if (error.isNotBlank()) Text(error, color = Color(0xFFEF4444), fontSize = 12.sp)
        if (!loading && features.isEmpty() && error.isBlank()) Text("Hakuna kipengele kilichowekwa kwa sasa.", color = Color(0xFFA1A1AA))
        features.forEach { feature ->
            Card(
                Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = Color(0xFF09090B)),
                shape = RoundedCornerShape(16.dp)
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(feature.title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    if (feature.summary.isNotBlank()) Text(feature.summary, color = Color(0xFF22C55E), fontSize = 13.sp)
                    if (feature.body.isNotBlank()) Text(feature.body, color = Color(0xFFEDEDED), fontSize = 13.sp)
                    Text("Toleo la moduli v${feature.version}", color = Color(0xFFA1A1AA), fontSize = 10.sp)
                    if (feature.actionUrl.isNotBlank() && feature.actionLabel.isNotBlank()) {
                        OutlinedButton(onClick = { onOpenLink(feature.actionUrl) }) {
                            Text(feature.actionLabel)
                        }
                    }
                }
            }
        }
    }
}
