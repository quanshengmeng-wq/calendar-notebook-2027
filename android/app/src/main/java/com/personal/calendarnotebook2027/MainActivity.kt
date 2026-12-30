package com.personal.calendarnotebook2027

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.temporal.WeekFields
import java.util.Locale
import java.util.UUID

private val LightColors = lightColorScheme(
    primary = Color(0xFF56715F), onPrimary = Color.White,
    primaryContainer = Color(0xFFDCE8DC), onPrimaryContainer = Color(0xFF1F3A2B),
    background = Color(0xFFF6F3EA), onBackground = Color(0xFF252A26),
    surface = Color(0xFFFFFEFB), onSurface = Color(0xFF252A26),
    surfaceVariant = Color(0xFFEEEAE0), onSurfaceVariant = Color(0xFF4C554F),
    error = Color(0xFFB3261E)
)
private val DarkColors = darkColorScheme(
    primary = Color(0xFFA5C5AE), onPrimary = Color(0xFF11331F),
    primaryContainer = Color(0xFF2C4438), onPrimaryContainer = Color(0xFFD5EAD8),
    background = Color(0xFF171A18), onBackground = Color(0xFFE5E8E2),
    surface = Color(0xFF202421), onSurface = Color(0xFFE5E8E2),
    surfaceVariant = Color(0xFF2C302D), onSurfaceVariant = Color(0xFFBFC8C1),
    error = Color(0xFFF2B8B5)
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val store = AppStore(this)
        SyncScheduler.schedule(this)
        setContent { App(store) }
    }
}

@Composable
fun App(store: AppStore) {
    // 必须在组合作用域内读取 store.language，才能让 App 订阅语言状态变化；
    // 若只在 SideEffect lambda 内读取，切换语言时 App 不会重组，I18n.language 永远不会更新。
    val language = store.language
    SideEffect { I18n.language = language }
    MaterialTheme(colorScheme = if (store.darkTheme) DarkColors else LightColors) {
        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            when {
                !store.isSignedIn -> AuthScreen(store)
                store.workspaceId.isBlank() -> WorkspaceGate(store)
                else -> MainScreen(store)
            }
        }
    }
}

