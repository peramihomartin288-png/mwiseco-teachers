package tz.co.mwiseco.teachers

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

private val Navy = Color(0xFF09090B)
private val Green = Color(0xFF22C55E)
private val Page = Color(0xFF000000)
private val SurfaceDark = Color(0xFF09090B)
private val BorderDark = Color(0xFF27272A)
private val TextMain = Color(0xFFEDEDED)
private val TextMuted = Color(0xFFA1A1AA)
private val ErrorRed = Color(0xFFEF4444)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MwisecoTeacherApp() }
    }
}

@Composable
private fun MwisecoTeacherApp() {
    var token by remember { mutableStateOf<String?>(null) }
    var teacher by remember { mutableStateOf(JSONObject()) }
    var pin by remember { mutableStateOf("") }
    var page by remember { mutableStateOf("Dashibodi") }
    var menuExpanded by remember { mutableStateOf(false) }
    var dashboard by remember { mutableStateOf(JSONObject()) }
    var performance by remember { mutableStateOf(JSONObject()) }
    var performanceLoading by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var loginError by remember { mutableStateOf("") }
    var pageError by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var latestAppUpdate by remember { mutableStateOf<AppUpdate?>(null) }
    var updateDownloadBusy by remember { mutableStateOf(false) }
    var updateInstallMessage by remember { mutableStateOf("") }
    var remoteFeatures by remember { mutableStateOf(emptyList<RemoteTeacherFeature>()) }
    var featuresLoading by remember { mutableStateOf(false) }
    var featuresError by remember { mutableStateOf("") }
    var selectedRequest by remember { mutableStateOf<JSONObject?>(null) }
    var selectedStudentId by remember { mutableStateOf("") }
    var markValue by remember { mutableStateOf("") }
    var profileName by remember { mutableStateOf("") }
    var profileBio by remember { mutableStateOf("") }
    var profileImageData by remember { mutableStateOf<String?>(null) }
    var messages by remember { mutableStateOf(JSONArray()) }
    var messageDraft by remember { mutableStateOf("") }
    var loadingMessages by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    suspend fun refreshDashboard(activeToken: String) {
        try {
            val result = teacherApi(JSONObject().put("action", "dashboard"), activeToken)
            dashboard = result
            teacher = result.optJSONObject("teacher") ?: teacher
            profileName = teacher.optString("full_name")
            profileBio = teacher.optString("bio")
            pageError = ""
        } catch (e: Exception) {
            pageError = e.message ?: "Imeshindikana kupakia dashibodi."
            if (pageError.contains("Session imeisha", ignoreCase = true)) {
                token = null
                page = "Dashibodi"
            }
            // Keep a valid local session on temporary dashboard/network errors.
        }
    }

    suspend fun loadMessages(activeToken: String) {
        loadingMessages = true
        try {
            val result = teacherApi(JSONObject().put("action", "staff_messages"), activeToken)
            messages = result.optJSONArray("messages") ?: JSONArray()
        } catch (e: Exception) {
            pageError = e.message ?: "Imeshindikana kupakia ujumbe."
        } finally {
            loadingMessages = false
        }
    }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            scope.launch {
                try {
                    val encoded = withContext(Dispatchers.IO) {
                        val input = context.contentResolver.openInputStream(uri)
                            ?: error("Imeshindikana kusoma picha.")
                        val original = input.use { BitmapFactory.decodeStream(it) }
                            ?: error("Picha haijasomeka.")
                        val maxSide = 1200
                        val scale = minOf(1f, maxSide.toFloat() / maxOf(original.width, original.height))
                        val resized = if (scale < 1f) Bitmap.createScaledBitmap(
                            original, (original.width * scale).toInt(), (original.height * scale).toInt(), true
                        ) else original
                        val output = ByteArrayOutputStream()
                        resized.compress(Bitmap.CompressFormat.JPEG, 82, output)
                        "data:image/jpeg;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
                    }
                    profileImageData = encoded
                    notice = "Picha imechaguliwa. Bonyeza Hifadhi Wasifu ili kuituma."
                    pageError = ""
                } catch (e: Exception) {
                    pageError = e.message ?: "Imeshindikana kuchagua picha."
                }
            }
        }
    }

    LaunchedEffect(Unit) {
        remoteFeatures = loadCachedTeacherFeatures(context)
        latestAppUpdate = checkForAppUpdate(context)
    }

    LaunchedEffect(page, token) {
        val activeToken = token
        if (page == "Ujumbe" && activeToken != null) loadMessages(activeToken)
        if (page == "Teacher Performance" && activeToken != null) {
            performanceLoading = true
            try {
                performance = teacherApi(JSONObject().put("action", "teacher_performance"), activeToken)
                pageError = ""
            } catch (e: Exception) {
                pageError = e.message ?: "Imeshindikana kupakia tathmini ya utendaji."
            } finally {
                performanceLoading = false
            }
        }
    }

    MaterialTheme(colorScheme = darkColorScheme(
        primary = Green, secondary = Green, background = Page, surface = SurfaceDark,
        onBackground = TextMain, onSurface = TextMain
    )) {
        Surface(Modifier.fillMaxSize(), color = Page) {
            if (token == null) {
                LoginScreen(pin, { pin = it.filter(Char::isDigit).take(4) }, busy, loginError) {
                    if (pin.length != 4) {
                        loginError = "PIN lazima iwe na tarakimu nne."
                    } else if (BuildConfig.SUPABASE_URL.isBlank() || BuildConfig.SUPABASE_PUBLISHABLE_KEY.isBlank()) {
                        val missing = buildList {
                            if (BuildConfig.SUPABASE_URL.isBlank()) add("SUPABASE_URL")
                            if (BuildConfig.SUPABASE_PUBLISHABLE_KEY.isBlank()) add("SUPABASE_PUBLISHABLE_KEY")
                        }.joinToString(" na ")
                        loginError = "Mipangilio ya Supabase haijaingia kwenye APK: $missing."
                    } else {
                        scope.launch {
                            busy = true
                            loginError = ""
                            pageError = ""
                            try {
                                val result = teacherApi(JSONObject().put("action", "login").put("pin", pin))
                                val newToken = result.optString("token")
                                require(newToken.matches(Regex("[a-fA-F0-9]{64}"))) {
                                    "Jibu la seva halina token sahihi ya session."
                                }
                                token = newToken
                                teacher = result.optJSONObject("teacher") ?: JSONObject()
                                pin = ""
                                page = "Dashibodi"
                                refreshDashboard(newToken)
                            } catch (e: Exception) {
                                token = null
                                loginError = e.message ?: "Imeshindikana kuingia. Jaribu tena."
                            } finally { busy = false }
                        }
                    }
                }
            } else {
                Column(Modifier.fillMaxSize()) {
                    Row(
                        Modifier.fillMaxWidth().height(64.dp).background(Color(0xCC000000)).padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Box {
                            TextButton(onClick = { menuExpanded = true }) { Text("☰", color = TextMain, fontSize = 25.sp) }
                            DropdownMenu(expanded = menuExpanded, onDismissRequest = { menuExpanded = false }, modifier = Modifier.background(SurfaceDark)) {
                                listOf("Dashibodi", "Maombi", "Teacher Performance", "Taarifa", "Wasifu", "Ujumbe", "Vipya").forEach { item ->
                                    DropdownMenuItem(
                                        text = { Text(item, color = if (page == item) Green else TextMain) },
                                        onClick = { page = item; menuExpanded = false; pageError = ""; notice = "" }
                                    )
                                }
                                HorizontalDivider(color = BorderDark)
                                DropdownMenuItem(
                                    text = { Text("Toka kwenye mfumo", color = ErrorRed) },
                                    onClick = {
                                        menuExpanded = false
                                        val activeToken = token
                                        scope.launch {
                                            try { if (activeToken != null) teacherApi(JSONObject().put("action", "logout"), activeToken) } catch (_: Exception) {}
                                            token = null; dashboard = JSONObject(); teacher = JSONObject(); page = "Dashibodi"
                                            selectedRequest = null; messages = JSONArray(); loginError = ""; pageError = ""; notice = ""
                                        }
                                    }
                                )
                            }
                        }
                        Text("MWISECO TEACHERS", color = TextMain, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        RemoteAvatar(null, teacher.optString("image_url"), teacher.optString("full_name", "Mwalimu"), 40.dp)
                    }
                    Column(
                        Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        if (pageError.isNotBlank()) NoticeCard(pageError, true)
                        if (notice.isNotBlank()) NoticeCard(notice, false)
                        latestAppUpdate?.let { update ->
                            Panel {
                                Text("UPDATE MPYA INAPATIKANA", color = Green, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                Text("MWISECO Teachers v${update.versionName}", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                                Text("Kuna toleo jipya la app. Pakua na usakinishe ili kupata maboresho.", color = TextMuted, fontSize = 12.sp)
                                Button(
                                    enabled = !updateDownloadBusy,
                                    onClick = {
                                        scope.launch {
                                            updateDownloadBusy = true
                                            updateInstallMessage = ""
                                            try {
                                                updateInstallMessage = installTeacherAppUpdate(context, update)
                                            } catch (e: Exception) {
                                                updateInstallMessage = e.message ?: "Imeshindikana kuandaa update."
                                            } finally { updateDownloadBusy = false }
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    if (updateDownloadBusy) CircularProgressIndicator(Modifier.size(18.dp), color = Color.Black, strokeWidth = 2.dp)
                                    else Text("Pakua update v${update.versionName}")
                                }
                                if (updateInstallMessage.isNotBlank()) Text(updateInstallMessage, color = TextMuted, fontSize = 11.sp)
                                if (update.releaseNotesUrl.isNotBlank()) {
                                    TextButton(onClick = {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(update.releaseNotesUrl)))
                                    }) { Text("Maelezo ya toleo", color = Green) }
                                }
                            }
                        }
                        when (page) {
                            "Vipya" -> {
                                RemoteTeacherFeatures(remoteFeatures, featuresLoading, featuresError) { url ->
                                    try { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                                    catch (_: Exception) { featuresError = "Imeshindikana kufungua kiungo hiki." }
                                }
                                TextButton(enabled = !featuresLoading, onClick = {
                                    scope.launch {
                                        featuresLoading = true
                                        featuresError = ""
                                        try { remoteFeatures = fetchTeacherFeatures(context) }
                                        catch (e: Exception) { featuresError = e.message ?: "Imeshindikana kupata updates." }
                                        finally { featuresLoading = false }
                                    }
                                }) { Text(if (featuresLoading) "Inapakua..." else "Pakua vipengele vipya", color = Green) }
                            }
                            "Dashibodi" -> {
                                val requests = dashboard.optJSONArray("requests") ?: JSONArray()
                                val active = (0 until requests.length()).count { requests.optJSONObject(it)?.optJSONObject("progress")?.optString("status") != "completed" }
                                val completed = (0 until requests.length()).count { requests.optJSONObject(it)?.optJSONObject("progress")?.optString("status") == "completed" }
                                Text("Karibu, " + teacher.optString("full_name", "Mwalimu").substringBefore(" "), color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
                                Text(teacher.optString("subject", "Masomo yako") + " · " + teacher.optString("role", "Mwalimu"), color = TextMuted, fontSize = 13.sp)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    StatCard("Jumla ya maombi", requests.length().toString(), Modifier.weight(1f))
                                    StatCard("Yanayoendelea", active.toString(), Modifier.weight(1f))
                                    StatCard("Yaliyokamilika", completed.toString(), Modifier.weight(1f))
                                }
                                val next = (0 until requests.length()).mapNotNull { requests.optJSONObject(it) }
                                    .firstOrNull { it.optJSONObject("progress")?.optString("status") != "completed" }
                                if (next != null) {
                                    Panel {
                                        Text("KAZI INAYOFUATA", color = Green, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                        Text("Ingiza alama za ${next.optString("subject_name", "Somo")}", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                                        Text(next.optJSONObject("request")?.optString("title", "Matokeo") ?: "Matokeo", color = TextMuted)
                                        TextButton(onClick = { selectedRequest = next; page = "Maombi" }) { Text("Anza kuingiza alama") }
                                    }
                                }
                                Panel {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Text("Maombi ya hivi karibuni", color = TextMain, fontWeight = FontWeight.Bold)
                                        TextButton(onClick = { page = "Maombi" }) { Text("Ona yote") }
                                    }
                                    if (requests.length() == 0) Text("Hakuna maombi kwa sasa.", color = TextMuted)
                                    else (0 until minOf(3, requests.length())).forEach { i ->
                                        val item = requests.optJSONObject(i) ?: JSONObject()
                                        RequestSummary(item) { selectedRequest = item; page = "Maombi" }
                                    }
                                }
                                Button(
                                    onClick = { scope.launch { busy = true; token?.let { refreshDashboard(it) }; busy = false } },
                                    enabled = !busy, modifier = Modifier.fillMaxWidth()
                                ) { Icon(Icons.Default.Refresh, null); Spacer(Modifier.width(8.dp)); Text(if (busy) "Inapakia…" else "Sasisha dashibodi") }
                            }
                            "Maombi" -> {
                                val requests = dashboard.optJSONArray("requests") ?: JSONArray()
                                Text("Maombi ya Matokeo", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                                Text("Chagua kazi uliyopewa ili kuona orodha ya wanafunzi na kuingiza alama.", color = TextMuted, fontSize = 13.sp)
                                Panel {
                                    Text("Orodha ya kazi · ${requests.length()}", color = TextMain, fontWeight = FontWeight.Bold)
                                    if (requests.length() == 0) Text("Hakuna ombi ulilopewa kwa sasa.", color = TextMuted)
                                    else (0 until requests.length()).forEach { i ->
                                        val item = requests.optJSONObject(i) ?: JSONObject()
                                        RequestSummary(item) { selectedRequest = item; selectedStudentId = ""; markValue = ""; notice = ""; pageError = "" }
                                    }
                                }
                                selectedRequest?.let { item ->
                                    Panel {
                                        Text("Kuingiza alama: ${item.optString("subject_name", "Somo")}", color = TextMain, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                                        Text(item.optJSONObject("request")?.optString("title", "Matokeo") ?: "Matokeo", color = TextMuted, fontSize = 12.sp)
                                        val students = item.optJSONArray("students") ?: JSONArray()
                                        Text("Chagua mwanafunzi kwenye orodha", color = TextMain, fontWeight = FontWeight.SemiBold)
                                        if (students.length() == 0) {
                                            Text("Orodha ya wanafunzi haijapokelewa kwa ombi hili. Hifadhi ya alama inahitaji mwanafunzi aliye kwenye roster ya ombi.", color = TextMuted, fontSize = 13.sp)
                                        } else {
                                            (0 until students.length()).forEach { idx ->
                                                val student = students.optJSONObject(idx) ?: JSONObject()
                                                val sid = student.optString("student_id")
                                                val label = student.optString("student_number") + " · " + student.optString("student_name")
                                                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                                    RadioButton(selected = selectedStudentId == sid, onClick = { selectedStudentId = sid })
                                                    Text(label, color = TextMain, fontSize = 13.sp)
                                                    Spacer(Modifier.weight(1f))
                                                    Text(student.opt("mark")?.toString()?.takeUnless { it == "null" } ?: "—", color = TextMuted, fontSize = 12.sp)
                                                }
                                            }
                                            OutlinedTextField(
                                                value = markValue, onValueChange = { markValue = it.filter { c -> c.isDigit() || c == '.' }.take(6) },
                                                label = { Text("Alama (0–100)") }, singleLine = true,
                                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                                modifier = Modifier.fillMaxWidth()
                                            )
                                            Button(
                                                enabled = !busy && selectedStudentId.isNotBlank() && markValue.toDoubleOrNull()?.let { it in 0.0..100.0 } == true,
                                                onClick = {
                                                    val activeToken = token ?: return@Button
                                                    scope.launch {
                                                        busy = true; notice = ""; pageError = ""
                                                        try {
                                                            val entry = JSONObject().put("requestSubjectId", item.optString("id"))
                                                                .put("studentId", selectedStudentId).put("marks", markValue.toDouble())
                                                            teacherApi(JSONObject().put("action", "save_mark").put("entry", entry), activeToken)
                                                            notice = "Alama zimehifadhiwa kikamilifu kama rasimu."
                                                            markValue = ""; selectedStudentId = ""
                                                            refreshDashboard(activeToken)
                                                            selectedRequest = (dashboard.optJSONArray("requests") ?: JSONArray()).let { arr ->
                                                                (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }.firstOrNull { it.optString("id") == item.optString("id") }
                                                            }
                                                        } catch (e: Exception) { pageError = e.message ?: "Imeshindikana kuhifadhi alama." }
                                                        finally { busy = false }
                                                    }
                                                }, modifier = Modifier.fillMaxWidth()
                                            ) { Text(if (busy) "Inahifadhi…" else "Hifadhi alama") }
                                        }
                                        Text("Alama huhifadhiwa kama rasimu (staging) na zitathibitishwa na Mkuu wa Shule kabla ya kuchapishwa.", color = TextMuted, fontSize = 11.sp)
                                        OutlinedButton(
                                            enabled = !busy,
                                            onClick = {
                                                val activeToken = token ?: return@OutlinedButton
                                                scope.launch {
                                                    busy = true; notice = ""; pageError = ""
                                                    try {
                                                        teacherApi(JSONObject().put("action", "complete_subject").put("requestSubjectId", item.optString("id")), activeToken)
                                                        notice = "Somo limekamilishwa na taarifa imetumwa kwa Mkuu wa Shule."
                                                        refreshDashboard(activeToken)
                                                        selectedRequest = null
                                                    } catch (e: Exception) { pageError = e.message ?: "Imeshindikana kukamilisha somo." }
                                                    finally { busy = false }
                                                }
                                            }, modifier = Modifier.fillMaxWidth()
                                        ) { Text("Maliza somo") }
                                        TextButton(onClick = { selectedRequest = null }) { Text("Funga") }
                                    }
                                }
                            }
                            "Teacher Performance" -> {
                                val metrics = performance.optJSONObject("metrics") ?: JSONObject()
                                val tasks = performance.optJSONArray("tasks") ?: JSONArray()
                                Text("Teacher Performance", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
                                Text("Muhtasari wa majukumu na uwasilishaji wa matokeo yako.", color = TextMuted, fontSize = 13.sp)
                                if (performanceLoading) {
                                    Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                                        CircularProgressIndicator(color = Green)
                                    }
                                } else {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            StatCard("Majukumu", metrics.optInt("tasks", 0).toString(), Modifier.weight(1f))
                                            StatCard("Yaliyokamilika", metrics.optInt("completed", 0).toString(), Modifier.weight(1f))
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            StatCard("Yanayosubiri", metrics.optInt("pending", 0).toString(), Modifier.weight(1f))
                                            StatCard("Yaliyochelewa", metrics.optInt("late", 0).toString(), Modifier.weight(1f))
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            StatCard("Kukamilisha kazi", "${metrics.optInt("completionRate", 0)}%", Modifier.weight(1f))
                                            StatCard("Alama zilizoingizwa", "${metrics.optInt("marksCompletionRate", 0)}%", Modifier.weight(1f))
                                        }
                                    }
                                    Panel {
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                            Text("Historia ya Majukumu", color = TextMain, fontWeight = FontWeight.Bold)
                                            Text(tasks.length().toString(), color = TextMuted, fontSize = 12.sp)
                                        }
                                        if (tasks.length() == 0) {
                                            Text("Hakuna takwimu za kazi zilizopatikana bado.", color = TextMuted, fontSize = 13.sp)
                                        } else {
                                            (0 until tasks.length()).forEach { index ->
                                                val task = tasks.optJSONObject(index) ?: JSONObject()
                                                val percent = task.optInt("percent", 0).coerceIn(0, 100)
                                                Text(task.optString("subject", "Somo") + " · " + task.optString("title", "Matokeo"), color = TextMain, fontWeight = FontWeight.SemiBold)
                                                Text(listOf(task.optString("examType"), task.optString("form"), task.optString("year")).filter { it.isNotBlank() }.joinToString(" · "), color = TextMuted, fontSize = 11.sp)
                                                Text("${task.optInt("entered", 0)}/${task.optInt("total", 0)} wanafunzi · $percent% · " + when {
                                                    task.optString("status") == "completed" -> "Imekamilika"
                                                    task.optBoolean("late") -> "Imechelewa"
                                                    else -> "Inaendelea"
                                                }, color = TextMuted, fontSize = 11.sp)
                                                LinearProgressIndicator(progress = { percent / 100f }, modifier = Modifier.fillMaxWidth(), color = Green, trackColor = BorderDark)
                                                if (index < tasks.length() - 1) HorizontalDivider(color = BorderDark)
                                            }
                                        }
                                    }
                                }
                                OutlinedButton(
                                    enabled = !performanceLoading,
                                    onClick = {
                                        val activeToken = token ?: return@OutlinedButton
                                        scope.launch {
                                            performanceLoading = true
                                            try {
                                                performance = teacherApi(JSONObject().put("action", "teacher_performance"), activeToken)
                                                pageError = ""
                                            } catch (e: Exception) {
                                                pageError = e.message ?: "Imeshindikana kusasisha tathmini."
                                            } finally { performanceLoading = false }
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) { Icon(Icons.Default.Refresh, null); Spacer(Modifier.width(8.dp)); Text("Sasisha tathmini") }
                            }
                            "Taarifa" -> {
                                val notifications = dashboard.optJSONArray("notifications") ?: JSONArray()
                                Text("Taarifa", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                                Panel {
                                    Text("Taarifa zako · ${notifications.length()}", color = TextMain, fontWeight = FontWeight.Bold)
                                    if (notifications.length() == 0) Text("Hakuna taarifa mpya kwa sasa.", color = TextMuted)
                                    else (0 until notifications.length()).forEach { i ->
                                        val item = notifications.optJSONObject(i) ?: JSONObject()
                                        Panel {
                                            Text(item.optString("title", "Taarifa"), color = TextMain, fontWeight = FontWeight.SemiBold)
                                            Text(item.optString("message"), color = TextMuted, fontSize = 13.sp)
                                            Text(item.optString("created_at"), color = TextMuted, fontSize = 10.sp)
                                            if ((item.opt("read_at") == null || item.isNull("read_at")) && item.optString("event_type").isNotBlank()) {
                                                TextButton(onClick = {
                                                    val activeToken = token ?: return@TextButton
                                                    scope.launch {
                                                        try {
                                                            teacherApi(JSONObject().put("action", "read_staff_notification").put("notificationId", item.optString("id")), activeToken)
                                                            refreshDashboard(activeToken)
                                                        } catch (e: Exception) { pageError = e.message ?: "Imeshindikana kusasisha taarifa." }
                                                    }
                                                }) { Text("Weka kuwa imesomwa") }
                                            } else Text("Imesomwa", color = Green, fontSize = 11.sp)
                                        }
                                    }
                                }
                                OutlinedButton(onClick = { scope.launch { token?.let { refreshDashboard(it) } } }, modifier = Modifier.fillMaxWidth()) { Text("Sasisha taarifa") }
                            }
                            "Wasifu" -> {
                                Text("Wasifu Wangu", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                                Panel {
                                    RemoteAvatar(profileImageData, teacher.optString("image_url"), profileName.ifBlank { teacher.optString("full_name", "M") })
                                    OutlinedTextField(value = profileName, onValueChange = { profileName = it }, label = { Text("Jina kamili") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(value = teacher.optString("role", "Mwalimu"), onValueChange = {}, readOnly = true, label = { Text("Cheo / Wajibu") }, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(value = teacher.optString("subject", "—"), onValueChange = {}, readOnly = true, label = { Text("Somo / Idara") }, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(value = profileBio, onValueChange = { profileBio = it }, label = { Text("Maelezo mafupi (Bio)") }, minLines = 3, modifier = Modifier.fillMaxWidth())
                                    OutlinedButton(onClick = { imagePicker.launch("image/*") }, modifier = Modifier.fillMaxWidth()) { Text("Chagua picha ya wasifu") }
                                    Button(
                                        enabled = !busy && profileName.isNotBlank(),
                                        onClick = {
                                            val activeToken = token ?: return@Button
                                            scope.launch {
                                                busy = true; pageError = ""; notice = ""
                                                try {
                                                    val body = JSONObject().put("action", "update_profile")
                                                        .put("fullName", profileName.trim()).put("bio", profileBio.trim())
                                                    profileImageData?.let { body.put("imageBase64", it) }
                                                    val result = teacherApi(body, activeToken)
                                                    teacher = result.optJSONObject("teacher") ?: teacher
                                                    profileImageData = null
                                                    notice = "Wasifu umehifadhiwa."
                                                    refreshDashboard(activeToken)
                                                } catch (e: Exception) { pageError = e.message ?: "Imeshindikana kuhifadhi wasifu." }
                                                finally { busy = false }
                                            }
                                        }, modifier = Modifier.fillMaxWidth()
                                    ) { Text(if (busy) "Inahifadhi…" else "Hifadhi wasifu") }
                                }
                            }
                            "Ujumbe" -> {
                                Text("Ujumbe kwa Katibu", color = TextMain, fontSize = 24.sp, fontWeight = FontWeight.Bold)
                                Panel {
                                    if (loadingMessages) CircularProgressIndicator()
                                    if (messages.length() == 0 && !loadingMessages) Text("Bado hakuna ujumbe kwenye mazungumzo haya.", color = TextMuted)
                                    (0 until messages.length()).forEach { i ->
                                        val item = messages.optJSONObject(i) ?: JSONObject()
                                        val mine = item.optString("sender_type") == "teacher"
                                        Panel {
                                            Text(if (mine) "Wewe" else "Katibu", color = if (mine) Green else TextMain, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                            Text(item.optString("body"), color = TextMain)
                                            Text(item.optString("created_at"), color = TextMuted, fontSize = 10.sp)
                                        }
                                    }
                                    OutlinedTextField(value = messageDraft, onValueChange = { messageDraft = it.take(4000) }, label = { Text("Andika ujumbe") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                                    Button(
                                        enabled = !busy && messageDraft.isNotBlank(),
                                        onClick = {
                                            val activeToken = token ?: return@Button
                                            scope.launch {
                                                busy = true; pageError = ""; notice = ""
                                                try {
                                                    teacherApi(JSONObject().put("action", "send_staff_message").put("message", messageDraft.trim()), activeToken)
                                                    messageDraft = ""; notice = "Ujumbe umetumwa kwa Katibu."
                                                    loadMessages(activeToken)
                                                } catch (e: Exception) { pageError = e.message ?: "Imeshindikana kutuma ujumbe." }
                                                finally { busy = false }
                                            }
                                        }, modifier = Modifier.fillMaxWidth()
                                    ) { Text(if (busy) "Inatuma…" else "Tuma ujumbe") }
                                }
                            }
                        }
                    }

                    Row(
                        Modifier.fillMaxWidth().background(SurfaceDark).padding(horizontal = 12.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically
                    ) {
                        TextButton(onClick = {
                            val activeToken = token
                            scope.launch {
                                try { if (activeToken != null) teacherApi(JSONObject().put("action", "logout"), activeToken) } catch (_: Exception) {}
                                token = null; dashboard = JSONObject(); teacher = JSONObject(); page = "Dashibodi"
                                selectedRequest = null; messages = JSONArray()
                                loginError = ""; pageError = ""; notice = ""
                            }
                        }) { Icon(Icons.Default.Logout, null, tint = ErrorRed); Text("Toka", color = ErrorRed) }
                    }
                }
            }
        }
    }
}

@Composable
private fun LoginScreen(pin: String, onPinChange: (String) -> Unit, busy: Boolean, message: String, onLogin: () -> Unit) {
    Box(Modifier.fillMaxSize().background(Page), contentAlignment = Alignment.Center) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Card(
                modifier = Modifier.fillMaxWidth().widthIn(max = 400.dp),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xE609090B)),
                border = androidx.compose.foundation.BorderStroke(1.dp, BorderDark)
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(32.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Image(MwisecoLogo(), null, Modifier.size(120.dp), contentScale = ContentScale.Fit)
                    Text("MWISECO Teachers", fontSize = 24.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                    Text("Weka PIN yako ili kuingia kwenye mfumo.", color = TextMuted, fontSize = 13.sp)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = pin, onValueChange = onPinChange, label = { Text("PIN ya mwalimu") },
                        placeholder = { Text("Weka PIN yako") }, singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(onClick = onLogin, enabled = !busy && pin.length == 4, modifier = Modifier.fillMaxWidth().height(48.dp)) {
                        if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.Black, strokeWidth = 2.dp)
                        else Text("Ingia kwenye mfumo")
                    }
                    if (message.isNotBlank()) Text(message, color = ErrorRed, fontSize = 13.sp)
                }
            }
            Spacer(Modifier.height(16.dp))
            Text("Toleo la Android • " + BuildConfig.VERSION_NAME, color = TextMuted, fontSize = 12.sp)
        }
    }
}
@Composable
private fun Panel(content: @Composable ColumnScope.() -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = SurfaceDark),
        border = androidx.compose.foundation.BorderStroke(1.dp, BorderDark)
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
    }
}

@Composable
private fun StatCard(title: String, value: String, modifier: Modifier = Modifier) {
    Card(modifier, colors = CardDefaults.cardColors(containerColor = SurfaceDark), border = androidx.compose.foundation.BorderStroke(1.dp, BorderDark)) {
        Column(Modifier.padding(12.dp)) {
            Text(title, color = TextMuted, fontSize = 10.sp)
            Text(value, color = Green, fontSize = 25.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun RequestSummary(item: JSONObject, onClick: () -> Unit) {
    val progress = item.optJSONObject("progress")
    val request = item.optJSONObject("request")
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(item.optString("subject_name", "Somo"), color = TextMain, fontWeight = FontWeight.SemiBold)
            Text((request?.optString("title") ?: "Matokeo") + " · Kidato cha " + (request?.optString("form") ?: "—"), color = TextMuted, fontSize = 11.sp)
            Text("${progress?.optInt("students_entered", 0) ?: 0} / ${progress?.optInt("students_total", 0) ?: 0} wamejazwa", color = TextMuted, fontSize = 11.sp)
        }
        TextButton(onClick = onClick) { Text("Fungua", color = Green) }
    }
    HorizontalDivider(color = BorderDark)
}

@Composable
private fun NoticeCard(text: String, isError: Boolean) {
    Card(colors = CardDefaults.cardColors(containerColor = if (isError) Color(0xFF351515) else Color(0xFF102B1A))) {
        Text(text, Modifier.padding(12.dp), color = if (isError) Color(0xFFFF8A80) else Green, fontSize = 12.sp)
    }
}

@Composable
private fun RemoteAvatar(localData: String?, remoteUrl: String, name: String, size: androidx.compose.ui.unit.Dp = 88.dp) {
    var bitmap by remember(localData, remoteUrl) { mutableStateOf<androidx.compose.ui.graphics.ImageBitmap?>(null) }
    LaunchedEffect(localData, remoteUrl) {
        bitmap = withContext(Dispatchers.IO) {
            try {
                when {
                    !localData.isNullOrBlank() && localData.startsWith("data:image") -> {
                        val bytes = Base64.decode(localData.substringAfter(","), Base64.DEFAULT)
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                    }
                    remoteUrl.startsWith("https://") -> URL(remoteUrl).openStream().use {
                        BitmapFactory.decodeStream(it)?.asImageBitmap()
                    }
                    else -> null
                }
            } catch (_: Exception) { null }
        }
    }
    if (bitmap != null) {
        Image(bitmap!!, "Picha ya wasifu", Modifier.size(size).clip(CircleShape), contentScale = ContentScale.Crop)
    } else {
        Box(Modifier.size(size).clip(CircleShape).background(Green), contentAlignment = Alignment.Center) {
            Text(name.firstOrNull()?.uppercase() ?: "M", color = Color.Black, fontSize = if (size < 60.dp) 17.sp else 34.sp, fontWeight = FontWeight.Bold)
        }
    }
}

private suspend fun teacherApi(payload: JSONObject, session: String? = null): JSONObject =
    withContext(Dispatchers.IO) {
        val base = BuildConfig.SUPABASE_URL.trimEnd('/')
        require(base.startsWith("https://")) { "Supabase URL lazima ianze na https://." }
        val connection = (URL("$base/functions/v1/teacher-api").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 20000
            readTimeout = 30000
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("apikey", BuildConfig.SUPABASE_PUBLISHABLE_KEY)
            setRequestProperty("Authorization", "Bearer ${BuildConfig.SUPABASE_PUBLISHABLE_KEY}")
            if (!session.isNullOrBlank()) setRequestProperty("x-teacher-session", session)
        }
        try {
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val responseCode = connection.responseCode
            val stream = if (responseCode in 200..299) connection.inputStream else connection.errorStream
            val response = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = try { JSONObject(response) } catch (_: Exception) {
                JSONObject().put("error", "Seva imerudisha jibu lisilotarajiwa ($responseCode).")
            }
            if (responseCode !in 200..299 || json.has("error")) {
                error(json.optString("error").ifBlank { "Ombi la seva halikufanikiwa ($responseCode)." })
            }
            json
        } finally { connection.disconnect() }
    }
