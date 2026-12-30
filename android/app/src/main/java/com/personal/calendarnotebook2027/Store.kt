package com.personal.calendarnotebook2027

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.time.Instant
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.TimeUnit

data class EventItem(
    val id: String = UUID.randomUUID().toString(),
    val date: String,
    val title: String,
    val allDay: Boolean = false,
    val start: String = "09:00",
    val end: String = "10:00",
    val notes: String = "",
    val reminderMin: Int? = 15,
    val updatedAt: String = nowIso(),
    val deletedAt: String? = null,
    val dirty: Boolean = true
)

data class PageItem(
    val id: String = UUID.randomUUID().toString(),
    val title: String,
    val content: String = "",
    val updatedAt: String = nowIso(),
    val deletedAt: String? = null,
    val dirty: Boolean = true
)

data class DayNoteItem(
    val id: String = UUID.randomUUID().toString(),
    val date: String,
    val content: String,
    val updatedAt: String = nowIso(),
    val deletedAt: String? = null,
    val dirty: Boolean = true
)

data class WeekNoteItem(
    val id: String = UUID.randomUUID().toString(),
    val weekKey: String,
    val content: String,
    val updatedAt: String = nowIso(),
    val deletedAt: String? = null,
    val dirty: Boolean = true
)

data class MemberItem(val userId: String, val role: String, val displayName: String)

data class InviteItem(
    val inviteId: String,
    val code: String,
    val expiresAt: String,
    val usedAt: String?,
    val revokedAt: String?
)

data class RecycleEntry(
    val kind: String,
    val id: String,
    val title: String,
    val detail: String,
    val deletedAt: String
)

data class HolidayItem(val date: String, val name: String, val type: String)
data class LunarItem(val lunar: String, val lunarMonth: String, val lunarDay: String, val jieQi: String, val festivals: List<String>)
data class UpdateCheckResult(val hasUpdate: Boolean, val message: String, val url: String?)

internal fun compareVersions(a: String, b: String): Int {
    fun parts(v: String) = v.trim().trimStart('v', 'V').split('.', '-', '+').mapNotNull { it.toIntOrNull() }
    val pa = parts(a); val pb = parts(b)
    val n = maxOf(pa.size, pb.size)
    for (i in 0 until n) {
        val x = pa.getOrElse(i) { 0 }; val y = pb.getOrElse(i) { 0 }
        if (x != y) return if (x > y) 1 else -1
    }
    return 0
}

private val SYNCED_SETTING_KEYS = listOf("theme", "weekStart", "showFestivals", "showLunar", "showJieQi", "language")

fun nowIso(): String {
    val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
    f.timeZone = TimeZone.getTimeZone("UTC")
    return f.format(Date())
}

internal fun JSONObject.str(name: String): String = if (isNull(name)) "" else optString(name, "")

internal fun JSONObject.nullableStr(name: String): String? = if (isNull(name)) null else optString(name, "")

private data class MembershipLookup(
    val ok: Boolean,
    val workspaceId: String = "",
    val workspaceName: String = "",
    val error: String? = null
)

class AppStore(context: Context) {
    val app: Context = context.applicationContext
    private val prefs = app.getSharedPreferences("calendar_notebook", Context.MODE_PRIVATE)
    private val db = AppDatabase.get(app)
    private val dao = db.dao()

    var events by mutableStateOf<List<EventItem>>(emptyList()); private set
    var pages by mutableStateOf<List<PageItem>>(emptyList()); private set
    var dayNotes by mutableStateOf<List<DayNoteItem>>(emptyList()); private set
    var weekNotes by mutableStateOf<List<WeekNoteItem>>(emptyList()); private set

    var email by mutableStateOf(prefs.getString("email", "") ?: ""); private set
    var accessToken by mutableStateOf(prefs.getString("access_token", "") ?: ""); private set
    var refreshToken by mutableStateOf(prefs.getString("refresh_token", "") ?: ""); private set
    var userId by mutableStateOf(prefs.getString("user_id", "") ?: ""); private set
    var workspaceId by mutableStateOf(prefs.getString("workspace_id", "") ?: ""); private set
    var workspaceName by mutableStateOf(prefs.getString("workspace_name", "") ?: ""); private set
    var lastSync by mutableStateOf(prefs.getString("last_sync", "") ?: ""); private set
    var syncBusy by mutableStateOf(false); private set
    var syncMessage by mutableStateOf(""); private set
    var noticeMessage by mutableStateOf(""); private set
    var members by mutableStateOf<List<MemberItem>>(emptyList()); private set
    var invites by mutableStateOf<List<InviteItem>>(emptyList()); private set
    var darkTheme by mutableStateOf(prefs.getBoolean("dark_theme", false)); private set
    var weekStart by mutableStateOf(prefs.getInt("week_start", 1)); private set
    var showFestivals by mutableStateOf(prefs.getBoolean("show_festivals", true)); private set
    var showLunar by mutableStateOf(prefs.getBoolean("show_lunar", true)); private set
    var showJieQi by mutableStateOf(prefs.getBoolean("show_jieqi", true)); private set
    var language by mutableStateOf(prefs.getString("language", "zh") ?: "zh"); private set
    var holidays by mutableStateOf<Map<String, HolidayItem>>(emptyMap()); private set
    var lunarByDate by mutableStateOf<Map<String, LunarItem>>(emptyMap()); private set
    private val pendingSettings: MutableSet<String> = (prefs.getStringSet("pending_settings", emptySet()) ?: emptySet()).toMutableSet()
    private var holidaysJson: String = prefs.getString("holidays_json", "") ?: ""
    private var holidaysDirty: Boolean = prefs.getBoolean("holidays_dirty", false)

    val isSignedIn: Boolean get() = accessToken.isNotBlank()
    val configured: Boolean get() = BuildConfig.SUPABASE_URL.isNotBlank() && BuildConfig.SUPABASE_KEY.isNotBlank()
    val isOwner: Boolean get() = members.any { it.userId == userId && it.role == "owner" }

    init { loadLocal(); loadHolidays(); loadLunar() }

    fun setNotice(text: String) { noticeMessage = text }
    fun clearNotice() { noticeMessage = "" }

