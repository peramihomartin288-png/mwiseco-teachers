package tz.co.mwiseco.teachers

import android.os.Bundle
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

private val Navy = Color(0xFF12345A)
private val Blue = Color(0xFF1769AA)
private val Page = Color(0xFFF3F6FA)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MwisecoTeacherApp() }
    }
}

@Composable
private fun MwisecoTeacherApp() {
    var token by remember { mutableStateOf<String?>(null) }
    var teacherName by remember { mutableStateOf("Mwalimu") }
    var pin by remember { mutableStateOf("") }
    var page by remember { mutableStateOf("Dashibodi") }
    var dashboard by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var updateMessage by remember { mutableStateOf("") }
    var checkingUpdate by remember { mutableStateOf(false) }
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()

    MaterialTheme(colorScheme = lightColorScheme(primary = Navy, secondary = Blue, background = Page)) {
        Surface(Modifier.fillMaxSize(), color = Page) {
            if (token == null) {
                LoginScreen(pin, { pin = it.filter(Char::isDigit).take(12) }, busy, message) {
                    if (BuildConfig.SUPABASE_URL.isBlank() || BuildConfig.SUPABASE_PUBLISHABLE_KEY.isBlank()) {
                        val missing = buildList {
                            if (BuildConfig.SUPABASE_URL.isBlank()) add("SUPABASE_URL")
                            if (BuildConfig.SUPABASE_PUBLISHABLE_KEY.isBlank()) add("SUPABASE_PUBLISHABLE_KEY")
                        }.joinToString(" na ")
                        message = "Mipangilio ya Supabase haijaingia kwenye APK: $missing. Tengeneza APK mpya baada ya kuthibitisha GitHub Actions secrets."
                    } else {
                        scope.launch {
                            busy = true
                            message = ""
                            try {
                                val data = teacherApi(mapOf("action" to "login", "pin" to pin))
                                token = data.optString("token").takeIf { it.isNotBlank() }
                                    ?: error("Jibu la seva halina token ya session.")
                                teacherName = data.optJSONObject("teacher")?.optString("full_name")
                                    ?.takeIf { !it.isNullOrBlank() } ?: "Mwalimu"
                                pin = ""
                                dashboard = teacherApi(mapOf("action" to "dashboard"), token).toString(2)
                            } catch (e: Exception) {
                                token = null
                                message = e.message ?: "Imeshindikana kuingia. Jaribu tena."
                            } finally { busy = false }
                        }
                    }
                }
            } else {
                Column(Modifier.fillMaxSize()) {
                    Column(Modifier.fillMaxWidth().background(Navy).padding(horizontal = 20.dp, vertical = 22.dp)) {
                        Text("MWISECO", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        Text("Teachers", color = Color.White, fontSize = 25.sp, fontWeight = FontWeight.Bold)
                        Text("Karibu, $teacherName", color = Color(0xFFDCE9F7), fontSize = 14.sp)
                    }
                    Row(Modifier.fillMaxWidth().padding(10.dp), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        listOf("Dashibodi", "Maombi", "Taarifa", "Wasifu").forEach { item ->
                            FilterChip(selected = page == item, onClick = { page = item },
                                label = { Text(item, fontSize = 10.sp) })
                        }
                    }
                    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
                        Text(page, fontSize = 23.sp, fontWeight = FontWeight.Bold, color = Navy)
                        Spacer(Modifier.height(12.dp))
                        if (page == "Dashibodi") {
                            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                                Column(Modifier.padding(16.dp)) {
                                    Text("Muhtasari wa mwalimu", fontWeight = FontWeight.SemiBold, color = Navy)
                                    Spacer(Modifier.height(8.dp))
                                    Text(dashboard.ifBlank { "Hakuna taarifa za dashibodi zilizopokelewa." }, fontSize = 13.sp)
                                }
                            }
                            Spacer(Modifier.height(12.dp))
                            OutlinedButton(onClick = {
                                scope.launch {
                                    busy = true
                                    try { dashboard = teacherApi(mapOf("action" to "dashboard"), token).toString(2); message = "" }
                                    catch (e: Exception) { message = e.message ?: "Imeshindikana kupakia taarifa." }
                                    finally { busy = false }
                                }
                            }, modifier = Modifier.fillMaxWidth()) {
                                Text(if (busy) "Inapakia…" else "Sasisha dashibodi")
                            }
                        } else {
                            Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                                Text(when (page) {
                                    "Maombi" -> "Sehemu ya maombi itawashwa baada ya API ya teacher-api kukamilika."
                                    "Taarifa" -> "Taarifa za walimu zitaonekana hapa baada ya API kukamilika."
                                    else -> "Wasifu wa mwalimu utaunganishwa na huduma ya teacher-api."
                                }, Modifier.padding(18.dp), color = Navy)
                            }
                        }
                        if (message.isNotBlank()) {
                            Spacer(Modifier.height(12.dp))
                            Text(message, color = Color(0xFFB3261E), fontSize = 13.sp)
                        }
                    }
                    Column(Modifier.fillMaxWidth().background(Color.White).padding(8.dp)) {
                        TextButton(enabled = !checkingUpdate, onClick = {
                            scope.launch {
                                checkingUpdate = true
                                updateMessage = ""
                                try {
                                    val info = checkTeacherUpdate()
                                    val code = info.optInt("version_code", 0)
                                    if (info.optString("latest_version").isNotBlank() && code > BuildConfig.VERSION_CODE) {
                                        val apk = info.optString("apk_url")
                                        require(apk.startsWith("https://")) { "Link ya APK haipo." }
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(apk)))
                                    } else updateMessage = "Unatumia toleo la sasa (" + BuildConfig.VERSION_NAME + ")."
                                } catch (e: Exception) {
                                    updateMessage = e.message ?: "Imeshindikana kuangalia updates."
                                } finally { checkingUpdate = false }
                            }
                        }) { Text(if (checkingUpdate) "Inaangalia updates…" else "Angalia updates") }
                        if (updateMessage.isNotBlank()) Text(updateMessage, color = Color.Gray, fontSize = 12.sp)
                    }
                    Row(Modifier.fillMaxWidth().background(Color.White).padding(12.dp), horizontalArrangement = Arrangement.End) {
                        TextButton(onClick = {
                            scope.launch {
                                try { teacherApi(mapOf("action" to "logout"), token) } catch (_: Exception) {}
                                token = null
                                dashboard = ""
                                page = "Dashibodi"
                            }
                        }) { Icon(Icons.Default.Logout, contentDescription = null); Spacer(Modifier.width(6.dp)); Text("Toka") }
                    }
                }
            }
        }
    }
}