@Composable
private fun AuthScreen(store: AppStore) {
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf(store.email) }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(28.dp),
        verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(Modifier.size(64.dp).background(MaterialTheme.colorScheme.primary, RoundedCornerShape(18.dp)), contentAlignment = Alignment.Center) {
            Text("27", color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.Bold, fontSize = 26.sp)
        }
        Spacer(Modifier.height(16.dp))
        Text("2027 日历记事本", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        Text("云端家庭空间 · 多设备同步", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(28.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp)) {
                if (!store.configured) {
                    Text("云端功能尚未配置：构建时缺少 Supabase URL / publishable key（.env.local）。", color = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.height(12.dp))
                }
                OutlinedTextField(email, { email = it }, Modifier.fillMaxWidth(), label = { Text("邮箱") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(password, { password = it }, Modifier.fillMaxWidth(), label = { Text("密码（至少 6 位）") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                if (store.noticeMessage.isNotBlank()) {
                    Spacer(Modifier.height(10.dp))
                    Text(store.noticeMessage, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
                }
                Spacer(Modifier.height(14.dp))
                Button(onClick = {
                    if (busy) return@Button
                    if (email.isBlank() || password.length < 6) { store.setNotice("请输入有效邮箱和至少 6 位密码"); return@Button }
                    busy = true; scope.launch {
                        val err = store.signIn(email, password)
                        if (err != null) store.setNotice(err)
                        busy = false
                    }
                }, Modifier.fillMaxWidth(), enabled = !busy) { Text(if (busy) "请稍候…" else "登录") }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = {
                    if (busy) return@OutlinedButton
                    if (email.isBlank() || password.length < 6) { store.setNotice("请输入有效邮箱和至少 6 位密码"); return@OutlinedButton }
                    busy = true; scope.launch {
                        val err = store.signUp(email, password)
                        if (err != null) store.setNotice(err)
                        busy = false
                    }
                }, Modifier.fillMaxWidth(), enabled = !busy) { Text("注册新账户") }
                Spacer(Modifier.height(10.dp))
                Text("登录后可在多台设备间同步家庭日程、备注和笔记；本机离线时仍可正常使用。", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun WorkspaceGate(store: AppStore) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var checking by remember { mutableStateOf(true) }
    // 已登录时先自动检查云端成员关系：账号可能已经在桌面端/网页端加入过家庭空间，避免停留在加入页
    LaunchedEffect(Unit) {
        if (store.workspaceId.isBlank()) {
            val err = store.refreshWorkspace()
            if (err != null) store.setNotice(err)
        }
        checking = false
    }
    if (checking) {
        Column(
            Modifier.fillMaxSize().padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            CircularProgressIndicator()
            Spacer(Modifier.height(12.dp))
            Text("正在检查家庭空间…", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        return
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp)) {
        Text("加入家庭空间", fontSize = 26.sp, fontWeight = FontWeight.Bold)
        Text("已登录：${store.email}", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(18.dp))
        if (store.noticeMessage.isNotBlank()) {
            Text(store.noticeMessage, color = MaterialTheme.colorScheme.error)
            Spacer(Modifier.height(6.dp))
        }
        TextButton(
            onClick = {
                if (busy) return@TextButton
                busy = true
                scope.launch {
                    val err = store.refreshWorkspace()
                    if (err != null) store.setNotice(err)
                    else if (store.workspaceId.isBlank()) store.setNotice("未找到已加入的家庭空间，请输入邀请码或创建家庭空间。")
                    busy = false
                }
            },
            enabled = !busy,
            modifier = Modifier.align(Alignment.End)
        ) { Text("刷新家庭空间状态") }
        Spacer(Modifier.height(6.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("创建新的家庭空间", fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("家庭名称") }, singleLine = true)
                Spacer(Modifier.height(8.dp))
                Button(onClick = {
                    if (busy) return@Button
                    busy = true; scope.launch { val err = store.createWorkspace(name); if (err != null) store.setNotice(err); busy = false }
                }, Modifier.fillMaxWidth(), enabled = !busy) { Text("创建家庭空间") }
            }
        }
        Spacer(Modifier.height(14.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text("输入邀请码加入", fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(code, { code = it.uppercase() }, Modifier.fillMaxWidth(), label = { Text("16 位邀请码") }, singleLine = true)
                Spacer(Modifier.height(8.dp))
                Button(onClick = {
                    if (busy) return@Button
                    if (code.isBlank()) { store.setNotice("请输入邀请码"); return@Button }
                    busy = true; scope.launch { val err = store.redeemInvite(code); if (err != null) store.setNotice(err); busy = false }
                }, Modifier.fillMaxWidth(), enabled = !busy) { Text("加入家庭空间") }
            }
        }
        Spacer(Modifier.height(14.dp))
        TextButton(onClick = { store.signOut() }) { Text("退出登录") }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MainScreen(store: AppStore) {
    val scope = rememberCoroutineScope()
    var tab by remember { mutableStateOf(0) }
    val tabs = listOf("日历", "日程", "笔记", "家庭", "设置")
    val kickSync: () -> Unit = { scope.launch { store.syncNow(); store.refreshMembers() } }
    val statusLine = store.syncMessage.ifBlank {
        if (store.lastSync.isBlank()) "尚未同步" else "上次同步 " + store.lastSync.take(16).replace('T', ' ')
    }
    LaunchedEffect(store.workspaceId) {
        if (store.workspaceId.isNotBlank()) { store.refreshMembers(); store.refreshInvites(); store.syncNow() }
    }
    Scaffold(
        topBar = {
            TopAppBar(title = {
                Column {
                    Text("2027 日历记事本", fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    Text(store.workspaceName + " · " + statusLine, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }, actions = {
                TextButton(onClick = kickSync, enabled = !store.syncBusy) { Text(if (store.syncBusy) "同步中" else "同步") }
            })
        },
        bottomBar = {
            NavigationBar {
                tabs.forEachIndexed { idx, label ->
                    NavigationBarItem(selected = tab == idx, onClick = { tab = idx }, icon = { Text(label.take(1), fontSize = 16.sp) }, label = { Text(label, fontSize = 11.sp) })
                }
            }
        }
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            if (store.noticeMessage.isNotBlank()) {
                Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.errorContainer).padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(store.noticeMessage, Modifier.weight(1f), color = MaterialTheme.colorScheme.onErrorContainer, fontSize = 13.sp)
                    TextButton(onClick = { store.clearNotice() }) { Text("关闭") }
                }
            }
            when (tab) {
                0 -> CalendarTab(store, kickSync)
                1 -> ScheduleTab(store, kickSync)
                2 -> NotesTab(store, kickSync)
                3 -> FamilyTab(store, scope, kickSync)
                else -> SettingsTab(store, scope)
            }
        }
    }
}

@Composable
private fun CalendarTab(store: AppStore, onSync: () -> Unit) {
    val scope = rememberCoroutineScope()
    var month by remember { mutableStateOf(YearMonth.of(2027, 1)) }
    var selected by remember { mutableStateOf(LocalDate.of(2027, 1, 1)) }
    var showEventDialog by remember { mutableStateOf(false) }
    val dateStr = selected.format(DateTimeFormatter.ISO_LOCAL_DATE)
    val dayEvents = store.events.filter { it.date == dateStr && it.deletedAt == null }.sortedBy { it.start }
    val wf = WeekFields.ISO
    val weekKey = "%d-W%02d".format(selected.get(wf.weekBasedYear()), selected.get(wf.weekOfWeekBasedYear()))
    val existingWeek = store.weekNotes.firstOrNull { it.weekKey == weekKey && it.deletedAt == null }?.content ?: ""
    var weekText by remember(weekKey, store.weekNotes) { mutableStateOf(existingWeek) }
    val existingDay = store.dayNotes.firstOrNull { it.date == dateStr && it.deletedAt == null }?.content ?: ""
    var dayText by remember(dateStr, store.dayNotes) { mutableStateOf(existingDay) }
    val hasDayNote = store.dayNotes.any { it.date == dateStr && it.deletedAt == null }
    val hasWeekNote = store.weekNotes.any { it.weekKey == weekKey && it.deletedAt == null }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = { month = month.minusMonths(1) }) { Text("‹ 上个月") }
            Text("${month.year} 年 ${month.monthValue} 月", fontSize = 20.sp, fontWeight = FontWeight.Bold)
            TextButton(onClick = { month = month.plusMonths(1) }) { Text("下个月 ›") }
        }
        val weekLabels = if (store.weekStart == 0) listOf("日", "一", "二", "三", "四", "五", "六") else listOf("一", "二", "三", "四", "五", "六", "日")
        Row(Modifier.fillMaxWidth()) {
            weekLabels.forEach { w ->
                Text(w, Modifier.weight(1f), textAlign = TextAlign.Center, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Spacer(Modifier.height(4.dp))
        val first = month.atDay(1)
        // weekStart: 0 = Sunday, 1 = Monday (same semantics as desktop AppSettings.weekStart)
        val offset = if (store.weekStart == 0) first.dayOfWeek.value % 7 else first.dayOfWeek.value - 1
        val days = month.lengthOfMonth()
        val rows = ((offset + days + 6) / 7)
        for (r in 0 until rows) {
            Row(Modifier.fillMaxWidth()) {
                for (c in 0 until 7) {
                    val idx = r * 7 + c
                    val dayNum = idx - offset + 1
                    if (dayNum in 1..days) {
                        val d = month.atDay(dayNum)
                        val ds = d.format(DateTimeFormatter.ISO_LOCAL_DATE)
                        val isSelected = d == selected
                        val hasEvents = store.events.any { it.date == ds && it.deletedAt == null }
                        val holiday = if (store.showFestivals) store.holidays[ds] else null
                        val lunar = store.lunarByDate[ds]
                        val jieQi = lunar?.jieQi ?: ""
                        val subLabel = when {
                            store.showJieQi && jieQi.isNotBlank() -> jieQi
                            store.showLunar -> lunar?.lunar
                            else -> null
                        }
                        Box(
                            Modifier.weight(1f).height(82.dp).padding(2.dp)
                                .background(if (isSelected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface, RoundedCornerShape(8.dp))
                                .clickable { selected = d },
                            contentAlignment = Alignment.Center
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(
                                    "$dayNum",
                                    fontSize = 16.sp,
                                    lineHeight = 19.sp,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                                    color = if (isSelected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface
                                )
                                if (!subLabel.isNullOrBlank()) {
                                    Text(
                                        subLabel,
                                        fontSize = 9.sp,
                                        lineHeight = 12.sp,
                                        maxLines = 1,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                                    if (holiday != null) {
                                        Text(
                                            if (holiday.type == "workday") "班" else "休",
                                            fontSize = 10.sp,
                                            lineHeight = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (holiday.type == "workday") MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
                                        )
                                    }
                                    if (hasEvents) Text("●", fontSize = 8.sp, lineHeight = 10.sp, color = MaterialTheme.colorScheme.primary)
                                }
                            }
                        }
                    } else {
                        Box(Modifier.weight(1f).height(82.dp))
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Text("$dateStr 的安排", fontWeight = FontWeight.Bold, fontSize = 16.sp)
        val selectedHoliday = if (store.showFestivals) store.holidays[dateStr] else null
        if (selectedHoliday != null) {
            val isWorkday = selectedHoliday.type == "workday"
            Text(
                "${selectedHoliday.name} · ${if (isWorkday) "调休上班" else "放假"}",
                fontSize = 12.sp,
                color = if (isWorkday) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
            )
        }
        val selectedLunar = store.lunarByDate[dateStr]
        if (selectedLunar != null && (store.showLunar || store.showJieQi)) {
            val parts = mutableListOf<String>()
            if (store.showLunar) parts.add("农历${selectedLunar.lunarMonth}${selectedLunar.lunarDay}")
            if (store.showJieQi && selectedLunar.jieQi.isNotBlank()) parts.add("节气 ${selectedLunar.jieQi}")
            if (store.showFestivals && selectedLunar.festivals.isNotEmpty()) parts.add(selectedLunar.festivals.joinToString(" · "))
            if (parts.isNotEmpty()) {
                Text(parts.joinToString(" · "), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        dayEvents.forEach { e ->
            Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(if (e.allDay) "全天" else e.start, fontSize = 12.sp, color = MaterialTheme.colorScheme.primary, modifier = Modifier.width(48.dp))
                Text(e.title, Modifier.weight(1f))
                TextButton(onClick = { store.deleteEvent(e.id); onSync() }) { Text("删除", fontSize = 12.sp) }
            }
        }
        Button(onClick = { showEventDialog = true }, Modifier.fillMaxWidth()) { Text("+ 在 $dateStr 添加日程") }

        Spacer(Modifier.height(14.dp))
        Text("当日备注", fontWeight = FontWeight.Bold)
        OutlinedTextField(dayText, { dayText = it }, Modifier.fillMaxWidth(), minLines = 2, placeholder = { Text("写下这一天的记录、待办或心情…") })
        Spacer(Modifier.height(4.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { store.saveDayNote(dateStr, dayText); onSync(); store.setNotice("") }, Modifier.weight(1f)) { Text("保存当日备注") }
            if (hasDayNote) TextButton(onClick = { store.deleteDayNote(dateStr); onSync() }) { Text("删除") }
        }

        Spacer(Modifier.height(10.dp))
        Text("周备注 · $weekKey", fontWeight = FontWeight.Bold)
        OutlinedTextField(weekText, { weekText = it }, Modifier.fillMaxWidth(), minLines = 2, placeholder = { Text("本周想法、重点或复盘…") })
        Spacer(Modifier.height(4.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { store.saveWeekNote(weekKey, weekText); onSync() }, Modifier.weight(1f)) { Text("保存周备注") }
            if (hasWeekNote) TextButton(onClick = { store.deleteWeekNote(weekKey); onSync() }) { Text("删除") }
        }
        Spacer(Modifier.height(16.dp))
    }
    if (showEventDialog) {
        EventDialog(store, null, dateStr) { showEventDialog = false; onSync() }
    }
}

@Composable
private fun EventDialog(store: AppStore, initial: EventItem?, defaultDate: String, onDismiss: () -> Unit) {
    var title by remember { mutableStateOf(initial?.title ?: "") }
    var date by remember { mutableStateOf(initial?.date ?: defaultDate) }
    var allDay by remember { mutableStateOf(initial?.allDay ?: false) }
    var start by remember { mutableStateOf(initial?.start ?: "09:00") }
    var end by remember { mutableStateOf(initial?.end ?: "10:00") }
    var notes by remember { mutableStateOf(initial?.notes ?: "") }
    var reminderMin by remember { mutableStateOf<Int?>(if (initial != null) initial.reminderMin else 15) }
    var menu by remember { mutableStateOf(false) }
    val options = listOf<Pair<String, Int?>>("不提醒" to null, "准时提醒" to 0, "提前 5 分钟" to 5, "提前 15 分钟" to 15, "提前 30 分钟" to 30, "提前 60 分钟" to 60)
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) "新建日程" else "编辑日程") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth(), label = { Text("标题") }, singleLine = true)
                OutlinedTextField(date, { date = it }, Modifier.fillMaxWidth(), label = { Text("日期 yyyy-MM-dd") }, singleLine = true)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("全天", Modifier.weight(1f)); Switch(allDay, { allDay = it })
                }
                if (!allDay) {
                    Row {
                        OutlinedTextField(start, { start = it }, Modifier.weight(1f), label = { Text("开始 HH:mm") }, singleLine = true)
                        Spacer(Modifier.width(8.dp))
                        OutlinedTextField(end, { end = it }, Modifier.weight(1f), label = { Text("结束 HH:mm") }, singleLine = true)
                    }
                }
                OutlinedTextField(notes, { notes = it }, Modifier.fillMaxWidth(), label = { Text("备注") }, minLines = 2)
                Spacer(Modifier.height(8.dp))
                Box {
                    OutlinedButton(onClick = { menu = true }, Modifier.fillMaxWidth()) { Text("提醒：" + (options.firstOrNull { it.second == reminderMin }?.first ?: "不提醒")) }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        options.forEach { (label, value) -> DropdownMenuItem(text = { Text(label) }, onClick = { reminderMin = value; menu = false }) }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                if (title.isBlank() || date.isBlank()) { store.setNotice("标题和日期不能为空"); return@Button }
                store.saveEvent(
                    EventItem(
                        id = initial?.id ?: UUID.randomUUID().toString(), date = date.trim(), title = title.trim(),
                        allDay = allDay, start = start.trim(), end = end.trim(), notes = notes.trim(), reminderMin = reminderMin
                    )
                )
                onDismiss()
            }) { Text("保存") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } }
    )
}

@Composable
private fun ScheduleTab(store: AppStore, onSync: () -> Unit) {
    var showDialog by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<EventItem?>(null) }
    val list = store.events.filter { it.deletedAt == null }.sortedWith(compareBy({ it.date }, { it.start }))
    Column(Modifier.fillMaxSize().padding(14.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("我的日程（${list.size}）", fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Button(onClick = { editing = null; showDialog = true }) { Text("+ 新建日程") }
        }
        Spacer(Modifier.height(8.dp))
        if (list.isEmpty()) Text("还没有日程，点击右上角新建一个吧。", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Column(Modifier.verticalScroll(rememberScrollState())) {
            list.forEach { e ->
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(e.title, fontWeight = FontWeight.Bold)
                            Text("${e.date} · ${if (e.allDay) "全天" else "${e.start}–${e.end}"}" + (e.reminderMin?.let { " · 提醒：${it}分钟前" } ?: ""), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (e.notes.isNotBlank()) Text(e.notes, fontSize = 13.sp)
                        }
                        TextButton(onClick = { editing = e; showDialog = true }) { Text("编辑") }
                        TextButton(onClick = { store.deleteEvent(e.id); onSync() }) { Text("删除") }
                    }
                }
            }
        }
    }
    if (showDialog) {
        EventDialog(store, editing, editing?.date ?: LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE)) { showDialog = false; onSync() }
    }
}

@Composable
private fun NotesTab(store: AppStore, onSync: () -> Unit) {
    val scope = rememberCoroutineScope()
    var editing by remember { mutableStateOf<PageItem?>(null) }
    var showDialog by remember { mutableStateOf(false) }
    var title by remember { mutableStateOf("") }
    var content by remember { mutableStateOf("") }
    val list = store.pages.filter { it.deletedAt == null }.sortedByDescending { it.updatedAt }
    Column(Modifier.fillMaxSize().padding(14.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("独立笔记（${list.size}）", fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Button(onClick = { title = ""; content = ""; showDialog = true }) { Text("+ 新建笔记") }
        }
        Spacer(Modifier.height(8.dp))
        if (list.isEmpty()) Text("还没有笔记，试试记录一个想法。", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Column(Modifier.verticalScroll(rememberScrollState())) {
            list.forEach { p ->
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text(p.title.ifBlank { "无标题笔记" }, fontWeight = FontWeight.Bold)
                        Text(p.content.take(120), fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Row {
                            TextButton(onClick = { editing = p; title = p.title; content = p.content; showDialog = true }) { Text("编辑") }
                            TextButton(onClick = { store.deletePage(p.id); onSync() }) { Text("删除") }
                        }
                    }
                }
            }
        }
    }
    if (showDialog) {
        AlertDialog(
            onDismissRequest = { showDialog = false },
            title = { Text(if (editing == null) "新建笔记" else "编辑笔记") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    OutlinedTextField(title, { title = it }, Modifier.fillMaxWidth(), label = { Text("标题") }, singleLine = true)
                    OutlinedTextField(content, { content = it }, Modifier.fillMaxWidth(), label = { Text("正文（支持 Markdown 纯文本）") }, minLines = 6)
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (title.isBlank() && content.isBlank()) { showDialog = false; return@Button }
                    val base = editing
                    store.savePage(base?.copy(title = title.trim(), content = content) ?: PageItem(title = title.trim().ifBlank { "无标题笔记" }, content = content))
                    showDialog = false; onSync()
                }) { Text("保存") }
            },
            dismissButton = { TextButton(onClick = { showDialog = false }) { Text("取消") } }
        )
    }
}

@Composable
private fun FamilyTab(store: AppStore, scope: kotlinx.coroutines.CoroutineScope, onSync: () -> Unit) {
    var inviteCode by remember { mutableStateOf("") }
    var inviteError by remember { mutableStateOf("") }
    var actionError by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf<Pair<String, MemberItem>?>(null) }
    LaunchedEffect(store.workspaceId) {
        if (store.workspaceId.isNotBlank()) { store.refreshMembers(); store.refreshInvites() }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Text("家庭空间", fontSize = 20.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(6.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(14.dp)) {
                Text(store.workspaceName.ifBlank { "我的家庭空间" }, fontWeight = FontWeight.Bold)
                Text("空间 ID：${store.workspaceId}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(8.dp))
                Row {
                    Button(onClick = onSync, enabled = !store.syncBusy) { Text(if (store.syncBusy) "同步中…" else "立即同步") }
                    Spacer(Modifier.width(8.dp))
                    OutlinedButton(onClick = { store.setNotice(""); scope.launch { store.refreshMembers(); store.refreshInvites() } }) { Text("刷新成员") }
                }
                if (store.syncMessage.isNotBlank()) Text(store.syncMessage, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Spacer(Modifier.height(12.dp))
        Text("成员（${store.members.size}）", fontWeight = FontWeight.Bold)
        if (store.members.isEmpty()) Text("暂无成员信息，点击刷新成员。", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        store.members.forEach { m ->
            Card(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                Column(Modifier.padding(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(m.displayName.ifBlank { m.userId.take(8) } + if (m.userId == store.userId) "（我）" else "", Modifier.weight(1f))
                        AssistChip(onClick = {}, label = { Text(if (m.role == "owner") "所有者" else if (m.role == "admin") "管理员" else "成员") })
                    }
                    if (store.isOwner && m.userId != store.userId) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            TextButton(onClick = { actionError = ""; confirm = "transfer" to m }) { Text("设为所有者", fontSize = 12.sp) }
                            TextButton(onClick = { actionError = ""; confirm = "remove" to m }) { Text("移除", fontSize = 12.sp) }
                        }
                    }
                }
            }
        }
        if (actionError.isNotBlank()) Text(actionError, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
        Spacer(Modifier.height(14.dp))
        Text("邀请家人加入", fontWeight = FontWeight.Bold)
        Text("邀请码 24 小时内有效，仅可使用一次。复制后发送给家人，对方在登录后选择「输入邀请码加入」。", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(8.dp))
        Button(onClick = {
            if (busy) return@Button
            busy = true; inviteError = ""; actionError = ""; scope.launch {
                val (code, err) = store.createInvite()
                if (err != null) inviteError = err
                if (code != null) inviteCode = code
                busy = false
            }
        }, enabled = !busy) { Text(if (busy) "生成中…" else "生成邀请码") }
        if (inviteError.isNotBlank()) Text(inviteError, color = MaterialTheme.colorScheme.error, fontSize = 13.sp)
        if (inviteCode.isNotBlank()) {
            Spacer(Modifier.height(8.dp))
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp)) {
                    Text("邀请码（长按选择复制）", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    SelectionContainer { Text(inviteCode, fontSize = 24.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp) }
                }
            }
        }
        if (store.isOwner) {
            val activeInvites = store.invites.filter { it.revokedAt == null && it.usedAt == null }
            Spacer(Modifier.height(14.dp))
            Text("未使用的邀请（${activeInvites.size}）", fontWeight = FontWeight.Bold)
            if (activeInvites.isEmpty()) Text("暂无未使用的邀请码。", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            activeInvites.forEach { inv ->
                Card(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                    Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(inv.code, fontWeight = FontWeight.Bold, fontSize = 16.sp, letterSpacing = 1.sp)
                            Text("过期时间（UTC）：${inv.expiresAt.take(19).replace('T', ' ')}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        TextButton(onClick = {
                            scope.launch {
                                actionError = ""
                                val err = store.revokeInvite(inv.inviteId)
                                if (err != null) actionError = err
                            }
                        }) { Text("撤销") }
                    }
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        Text("同步范围：日程、当日备注、周备注、独立笔记（本地修改后自动同步，前台每 60 秒 / 后台约每 15 分钟检查一次）。", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    if (confirm != null) {
        val (action, target) = confirm!!
        val targetName = target.displayName.ifBlank { target.userId.take(8) }
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text(if (action == "transfer") "转让所有者" else "移除成员") },
            text = { Text(if (action == "transfer") "确定把家庭空间的所有者转让给 $targetName 吗？转让后你的角色将变为管理员。" else "确定将 $targetName 移出家庭空间吗？") },
            confirmButton = {
                Button(onClick = {
                    val c = confirm
                    confirm = null
                    if (c != null) {
                        scope.launch {
                            actionError = ""
                            val err = if (c.first == "transfer") store.transferOwner(c.second.userId) else store.removeMember(c.second.userId)
                            if (err != null) actionError = err
                        }
                    }
                }) { Text("确定") }
            },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("取消") } }
        )
    }
}

@Composable
private fun SettingsTab(store: AppStore, scope: kotlinx.coroutines.CoroutineScope) {
    val context = LocalContext.current
    var lastNotifText by remember { mutableStateOf("") }
    var showRecycle by remember { mutableStateOf(false) }
    var purgeError by remember { mutableStateOf("") }
    var updateText by remember { mutableStateOf("") }
    var updateUrl by remember { mutableStateOf<String?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        lastNotifText = if (granted) "已获得通知权限" else "未授予通知权限，提醒可能无法显示"
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp)) {
        Text("设置", fontSize = 20.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        Card(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(14.dp)) {
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("界面语言", fontWeight = FontWeight.Bold); Text("与桌面端同步", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    if (store.language == "zh") Button(onClick = { store.updateLanguage("zh") }) { Text("简体中文") } else OutlinedButton(onClick = { store.updateLanguage("zh") }) { Text("简体中文") }
                    Spacer(Modifier.width(6.dp))
                    if (store.language == "en") Button(onClick = { store.updateLanguage("en") }) { Text("English") } else OutlinedButton(onClick = { store.updateLanguage("en") }) { Text("English") }
                }
                HorizontalDivider()
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("深色主题", fontWeight = FontWeight.Bold); Text("莫兰迪灰绿配色", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    Switch(store.darkTheme, { store.toggleTheme() })
                }
                HorizontalDivider()
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("每周起始日", fontWeight = FontWeight.Bold); Text("与桌面端同步", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    if (store.weekStart == 1) Button(onClick = { store.updateWeekStart(1) }) { Text("周一") } else OutlinedButton(onClick = { store.updateWeekStart(1) }) { Text("周一") }
                    Spacer(Modifier.width(6.dp))
                    if (store.weekStart == 0) Button(onClick = { store.updateWeekStart(0) }) { Text("周日") } else OutlinedButton(onClick = { store.updateWeekStart(0) }) { Text("周日") }
                }
                HorizontalDivider()
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("显示节假日", fontWeight = FontWeight.Bold); Text("同步官方节假日与调休上班标记", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    Switch(store.showFestivals, { store.updateShowFestivals(it) })
                }
                HorizontalDivider()
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("显示农历", fontWeight = FontWeight.Bold); Text("日期格下方显示农历日期", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    Switch(store.showLunar, { store.updateShowLunar(it) })
                }
                HorizontalDivider()
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("显示二十四节气", fontWeight = FontWeight.Bold); Text("节气日优先显示节气名称", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    Switch(store.showJieQi, { store.updateShowJieQi(it) })
                }
                HorizontalDivider()
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("日程提醒通知权限", fontWeight = FontWeight.Bold); Text(if (lastNotifText.isNotBlank()) lastNotifText else "Android 13+ 需要授权通知才能弹提醒", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    OutlinedButton(onClick = {
                        launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }) { Text("授权") }
                }
                HorizontalDivider()
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("电池优化与后台运行", fontWeight = FontWeight.Bold); Text("若定时提醒或后台同步被系统拦截，请在系统设置中将本应用设为「不限制 / 允许后台运行」", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    OutlinedButton(onClick = {
                        try {
                            context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                        } catch (_: Exception) {
                            try {
                                context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
                            } catch (_: Exception) { }
                        }
                    }) { Text("打开设置") }
                }
                HorizontalDivider()
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text("账户与同步", fontWeight = FontWeight.Bold); Text("${store.email}\n${store.workspaceName}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    Button(onClick = { scope.launch { store.syncNow() } }, enabled = !store.syncBusy) { Text(if (store.syncBusy) "同步中" else "立即同步") }
                }
                HorizontalDivider()
                Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("检查更新", fontWeight = FontWeight.Bold)
                        Text(if (updateText.isBlank()) "从 GitHub / Gitee Release 获取最新版本" else updateText, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (updateUrl != null) {
                        OutlinedButton(onClick = {
                            try { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(updateUrl))) } catch (_: Exception) { }
                        }) { Text("前往下载") }
                        Spacer(Modifier.width(6.dp))
                    }
                    OutlinedButton(onClick = {
                        updateText = "正在检查…"; updateUrl = null
                        scope.launch {
                            val r = store.checkUpdate()
                            updateText = r.message
                            updateUrl = if (r.hasUpdate) r.url else null
                        }
                    }) { Text("检查") }
                }
                HorizontalDivider()
                Text("上次同步：${store.lastSync.ifBlank { "尚未同步" }}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Spacer(Modifier.height(12.dp))
        Card(Modifier.fillMaxWidth()) {
            Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("回收站（${store.recycleEntries().size}）", fontWeight = FontWeight.Bold)
                    Text("已删除的日程、笔记和备注会保留 30 天，可恢复或彻底删除。", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                OutlinedButton(onClick = { purgeError = ""; showRecycle = true }) { Text("打开") }
            }
        }
        Spacer(Modifier.height(12.dp))
        OutlinedButton(onClick = { store.signOut() }, Modifier.fillMaxWidth()) { Text("退出登录") }
        Spacer(Modifier.height(14.dp))
        Text("2027 日历记事本 Android ${BuildConfig.VERSION_NAME} · 本地 Room 数据库 + Supabase 家庭空间同步", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    if (showRecycle) {
        val entries = store.recycleEntries()
        AlertDialog(
            onDismissRequest = { showRecycle = false },
            title = { Text("回收站") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    if (entries.isEmpty()) Text("回收站是空的。删除的日程和笔记会在这里保留 30 天。")
                    if (purgeError.isNotBlank()) Text(purgeError, color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
                    entries.forEach { item ->
                        Card(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                            Column(Modifier.padding(10.dp)) {
                                Text(item.title, fontWeight = FontWeight.Bold)
                                Text(item.detail + " · 删除于 " + item.deletedAt.take(16).replace('T', ' '), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                                    TextButton(onClick = { store.restoreItem(item.kind, item.id) }) { Text("恢复") }
                                    TextButton(onClick = {
                                        scope.launch {
                                            purgeError = ""
                                            val err = store.purgePermanently(item.kind, item.id)
                                            if (err != null) purgeError = "彻底删除失败：$err"
                                        }
                                    }) { Text("彻底删除") }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { showRecycle = false }) { Text("关闭") } }
        )
    }
}
