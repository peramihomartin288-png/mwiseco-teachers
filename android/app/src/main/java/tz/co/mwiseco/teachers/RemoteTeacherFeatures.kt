package tz.co.mwiseco.teachers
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
data class RemoteTeacherFeature(val id:String,val title:String,val summary:String,val body:String,val version:Int)

suspend fun fetchTeacherFeatures(): List<RemoteTeacherFeature> = withContext(Dispatchers.IO) {
    val connection = (URL(TEACHER_FEATURE_MANIFEST).openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"; connectTimeout = 10000; readTimeout = 15000
        setRequestProperty("Cache-Control", "no-cache")
    }
    try {
        require(connection.responseCode in 200..299) { "Imeshindikana kupakua vipengele vipya." }
        val root = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
        require(root.optInt("schema_version") == 1) { "Muundo wa OTA hautumiki." }
        val items = root.optJSONArray("features") ?: JSONArray()
        (0 until items.length()).mapNotNull { index ->
            val item = items.optJSONObject(index) ?: return@mapNotNull null
            if (!item.optBoolean("enabled", true)) return@mapNotNull null
            val id = item.optString("id").take(64)
            val title = item.optString("title").take(100)
            if (id.isBlank() || title.isBlank()) return@mapNotNull null
            RemoteTeacherFeature(id,title,item.optString("summary").take(240),item.optString("body").take(1200),item.optInt("version",1))
        }
    } finally { connection.disconnect() }
}

@Composable
fun RemoteTeacherFeatures(features: List<RemoteTeacherFeature>, loading: Boolean, error: String) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Vipengele vipya", color=Color(0xFFEDEDED), fontSize=24.sp, fontWeight=FontWeight.Bold)
        Text("Maudhui yanayotolewa na seva bila kusakinisha APK mpya.", color=Color(0xFFA1A1AA), fontSize=12.sp)
        if (loading) CircularProgressIndicator(color=Color(0xFF22C55E))
        if (error.isNotBlank()) Text(error,color=Color(0xFFEF4444),fontSize=12.sp)
        if (!loading && features.isEmpty() && error.isBlank()) Text("Hakuna kipengele kipya kwa sasa.",color=Color(0xFFA1A1AA))
        features.forEach { feature ->
            Card(Modifier.fillMaxWidth(), colors=CardDefaults.cardColors(containerColor=Color(0xFF09090B)), shape=RoundedCornerShape(16.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement=Arrangement.spacedBy(8.dp)) {
                    Text(feature.title,color=Color.White,fontWeight=FontWeight.Bold,fontSize=17.sp)
                    if(feature.summary.isNotBlank()) Text(feature.summary,color=Color(0xFF22C55E),fontSize=13.sp)
                    if(feature.body.isNotBlank()) Text(feature.body,color=Color(0xFFEDEDED),fontSize=13.sp)
                    Text("Moduli v${feature.version}",color=Color(0xFFA1A1AA),fontSize=10.sp)
                }
            }
        }
    }
}