@Composable
private fun LoginScreen(pin: String, onPinChange: (String) -> Unit, busy: Boolean, message: String, onLogin: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Box(Modifier.size(88.dp).background(Navy, RoundedCornerShape(24.dp)), contentAlignment = Alignment.Center) {
            Text("M", color = Color.White, fontSize = 42.sp, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(18.dp))
        Text("MWISECO Teachers", fontSize = 25.sp, fontWeight = FontWeight.Bold, color = Navy)
        Text("Mwisho wa Shamba Secondary School", color = Color.Gray, fontSize = 13.sp)
        Spacer(Modifier.height(30.dp))
        OutlinedTextField(value = pin, onValueChange = onPinChange, label = { Text("PIN ya mwalimu") },
            placeholder = { Text("Weka PIN yako") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(14.dp))
        Button(onClick = onLogin, enabled = !busy && pin.isNotBlank(),
            modifier = Modifier.fillMaxWidth().height(52.dp)) {
            if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
            else Text("Ingia kwenye mfumo")
        }
        if (message.isNotBlank()) {
            Spacer(Modifier.height(14.dp))
            Text(message, color = Color(0xFFB3261E), fontSize = 13.sp)
        }
        Spacer(Modifier.height(24.dp))
        Text("Toleo la Android • ${BuildConfig.VERSION_NAME}", color = Color.Gray, fontSize = 12.sp)
    }
}

private suspend fun teacherApi(payload: Map<String, String>, session: String? = null): JSONObject =
    withContext(Dispatchers.IO) {
        val base = BuildConfig.SUPABASE_URL.trimEnd('/')
        require(base.startsWith("https://")) { "Supabase URL lazima ianze na https://." }
        val connection = (URL("$base/functions/v1/teacher-api").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 20000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("apikey", BuildConfig.SUPABASE_PUBLISHABLE_KEY)
            setRequestProperty("Authorization", "Bearer ${BuildConfig.SUPABASE_PUBLISHABLE_KEY}")
            if (!session.isNullOrBlank()) setRequestProperty("x-teacher-session", session)
        }
        try {
            val body = JSONObject(payload).toString()
            connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val responseCode = connection.responseCode
            val stream = if (responseCode in 200..299) connection.inputStream else connection.errorStream
            val response = stream.bufferedReader().use { it.readText() }
            val json = JSONObject(response)
            if (responseCode !in 200..299 || json.has("error")) {
                error(json.optString("error").ifBlank { "Ombi la seva halikufanikiwa ($responseCode)." })
            }
            json
        } finally { connection.disconnect() }
    }

private suspend fun checkTeacherUpdate(): JSONObject = withContext(Dispatchers.IO) {
    val url = URL("https://raw.githubusercontent.com/peramihomartin288-png/mwiseco-releases/main/releases.json")
    val connection = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 10000
        readTimeout = 15000
    }
    try {
        val code = connection.responseCode
        require(code in 200..299) { "Imeshindikana kusoma taarifa za updates ($code)." }
        val root = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
        root.getJSONObject("apps").getJSONObject("teacher")
    } finally { connection.disconnect() }
}