    suspend fun checkUpdate(): UpdateCheckResult = withContext(Dispatchers.IO) {
        val urls = listOf(
            "https://api.github.com/repos/quanshengmeng-wq/calendar-notebook-2027/releases/latest",
            "https://gitee.com/api/v5/repos/jonasmeng/calendar-notebook-2027/releases/latest"
        )
        var result = UpdateCheckResult(false, "检查更新失败：无法访问更新源（网络不可用或仓库尚未发布 Release）。", null)
        for (u in urls) {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(u).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8000
                    readTimeout = 8000
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("User-Agent", "CalendarNotebook2027-Android/${BuildConfig.VERSION_NAME}")
                }
                val code = conn.responseCode
                if (code != 200) continue
                val text = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                val o = JSONObject(text)
                val tag = o.optString("tag_name").trim().removePrefix("v").removePrefix("V")
                if (tag.isBlank()) continue
                val html = o.optString("html_url").ifBlank { null }
                result = if (compareVersions(tag, BuildConfig.VERSION_NAME) > 0) {
                    UpdateCheckResult(true, "发现新版本 $tag（当前 ${BuildConfig.VERSION_NAME}）", html)
                } else {
                    UpdateCheckResult(false, "已是最新版本（当前 ${BuildConfig.VERSION_NAME}，最新 $tag）", null)
                }
                break
            } catch (_: Exception) {
            } finally {
                conn?.disconnect()
            }
        }
        result
    }

    private fun savePendingSettings() { prefs.edit().putStringSet("pending_settings", pendingSettings.toSet()).apply() }

    fun toggleTheme() { setTheme(if (darkTheme) "light" else "dark") }

    fun setTheme(themeName: String) {
        darkTheme = themeName == "dark"
        prefs.edit().putBoolean("dark_theme", darkTheme).apply()
        pendingSettings.add("theme"); savePendingSettings()
    }

    fun updateWeekStart(value: Int) {
        if (value != 0 && value != 1) return
        weekStart = value
        prefs.edit().putInt("week_start", value).apply()
        pendingSettings.add("weekStart"); savePendingSettings()
    }

    fun updateShowFestivals(value: Boolean) {
        showFestivals = value
        prefs.edit().putBoolean("show_festivals", value).apply()
        pendingSettings.add("showFestivals"); savePendingSettings()
    }

    fun updateShowLunar(value: Boolean) {
        showLunar = value
        prefs.edit().putBoolean("show_lunar", value).apply()
        pendingSettings.add("showLunar"); savePendingSettings()
    }

    fun updateShowJieQi(value: Boolean) {
        showJieQi = value
        prefs.edit().putBoolean("show_jieqi", value).apply()
        pendingSettings.add("showJieQi"); savePendingSettings()
    }

    fun updateLanguage(value: String) {
        val v = if (value == "en") "en" else "zh"
        language = v
        prefs.edit().putString("language", v).apply()
        pendingSettings.add("language"); savePendingSettings()
    }

    private fun localSettingValue(key: String): String = when (key) {
        "theme" -> if (darkTheme) "dark" else "light"
        "weekStart" -> weekStart.toString()
        "showFestivals" -> showFestivals.toString()
        "showLunar" -> showLunar.toString()
        "showJieQi" -> showJieQi.toString()
        "language" -> language
        else -> ""
    }

    private fun applyRemoteSetting(key: String, value: String) {
        when (key) {
            "theme" -> {
                darkTheme = value == "dark"
                prefs.edit().putBoolean("dark_theme", darkTheme).apply()
            }
            "weekStart" -> {
                val v = value.toIntOrNull()
                if (v == 0 || v == 1) { weekStart = v; prefs.edit().putInt("week_start", v).apply() }
            }
            "showFestivals" -> {
                val v = value.equals("true", ignoreCase = true)
                showFestivals = v; prefs.edit().putBoolean("show_festivals", v).apply()
            }
            "showLunar" -> {
                val v = value.equals("true", ignoreCase = true)
                showLunar = v; prefs.edit().putBoolean("show_lunar", v).apply()
            }
            "showJieQi" -> {
                val v = value.equals("true", ignoreCase = true)
                showJieQi = v; prefs.edit().putBoolean("show_jieqi", v).apply()
            }
            "language" -> {
                val v = if (value == "en") "en" else "zh"
                language = v; prefs.edit().putString("language", v).apply()
            }
        }
    }

    private fun loadLunar() {
        try {
            val text = app.assets.open("lunar-2027.json").bufferedReader(Charsets.UTF_8).use { it.readText() }
            val root = JSONObject(text)
            val map = mutableMapOf<String, LunarItem>()
            val keys = root.keys()
            while (keys.hasNext()) {
                val date = keys.next()
                val o = root.optJSONObject(date) ?: continue
                val festivals = mutableListOf<String>()
                val arr = o.optJSONArray("festivals")
                if (arr != null) for (i in 0 until arr.length()) festivals.add(arr.optString(i))
                map[date] = LunarItem(
                    lunar = o.str("lunar"),
                    lunarMonth = o.str("lunarMonth"),
                    lunarDay = o.str("lunarDay"),
                    jieQi = o.str("jieQi"),
                    festivals = festivals
                )
            }
            lunarByDate = map
        } catch (_: Exception) { }
    }

    private fun loadHolidays() {
        var text = holidaysJson
        if (text.isBlank()) {
            text = try { app.assets.open("holidays-2027.json").bufferedReader(Charsets.UTF_8).use { it.readText() } } catch (_: Exception) { "" }
        }
        applyHolidaysText(text)
    }

    private fun applyHolidaysText(text: String) {
        if (text.isBlank()) return
        try {
            val root = JSONObject(text)
            val arr = root.optJSONArray("holidays") ?: JSONArray()
            val map = mutableMapOf<String, HolidayItem>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val date = o.str("date")
                if (date.isNotBlank()) map[date] = HolidayItem(date, o.str("name"), o.str("type"))
            }
            holidays = map
            holidaysJson = text
            prefs.edit().putString("holidays_json", text).apply()
        } catch (_: Exception) { }
    }

    // ---------- Local persistence ----------
    private fun loadLocal() {
        val hasLegacyJson = prefs.contains("events") || prefs.contains("pages") ||
            prefs.contains("day_notes") || prefs.contains("week_notes")
        val eRows = runBlocking(Dispatchers.IO) { dao.getEvents() }
        val pRows = runBlocking(Dispatchers.IO) { dao.getPages() }
        val dRows = runBlocking(Dispatchers.IO) { dao.getDayNotes() }
        val wRows = runBlocking(Dispatchers.IO) { dao.getWeekNotes() }
        val roomHasData = eRows.isNotEmpty() || pRows.isNotEmpty() || dRows.isNotEmpty() || wRows.isNotEmpty()
        if (!roomHasData && hasLegacyJson) {
            // One-time migration from the pre-1.5 SharedPreferences JSON storage.
            events = LegacyLocalParser.parseEvents(prefs.getString("events", "[]"))
            pages = LegacyLocalParser.parsePages(prefs.getString("pages", "[]"))
            dayNotes = LegacyLocalParser.parseDayNotes(prefs.getString("day_notes", "[]"))
            weekNotes = LegacyLocalParser.parseWeekNotes(prefs.getString("week_notes", "[]"))
        } else {
            events = eRows.map { e ->
                EventItem(e.id, e.date, e.title, e.allDay, e.start, e.end, e.notes, e.reminderMin, e.updatedAt, e.deletedAt, e.dirty)
            }
            pages = pRows.map { p -> PageItem(p.id, p.title, p.content, p.updatedAt, p.deletedAt, p.dirty) }
            dayNotes = dRows.map { d -> DayNoteItem(d.id, d.date, d.content, d.updatedAt, d.deletedAt, d.dirty) }
            weekNotes = wRows.map { w -> WeekNoteItem(w.id, w.weekKey, w.content, w.updatedAt, w.deletedAt, w.dirty) }
        }
        purgeExpiredLocal()
        saveLocal()
        if (hasLegacyJson) {
            prefs.edit().remove("events").remove("pages").remove("day_notes").remove("week_notes").apply()
        }
    }

    private fun isExpiredTombstone(deletedAt: String?): Boolean {
        if (deletedAt.isNullOrBlank()) return false
        return try {
            val ms = Instant.parse(deletedAt.trim().replace("+00:00", "Z")).toEpochMilli()
            ms < System.currentTimeMillis() - 30L * 24 * 3600 * 1000
        } catch (_: Exception) { false }
    }

    private fun purgeExpiredLocal() {
        val e = events.filterNot { isExpiredTombstone(it.deletedAt) }
        val p = pages.filterNot { isExpiredTombstone(it.deletedAt) }
        val d = dayNotes.filterNot { isExpiredTombstone(it.deletedAt) }
        val w = weekNotes.filterNot { isExpiredTombstone(it.deletedAt) }
        if (e.size != events.size) events = e
        if (p.size != pages.size) pages = p
        if (d.size != dayNotes.size) dayNotes = d
        if (w.size != weekNotes.size) weekNotes = w
    }

    private fun saveLocal() {
        val eRows = events.map { e ->
            EventEntity(e.id, e.date, e.title, e.allDay, e.start, e.end, e.notes, e.reminderMin, e.updatedAt, e.deletedAt, e.dirty)
        }
        val pRows = pages.map { p -> PageEntity(p.id, p.title, p.content, p.updatedAt, p.deletedAt, p.dirty) }
        val dRows = dayNotes.map { d -> DayNoteEntity(d.id, d.date, d.content, d.updatedAt, d.deletedAt, d.dirty) }
        val wRows = weekNotes.map { w -> WeekNoteEntity(w.id, w.weekKey, w.content, w.updatedAt, w.deletedAt, w.dirty) }
        runBlocking(Dispatchers.IO) { dao.replaceLocal(eRows, pRows, dRows, wRows) }
    }

    private fun saveAuth() {
        prefs.edit().putString("email", email).putString("access_token", accessToken)
            .putString("refresh_token", refreshToken).putString("user_id", userId)
            .putString("workspace_id", workspaceId).putString("workspace_name", workspaceName)
            .putString("last_sync", lastSync).apply()
    }

    // ---------- Local edits (all mark dirty) ----------
    fun saveEvent(item: EventItem) {
        val stamped = item.copy(updatedAt = nowIso(), dirty = true)
        events = if (events.any { it.id == stamped.id }) events.map { if (it.id == stamped.id) stamped else it } else events + stamped
        saveLocal(); scheduleReminder(stamped)
    }

    fun deleteEvent(id: String) {
        val now = nowIso()
        events = events.map { if (it.id == id) it.copy(deletedAt = now, updatedAt = now, dirty = true) else it }
        cancelReminder(id); saveLocal()
    }

    fun savePage(item: PageItem) {
        val stamped = item.copy(updatedAt = nowIso(), dirty = true)
        pages = if (pages.any { it.id == stamped.id }) pages.map { if (it.id == stamped.id) stamped else it } else pages + stamped
        saveLocal()
    }

    fun deletePage(id: String) {
        val now = nowIso()
        pages = pages.map { if (it.id == id) it.copy(deletedAt = now, updatedAt = now, dirty = true) else it }
        saveLocal()
    }

    fun saveDayNote(date: String, content: String) {
        val existing = dayNotes.firstOrNull { it.date == date && it.deletedAt == null }
        val item = (existing ?: DayNoteItem(date = date, content = content)).copy(content = content, updatedAt = nowIso(), dirty = true)
        dayNotes = if (existing != null) dayNotes.map { if (it.id == existing.id) item else it } else dayNotes + item
        saveLocal()
    }

    fun saveWeekNote(weekKey: String, content: String) {
        val existing = weekNotes.firstOrNull { it.weekKey == weekKey && it.deletedAt == null }
        val item = (existing ?: WeekNoteItem(weekKey = weekKey, content = content)).copy(content = content, updatedAt = nowIso(), dirty = true)
        weekNotes = if (existing != null) weekNotes.map { if (it.id == existing.id) item else it } else weekNotes + item
        saveLocal()
    }

    fun deleteDayNote(date: String) {
        val now = nowIso()
        dayNotes = dayNotes.map { if (it.date == date && it.deletedAt == null) it.copy(deletedAt = now, updatedAt = now, dirty = true) else it }
        saveLocal()
    }

    fun deleteWeekNote(weekKey: String) {
        val now = nowIso()
        weekNotes = weekNotes.map { if (it.weekKey == weekKey && it.deletedAt == null) it.copy(deletedAt = now, updatedAt = now, dirty = true) else it }
        saveLocal()
    }

    // ---------- Recycle bin ----------
    fun recycleEntries(): List<RecycleEntry> {
        val out = mutableListOf<RecycleEntry>()
        events.filter { it.deletedAt != null }.forEach {
            out.add(RecycleEntry("event", it.id, it.title.ifBlank { "（无标题日程）" }, "日程 · ${it.date}", it.deletedAt!!))
        }
        pages.filter { it.deletedAt != null }.forEach {
            out.add(RecycleEntry("page", it.id, it.title.ifBlank { "无标题笔记" }, "独立笔记", it.deletedAt!!))
        }
        dayNotes.filter { it.deletedAt != null }.forEach {
            out.add(RecycleEntry("day", it.id, "当日备注", "日期 ${it.date}", it.deletedAt!!))
        }
        weekNotes.filter { it.deletedAt != null }.forEach {
            out.add(RecycleEntry("week", it.id, "周备注", "周 ${it.weekKey}", it.deletedAt!!))
        }
        return out.sortedByDescending { it.deletedAt }
    }

    fun restoreItem(kind: String, id: String) {
        val now = nowIso()
        when (kind) {
            "event" -> {
                events = events.map { if (it.id == id) it.copy(deletedAt = null, updatedAt = now, dirty = true) else it }
                events.firstOrNull { it.id == id }?.let { scheduleReminder(it) }
            }
            "page" -> pages = pages.map { if (it.id == id) it.copy(deletedAt = null, updatedAt = now, dirty = true) else it }
            "day" -> dayNotes = dayNotes.map { if (it.id == id) it.copy(deletedAt = null, updatedAt = now, dirty = true) else it }
            "week" -> weekNotes = weekNotes.map { if (it.id == id) it.copy(deletedAt = null, updatedAt = now, dirty = true) else it }
        }
        saveLocal()
    }

    /**
     * 彻底删除回收站条目。已登录且配置云端时先向 Supabase 写入/更新墓碑行，
     * 成功后才移除本地记录，避免下次同步又把远端未删除的数据拉回来。
     */
    suspend fun purgePermanently(kind: String, id: String): String? {
        val now = nowIso()
        val table: String
        val json: JSONObject
        when (kind) {
            "event" -> {
                val item = events.firstOrNull { it.id == id } ?: return null
                table = "events"; json = eventToJson(item.copy(deletedAt = now, updatedAt = now, dirty = true))
            }
            "page" -> {
                val item = pages.firstOrNull { it.id == id } ?: return null
                table = "pages"; json = pageToJson(item.copy(deletedAt = now, updatedAt = now, dirty = true))
            }
            "day" -> {
                val item = dayNotes.firstOrNull { it.id == id } ?: return null
                table = "day_notes"; json = dayToJson(item.copy(deletedAt = now, updatedAt = now, dirty = true))
            }
            "week" -> {
                val item = weekNotes.firstOrNull { it.id == id } ?: return null
                table = "week_notes"; json = weekToJson(item.copy(deletedAt = now, updatedAt = now, dirty = true))
            }
            else -> return null
        }
        if (configured && isSignedIn && workspaceId.isNotBlank()) {
            val (code, text) = authed("POST", "/rest/v1/$table?on_conflict=id", json, "resolution=merge-duplicates,return=minimal")
            if (code !in 200..299) return errorText(text, code)
        }
        withContext(Dispatchers.Main.immediate) {
            when (kind) {
                "event" -> { cancelReminder(id); events = events.filter { it.id != id } }
                "page" -> pages = pages.filter { it.id != id }
                "day" -> dayNotes = dayNotes.filter { it.id != id }
                "week" -> weekNotes = weekNotes.filter { it.id != id }
            }
            saveLocal()
        }
        return null
    }

    // ---------- HTTP ----------
    private fun request(method: String, path: String, body: JSONObject? = null, token: String? = null, prefer: String? = null): Pair<Int, String> {
        val conn = URL(BuildConfig.SUPABASE_URL.trimEnd('/') + path).openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = 15000
        conn.readTimeout = 30000
        conn.setRequestProperty("apikey", BuildConfig.SUPABASE_KEY)
        conn.setRequestProperty("Authorization", "Bearer " + (token ?: BuildConfig.SUPABASE_KEY))
        conn.setRequestProperty("Content-Type", "application/json")
        if (prefer != null) conn.setRequestProperty("Prefer", prefer)
        if (body != null) {
            conn.doOutput = true
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        return code to text
    }

    private fun errorText(text: String, code: Int): String {
        return try {
            val j = JSONObject(text)
            j.optString("msg").ifBlank { j.optString("message").ifBlank { j.optString("error_description").ifBlank { "请求失败 ($code)" } } }
        } catch (_: Exception) { text.take(200).ifBlank { "请求失败 ($code)" } }
    }

    private suspend fun authCall(path: String, body: JSONObject): String? = withContext(Dispatchers.IO) {
        if (!configured) return@withContext "云端功能尚未配置"
        val (code, text) = request("POST", path, body)
        if (code !in 200..299) return@withContext errorText(text, code)
        val j = JSONObject(text)
        accessToken = j.optString("access_token", "")
        refreshToken = j.optString("refresh_token", "")
        val user = j.optJSONObject("user")
        userId = user?.optString("id", "") ?: ""
        saveAuth()
        null
    }

    suspend fun signIn(emailInput: String, password: String): String? {
        noticeMessage = ""
        val err = authCall("/auth/v1/token?grant_type=password", JSONObject().put("email", emailInput.trim()).put("password", password))
        if (err != null) return err
        email = emailInput.trim(); saveAuth()
        if (userId.isBlank()) return "登录响应异常"
        // 登录成功后立即尝试恢复家庭空间；若网络异常，进入 WorkspaceGate 后会自动再检查并展示错误
        refreshWorkspace()
        return null
    }

    suspend fun signUp(emailInput: String, password: String): String? {
        noticeMessage = ""
        val err = authCall("/auth/v1/signup", JSONObject().put("email", emailInput.trim()).put("password", password))
        if (err != null) return err
        if (accessToken.isBlank()) {
            noticeMessage = "注册成功，请前往邮箱点击确认链接，然后回来登录。"
            return null
        }
        email = emailInput.trim(); saveAuth()
        refreshWorkspace()
        return null
    }

    suspend fun refreshAuth(): Boolean = withContext(Dispatchers.IO) {
        if (refreshToken.isBlank()) return@withContext false
        val (code, text) = request("POST", "/auth/v1/token?grant_type=refresh_token", JSONObject().put("refresh_token", refreshToken))
        if (code in 200..299) {
            val j = JSONObject(text); accessToken = j.optString("access_token", accessToken); refreshToken = j.optString("refresh_token", refreshToken); saveAuth(); true
        } else false
    }

    fun signOut() {
        email = ""; accessToken = ""; refreshToken = ""; userId = ""; workspaceId = ""; workspaceName = ""; members = emptyList(); invites = emptyList(); lastSync = ""; syncMessage = ""
        saveAuth()
    }

    private suspend fun authed(method: String, path: String, body: JSONObject? = null, prefer: String? = null): Pair<Int, String> = withContext(Dispatchers.IO) {
        var res = request(method, path, body, accessToken, prefer)
        if (res.first == 401 && refreshAuth()) { res = request(method, path, body, accessToken, prefer) }
        res.first to res.second
    }

    private suspend fun fetchWorkspaceMembership(): MembershipLookup = withContext(Dispatchers.IO) {
        if (!configured) return@withContext MembershipLookup(false, error = "云端功能尚未配置")
        if (userId.isBlank()) return@withContext MembershipLookup(false, error = "登录信息不完整，请退出登录后重新登录")
        try {
            // 使用 authed 而不是裸 request：access_token 过期时自动 refresh 后再查，避免误判成“没有加入家庭空间”
            val (code, text) = authed("GET", "/rest/v1/workspace_members?select=workspace_id,role&user_id=eq.$userId")
            if (code !in 200..299) return@withContext MembershipLookup(false, error = errorText(text, code))
            val arr = JSONArray(text)
            if (arr.length() == 0) return@withContext MembershipLookup(true)
            val wid = arr.getJSONObject(0).optString("workspace_id", "")
            if (wid.isBlank()) return@withContext MembershipLookup(false, error = "空间信息异常")
            val (c2, t2) = authed("GET", "/rest/v1/workspaces?select=id,name&id=eq.$wid")
            if (c2 !in 200..299) return@withContext MembershipLookup(false, error = errorText(t2, c2))
            val name = JSONArray(t2).optJSONObject(0)?.optString("name", "") ?: ""
            MembershipLookup(true, wid, name.ifBlank { "我的家庭空间" })
        } catch (e: Exception) {
            MembershipLookup(false, error = e.message?.takeIf { it.isNotBlank() } ?: "网络异常")
        }
    }

    suspend fun refreshWorkspace(): String? {
        val result = fetchWorkspaceMembership()
        if (!result.ok) {
            // 读取失败（网络/401 等）时保留已保存的 workspaceId，不能把已有的家庭空间清空
            return result.error ?: "读取家庭空间失败，请检查网络后重试"
        }
        if (result.workspaceId.isBlank()) {
            workspaceId = ""; workspaceName = ""; saveAuth()
            return null
        }
        workspaceId = result.workspaceId; workspaceName = result.workspaceName
        noticeMessage = ""
        saveAuth()
        return null
    }

    suspend fun createWorkspace(name: String): String? {
        val body = JSONObject().put("p_name", name.trim().ifBlank { "我的家庭空间" })
        val res = authed("POST", "/rest/v1/rpc/create_workspace", body)
        val code = res.first; val text = res.second
        if (code !in 200..299) return errorText(text, code)
        val j: JSONObject = try { val t = text.trim(); if (t.startsWith("[")) JSONArray(t).getJSONObject(0) else JSONObject(t) } catch (_: Exception) { JSONObject() }
        workspaceId = j.optString("id", ""); workspaceName = j.optString("name", name)
        if (workspaceId.isBlank()) refreshWorkspace()
        saveAuth()
        return if (workspaceId.isBlank()) "创建成功但未能读取空间信息" else null
    }

    suspend fun createInvite(): Pair<String?, String?> {
        val (code, text) = authed("POST", "/rest/v1/rpc/create_workspace_invite", JSONObject().put("p_workspace_id", workspaceId))
        if (code !in 200..299) return null to errorText(text, code)
        return try {
            val t = text.trim(); val j = if (t.startsWith("[")) JSONArray(t).getJSONObject(0) else JSONObject(t)
            refreshInvites()
            j.optString("invite_code", "") to null
        } catch (_: Exception) { null to "邀请码响应解析失败" }
    }

    suspend fun revokeInvite(inviteId: String): String? {
        val (code, text) = authed("POST", "/rest/v1/rpc/revoke_workspace_invite", JSONObject().put("p_invite_id", inviteId))
        if (code !in 200..299) return errorText(text, code)
        refreshInvites()
        return null
    }

    suspend fun refreshInvites() {
        if (workspaceId.isBlank()) { invites = emptyList(); return }
        val (code, text) = authed("GET", "/rest/v1/workspace_invites?select=id,code,expires_at,used_at,revoked_at&workspace_id=eq.$workspaceId&order=created_at.desc")
        if (code in 200..299) {
            invites = try {
                val a = JSONArray(text)
                (0 until a.length()).map { i ->
                    val o = a.getJSONObject(i)
                    InviteItem(o.str("id"), o.str("code"), o.str("expires_at"), o.nullableStr("used_at"), o.nullableStr("revoked_at"))
                }
            } catch (_: Exception) { emptyList() }
        }
    }

    suspend fun removeMember(memberId: String): String? {
        val (code, text) = authed("POST", "/rest/v1/rpc/remove_workspace_member", JSONObject().put("p_workspace_id", workspaceId).put("p_user_id", memberId))
        if (code !in 200..299) return errorText(text, code)
        refreshMembers()
        return null
    }

    suspend fun transferOwner(newOwnerId: String): String? {
        val (code, text) = authed("POST", "/rest/v1/rpc/transfer_workspace_owner", JSONObject().put("p_workspace_id", workspaceId).put("p_new_owner", newOwnerId))
        if (code !in 200..299) return errorText(text, code)
        refreshMembers()
        return null
    }

    private fun inviteErrorText(raw: String): String = when {
        raw.contains("already_in_workspace", ignoreCase = true) -> "该账号已加入家庭空间"
        raw.contains("invalid_invite_code", ignoreCase = true) -> "邀请码不正确，请核对 16 位邀请码"
        raw.contains("invite_already_used", ignoreCase = true) -> "该邀请码已被使用"
        raw.contains("invite_revoked", ignoreCase = true) -> "该邀请码已被撤销"
        raw.contains("invite_expired", ignoreCase = true) -> "该邀请码已过期（有效期 24 小时），请让管理员重新生成"
        raw.contains("authentication required", ignoreCase = true) -> "登录已过期，请退出后重新登录"
        else -> raw
    }

    suspend fun redeemInvite(codeText: String): String? {
        noticeMessage = ""
        val (code, text) = try {
            authed("POST", "/rest/v1/rpc/redeem_workspace_invite", JSONObject().put("p_code", codeText.trim().uppercase()))
        } catch (e: Exception) {
            return e.message?.takeIf { it.isNotBlank() } ?: "网络异常"
        }
        if (code !in 200..299) {
            val raw = errorText(text, code)
            if (raw.contains("already_in_workspace", ignoreCase = true)) {
                // 账号在别的设备/网页端已经加入过家庭空间：直接重新拉取成员关系并进入主页，而不是把错误码抛给用户
                val err = refreshWorkspace()
                if (workspaceId.isNotBlank()) return null
                return err ?: "该账号已在家庭空间中，但读取空间信息失败，请点击“刷新家庭空间状态”重试。"
            }
            return inviteErrorText(raw)
        }
        val err = refreshWorkspace()
        if (workspaceId.isBlank()) return err ?: "加入失败：邀请码无效或已过期"
        return null
    }

    suspend fun refreshMembers() {
        if (workspaceId.isBlank()) return
        val (code, text) = authed("GET", "/rest/v1/workspace_members?select=user_id,role,display_name&workspace_id=eq.$workspaceId")
        if (code in 200..299) {
            members = try { val a = JSONArray(text); (0 until a.length()).map { val o = a.getJSONObject(it); MemberItem(o.str("user_id"), o.str("role"), o.str("display_name")) } } catch (_: Exception) { emptyList() }
        }
    }

    // ---------- Sync ----------
    private fun eventToJson(e: EventItem): JSONObject = JSONObject().apply {
        put("id", e.id); put("workspace_id", workspaceId); put("date", e.date); put("title", e.title)
        put("all_day", e.allDay); put("start_time", if (e.allDay || e.start.isBlank()) JSONObject.NULL else e.start)
        put("end_time", if (e.allDay || e.end.isBlank()) JSONObject.NULL else e.end)
        put("notes", e.notes); put("reminder_offset_minutes", e.reminderMin ?: JSONObject.NULL)
        put("updated_at", e.updatedAt); put("device_id", deviceId); put("deleted_at", e.deletedAt ?: JSONObject.NULL)
    }

    private fun remoteEvent(o: JSONObject) = EventItem(
        id = o.str("id"), date = o.str("date"), title = o.str("title"), allDay = o.optBoolean("all_day", false),
        start = o.str("start_time"), end = o.str("end_time"), notes = o.str("notes"),
        reminderMin = if (o.isNull("reminder_offset_minutes")) null else o.optInt("reminder_offset_minutes"),
        updatedAt = o.str("updated_at"), deletedAt = o.nullableStr("deleted_at"), dirty = false
    )

    private fun pageToJson(p: PageItem) = JSONObject().apply {
        put("id", p.id); put("workspace_id", workspaceId); put("title", p.title); put("content", p.content)
        put("template", "lined"); put("tags", JSONArray()); put("updated_at", p.updatedAt); put("device_id", deviceId); put("deleted_at", p.deletedAt ?: JSONObject.NULL)
    }

    private fun remotePage(o: JSONObject) = PageItem(o.str("id"), o.str("title"), o.str("content"), o.str("updated_at"), o.nullableStr("deleted_at"), false)
    // day_notes / week_notes 以 (workspace_id, 自然键) 唯一；不能带上本地随机 id 或覆盖服务端 id，否则合并写入会破坏已有行主键或冲突失败
    private fun dayToJson(d: DayNoteItem) = JSONObject().apply { put("workspace_id", workspaceId); put("date", d.date); put("content", d.content); put("updated_at", d.updatedAt); put("device_id", deviceId); put("deleted_at", d.deletedAt ?: JSONObject.NULL) }
    private fun remoteDay(o: JSONObject) = DayNoteItem(o.str("id"), o.str("date"), o.str("content"), o.str("updated_at"), o.nullableStr("deleted_at"), false)
    private fun weekToJson(w: WeekNoteItem) = JSONObject().apply { put("workspace_id", workspaceId); put("week_key", w.weekKey); put("content", w.content); put("updated_at", w.updatedAt); put("device_id", deviceId); put("deleted_at", w.deletedAt ?: JSONObject.NULL) }
    private fun remoteWeek(o: JSONObject) = WeekNoteItem(o.str("id"), o.str("week_key"), o.str("content"), o.str("updated_at"), o.nullableStr("deleted_at"), false)

    private val deviceId: String by lazy {
        prefs.getString("device_id", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("device_id", it).apply() }
    }

    suspend fun syncNow(): String? {
        if (!configured) return "云端功能尚未配置"
        if (!isSignedIn || workspaceId.isBlank()) return null
        syncBusy = true; syncMessage = "正在同步…"
        return try {
            val err: String? = withContext(Dispatchers.IO) { doSync() }
            if (err == null) { syncMessage = "同步完成"; noticeMessage = "" } else syncMessage = "同步失败：$err"
            err
        } catch (e: Exception) {
            val msg = e.message ?: "网络异常"; syncMessage = "同步失败：$msg"; msg
        } finally { syncBusy = false; saveLocal(); saveAuth() }
    }

    private suspend fun doSync(): String? {
        val pref = "resolution=merge-duplicates,return=representation"
        // 1. Pull events
        var (code, text) = authed("GET", "/rest/v1/events?select=*&workspace_id=eq.$workspaceId&order=updated_at.asc")
        if (code !in 200..299) return errorText(text, code)
        val remoteEvents = mutableMapOf<String, EventItem>()
        JSONArray(text).forEachObj { remoteEvents[it.str("id")] = remoteEvent(it) }
        val pushEvents = mutableListOf<EventItem>()
        val mergedEvents = mutableListOf<EventItem>()
        for (local in events) {
            val remote = remoteEvents.remove(local.id)
            when {
                remote == null -> { mergedEvents.add(local); if (local.dirty) pushEvents.add(local) }
                !local.dirty -> mergedEvents.add(remote)
                local.updatedAt >= remote.updatedAt -> { mergedEvents.add(local); pushEvents.add(local) }
                else -> {
                    mergedEvents.add(remote)
                    val copy = local.copy(id = UUID.randomUUID().toString(), title = local.title + "（冲突副本）", updatedAt = nowIso(), dirty = true)
                    mergedEvents.add(copy); pushEvents.add(copy)
                }
            }
        }
        remoteEvents.values.forEach { if (it.deletedAt == null) mergedEvents.add(it) }
        // 2. Pull pages
        val (pc, pt) = authed("GET", "/rest/v1/pages?select=*&workspace_id=eq.$workspaceId&order=updated_at.asc")
        if (pc !in 200..299) return errorText(pt, pc)
        val remotePages = mutableMapOf<String, PageItem>()
        JSONArray(pt).forEachObj { remotePages[it.str("id")] = remotePage(it) }
        val pushPages = mutableListOf<PageItem>(); val mergedPages = mutableListOf<PageItem>()
        for (local in pages) {
            val remote = remotePages.remove(local.id)
            when {
                remote == null -> { mergedPages.add(local); if (local.dirty) pushPages.add(local) }
                !local.dirty -> mergedPages.add(remote)
                local.updatedAt >= remote.updatedAt -> { mergedPages.add(local); pushPages.add(local) }
                else -> { mergedPages.add(remote); val c = local.copy(id = UUID.randomUUID().toString(), title = local.title + "（冲突副本）", updatedAt = nowIso(), dirty = true); mergedPages.add(c); pushPages.add(c) }
            }
        }
        remotePages.values.forEach { if (it.deletedAt == null) mergedPages.add(it) }
        // 3. Pull day notes (match by date)
        val (dc, dt) = authed("GET", "/rest/v1/day_notes?select=*&workspace_id=eq.$workspaceId&order=updated_at.asc")
        if (dc !in 200..299) return errorText(dt, dc)
        val remoteDays = mutableMapOf<String, DayNoteItem>()
        JSONArray(dt).forEachObj { val n = remoteDay(it); remoteDays[n.date] = n }
        val pushDays = mutableListOf<DayNoteItem>(); val mergedDays = mutableListOf<DayNoteItem>()
        for (local in dayNotes) {
            val remote = remoteDays.remove(local.date)
            when {
                remote == null -> { mergedDays.add(local); if (local.dirty) pushDays.add(local) }
                !local.dirty -> mergedDays.add(remote)
                local.updatedAt >= remote.updatedAt -> { mergedDays.add(local.copy(id = remote.id)); pushDays.add(local.copy(id = remote.id)) }
                else -> {
                    mergedDays.add(remote)
                    // 日备注按自然键唯一，不能为冲突副本伪造非法 date；与桌面端一致转存为独立笔记页面
                    val c = PageItem(title = SyncRules.conflictPageTitle("日备注", local.date), content = local.content, updatedAt = nowIso(), dirty = true)
                    mergedPages.add(c); pushPages.add(c)
                }
            }
        }
        remoteDays.values.forEach { if (it.deletedAt == null) mergedDays.add(it) }
        // 4. Pull week notes
        val (wc, wt) = authed("GET", "/rest/v1/week_notes?select=*&workspace_id=eq.$workspaceId&order=updated_at.asc")
        if (wc !in 200..299) return errorText(wt, wc)
        val remoteWeeks = mutableMapOf<String, WeekNoteItem>()
        JSONArray(wt).forEachObj { val n = remoteWeek(it); remoteWeeks[n.weekKey] = n }
        val pushWeeks = mutableListOf<WeekNoteItem>(); val mergedWeeks = mutableListOf<WeekNoteItem>()
        for (local in weekNotes) {
            val remote = remoteWeeks.remove(local.weekKey)
            when {
                remote == null -> { mergedWeeks.add(local); if (local.dirty) pushWeeks.add(local) }
                !local.dirty -> mergedWeeks.add(remote)
                local.updatedAt >= remote.updatedAt -> { mergedWeeks.add(local.copy(id = remote.id)); pushWeeks.add(local.copy(id = remote.id)) }
                else -> {
                    mergedWeeks.add(remote)
                    val c = PageItem(title = SyncRules.conflictPageTitle("周备注", local.weekKey), content = local.content, updatedAt = nowIso(), dirty = true)
                    mergedPages.add(c); pushPages.add(c)
                }
            }
        }
        remoteWeeks.values.forEach { if (it.deletedAt == null) mergedWeeks.add(it) }
        // 5. Push dirty rows (batch arrays)
        var newEvents = mergedEvents
        // helper for batch upsert with raw array body
        suspend fun batchUpsert(table: String, arr: JSONArray): Pair<Int, String> = withContext(Dispatchers.IO) {
            val conflict = SyncRules.onConflictColumn(table)
            val conn = URL(BuildConfig.SUPABASE_URL.trimEnd('/') + "/rest/v1/$table?on_conflict=$conflict").openConnection() as HttpURLConnection
            conn.requestMethod = "POST"; conn.connectTimeout = 15000; conn.readTimeout = 30000
            conn.setRequestProperty("apikey", BuildConfig.SUPABASE_KEY)
            conn.setRequestProperty("Authorization", "Bearer $accessToken")
            conn.setRequestProperty("Content-Type", "application/json")
            conn.setRequestProperty("Prefer", pref)
            conn.doOutput = true
            conn.outputStream.use { it.write(arr.toString().toByteArray(Charsets.UTF_8)) }
            val c = conn.responseCode
            val s = if (c in 200..299) conn.inputStream else conn.errorStream
            val t = s?.bufferedReader()?.use { it.readText() } ?: ""
            conn.disconnect(); c to t
        }
        if (pushEvents.isNotEmpty()) {
            val arr = JSONArray(); pushEvents.forEach { arr.put(eventToJson(it)) }
            val (c, t) = batchUpsert("events", arr)
            if (c !in 200..299) return errorText(t, c)
            val saved = try { JSONArray(t) } catch (_: Exception) { JSONArray() }
            val savedMap = mutableMapOf<String, EventItem>(); saved.forEachObj { savedMap[it.str("id")] = remoteEvent(it) }
            val pushedIds = pushEvents.map { it.id }.toSet()
            newEvents = mergedEvents.map { if (it.id in pushedIds && savedMap[it.id] != null) savedMap[it.id]!! else if (it.id in pushedIds) it.copy(dirty = false) else it }.toMutableList()
        }
        var newPages = mergedPages
        if (pushPages.isNotEmpty()) {
            val arr = JSONArray(); pushPages.forEach { arr.put(pageToJson(it)) }
            val (c, t) = batchUpsert("pages", arr); if (c !in 200..299) return errorText(t, c)
            val saved = try { JSONArray(t) } catch (_: Exception) { JSONArray() }
            val map = mutableMapOf<String, PageItem>(); saved.forEachObj { map[it.str("id")] = remotePage(it) }
            val ids = pushPages.map { it.id }.toSet(); newPages = mergedPages.map { if (it.id in ids && map[it.id] != null) map[it.id]!! else if (it.id in ids) it.copy(dirty = false) else it }.toMutableList()
        }
        var newDays = mergedDays
        if (pushDays.isNotEmpty()) {
            val arr = JSONArray(); pushDays.forEach { arr.put(dayToJson(it)) }
            val (c, t) = batchUpsert("day_notes", arr); if (c !in 200..299) return errorText(t, c)
            val saved = try { JSONArray(t) } catch (_: Exception) { JSONArray() }
            val map = mutableMapOf<String, DayNoteItem>(); saved.forEachObj { map[it.str("date")] = remoteDay(it) }
            val keys = pushDays.map { it.date }.toSet(); newDays = mergedDays.map { if (it.date in keys && map[it.date] != null) map[it.date]!! else if (it.date in keys) it.copy(dirty = false) else it }.toMutableList()
        }
        var newWeeks = mergedWeeks
        if (pushWeeks.isNotEmpty()) {
            val arr = JSONArray(); pushWeeks.forEach { arr.put(weekToJson(it)) }
            val (c, t) = batchUpsert("week_notes", arr); if (c !in 200..299) return errorText(t, c)
            val saved = try { JSONArray(t) } catch (_: Exception) { JSONArray() }
            val map = mutableMapOf<String, WeekNoteItem>(); saved.forEachObj { map[it.str("week_key")] = remoteWeek(it) }
            val keys = pushWeeks.map { it.weekKey }.toSet(); newWeeks = mergedWeeks.map { if (it.weekKey in keys && map[it.weekKey] != null) map[it.weekKey]!! else if (it.weekKey in keys) it.copy(dirty = false) else it }.toMutableList()
        }
        // 6. Sync settings (theme / weekStart / showFestivals)
        val (sc, st) = authed("GET", "/rest/v1/workspace_settings?select=key,value&workspace_id=eq.$workspaceId")
        if (sc !in 200..299) return errorText(st, sc)
        val remoteSettings = mutableMapOf<String, String>()
        try { JSONArray(st).forEachObj { remoteSettings[it.str("key")] = it.str("value") } } catch (_: Exception) { }
        val settingsToPush = mutableListOf<String>()
        val settingsToApply = mutableMapOf<String, String>()
        for (key in SYNCED_SETTING_KEYS) {
            when {
                key in pendingSettings -> settingsToPush.add(key)
                remoteSettings.containsKey(key) -> settingsToApply[key] = remoteSettings[key] ?: ""
                else -> settingsToPush.add(key)
            }
        }
        for (key in settingsToPush) {
            val body = JSONObject().put("workspace_id", workspaceId).put("key", key).put("value", localSettingValue(key)).put("device_id", deviceId)
            val (uc, ut) = authed("POST", "/rest/v1/workspace_settings?on_conflict=workspace_id,key", body, "resolution=merge-duplicates,return=minimal")
            if (uc !in 200..299) return errorText(ut, uc)
        }
        // 7. Sync holidays dataset
        val (hc, ht) = authed("GET", "/rest/v1/workspace_holidays?select=dataset&workspace_id=eq.$workspaceId")
        if (hc !in 200..299) return errorText(ht, hc)
        val hRows = try { JSONArray(ht) } catch (_: Exception) { JSONArray() }
        val remoteHoliday = hRows.optJSONObject(0)
        var holidaysToApply: String? = null
        var pushedHoliday = false
        if (remoteHoliday != null && !holidaysDirty) {
            val rawDs = remoteHoliday.opt("dataset")
            if (rawDs != null && rawDs != JSONObject.NULL) holidaysToApply = if (rawDs is String) rawDs else rawDs.toString()
        } else if (holidaysJson.isNotBlank()) {
            val dataset = try { JSONObject(holidaysJson) } catch (_: Exception) { null }
            if (dataset != null) {
                val body = JSONObject().put("workspace_id", workspaceId).put("dataset", dataset).put("device_id", deviceId)
                val (uc, ut) = authed("POST", "/rest/v1/workspace_holidays?on_conflict=workspace_id", body, "resolution=merge-duplicates,return=minimal")
                if (uc !in 200..299) return errorText(ut, uc)
                pushedHoliday = true
            }
        }
        withContext(Dispatchers.Main) {
            events = newEvents; pages = newPages; dayNotes = newDays; weekNotes = newWeeks
            purgeExpiredLocal()
            newEvents.filter { it.deletedAt == null && it.reminderMin != null }.forEach { scheduleReminder(it) }
            for ((key, value) in settingsToApply) applyRemoteSetting(key, value)
            if (settingsToPush.isNotEmpty()) {
                pendingSettings.removeAll(settingsToPush.toSet()); savePendingSettings()
            }
            if (holidaysToApply != null) applyHolidaysText(holidaysToApply)
            if (pushedHoliday) { holidaysDirty = false; prefs.edit().putBoolean("holidays_dirty", false).apply() }
            lastSync = nowIso(); saveLocal(); saveAuth()
        }
        return null
    }

    // ---------- Reminders ----------
    private val reminderReceiver get() = ReminderReceiver::class.java

    private fun triggerMillis(e: EventItem): Long? {
        if (e.deletedAt != null) return null
        return try {
            val parts = e.date.split("-").map { it.toInt() }
            val cal = Calendar.getInstance()
            cal.set(parts[0], parts[1] - 1, parts[2], 0, 0, 0); cal.set(Calendar.MILLISECOND, 0)
            if (!e.allDay) {
                val hm = e.start.split(":"); cal.set(Calendar.HOUR_OF_DAY, hm[0].toInt()); cal.set(Calendar.MINUTE, hm[1].toInt())
            } else { cal.set(Calendar.HOUR_OF_DAY, 9); cal.set(Calendar.MINUTE, 0) }
            val mins = e.reminderMin ?: return null
            val t = cal.timeInMillis - mins * 60_000L
            if (t <= System.currentTimeMillis()) null else t
        } catch (_: Exception) { null }
    }

    fun scheduleReminder(e: EventItem) {
        cancelReminder(e.id)
        val t = triggerMillis(e) ?: return
        val am = app.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = PendingIntent.getBroadcast(app, e.id.hashCode(), Intent(app, reminderReceiver).putExtra("id", e.id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        if (Build.VERSION.SDK_INT >= 31 && am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi)
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi)
    }

    fun cancelReminder(id: String) {
        val am = app.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = PendingIntent.getBroadcast(app, id.hashCode(), Intent(app, reminderReceiver).putExtra("id", id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        am.cancel(pi)
    }

    fun rescheduleAll() { events.forEach { if (it.reminderMin != null) scheduleReminder(it) } }
}

private inline fun JSONArray.forEachObj(block: (JSONObject) -> Unit) { for (i in 0 until length()) block(getJSONObject(i)) }

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val store = AppStore(context)
        val e = store.events.firstOrNull { it.id == id } ?: return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = "calendar_reminders"
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(NotificationChannel(channel, "日程提醒", NotificationManager.IMPORTANCE_HIGH))
        val open = PendingIntent.getActivity(context, id.hashCode(), Intent(context, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val text = if (e.allDay) "今天是：${e.title}" else "${e.start} ${e.title}" + if (e.notes.isBlank()) "" else " · ${e.notes}"
        val n = NotificationCompat.Builder(context, channel).setSmallIcon(R.drawable.ic_launcher).setContentTitle("日历提醒").setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(open).build()
        try { nm.notify(e.id.hashCode(), n) } catch (_: SecurityException) { }
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) { if (intent.action == Intent.ACTION_BOOT_COMPLETED) AppStore(context).rescheduleAll() }
}

class SyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val store = AppStore(applicationContext)
        if (!store.isSignedIn || store.workspaceId.isBlank()) return Result.success()
        val err = store.syncNow()
        return if (err == null) Result.success() else Result.retry()
    }
}

object SyncScheduler {
    fun schedule(ctx: Context) {
        val req = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES).build()
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("calendar-family-sync", ExistingPeriodicWorkPolicy.KEEP, req)
    }
}
