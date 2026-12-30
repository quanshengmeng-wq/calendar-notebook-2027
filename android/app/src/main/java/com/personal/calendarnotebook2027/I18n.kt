package com.personal.calendarnotebook2027

import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit

/** Android 端界面语言（"zh" / "en"），与桌面端 settings.language 同步。 */
object I18n {
    var language: String by mutableStateOf("zh")

    private val static: Map<String, String> = mapOf(
        "2027 日历记事本" to "2027 Calendar Notebook",
        "云端家庭空间 · 多设备同步" to "Cloud family workspace · Multi-device sync",
        "云端功能尚未配置：构建时缺少 Supabase URL / publishable key（.env.local）。" to "Cloud not configured: missing Supabase URL / publishable key (.env.local) at build time.",
        "邮箱" to "Email",
        "密码（至少 6 位）" to "Password (at least 6 characters)",
        "请输入有效邮箱和至少 6 位密码" to "Enter a valid email and a password of at least 6 characters",
        "请稍候…" to "Please wait…",
        "登录" to "Sign in",
        "注册新账户" to "Create account",
        "登录后可在多台设备间同步家庭日程、备注和笔记；本机离线时仍可正常使用。" to "Sign in to sync family events, notes and pages across devices; offline use still works.",
        "加入家庭空间" to "Join a family workspace",
        "创建新的家庭空间" to "Create a new family workspace",
        "家庭名称" to "Workspace name",
        "创建家庭空间" to "Create workspace",
        "输入邀请码加入" to "Join with an invite code",
        "16 位邀请码" to "16-character invite code",
        "请输入邀请码" to "Enter an invite code",
        "退出登录" to "Sign out",
        "正在检查家庭空间…" to "Checking your family workspace…",
        "刷新家庭空间状态" to "Refresh workspace status",
        "未找到已加入的家庭空间，请输入邀请码或创建家庭空间。" to "No joined workspace found. Enter an invite code or create a workspace.",
        "该账号已加入家庭空间" to "This account is already in a family workspace.",
        "邀请码不正确，请核对 16 位邀请码" to "Invalid invite code. Check the 16-character code.",
        "该邀请码已被使用" to "This invite code has already been used.",
        "该邀请码已被撤销" to "This invite code has been revoked.",
        "该邀请码已过期（有效期 24 小时），请让管理员重新生成" to "This invite code has expired (valid for 24 hours). Ask the owner for a new one.",
        "登录已过期，请退出后重新登录" to "Your sign-in has expired. Sign out and sign in again.",
        "该账号已在家庭空间中，但读取空间信息失败，请点击“刷新家庭空间状态”重试。" to "This account is already in a family workspace, but reading it failed. Tap Refresh workspace status to retry.",
        "读取家庭空间失败，请检查网络后重试" to "Failed to read your family workspace. Check your network and retry.",
        "登录信息不完整，请退出登录后重新登录" to "Sign-in data is incomplete. Sign out and sign in again.",
        "空间信息异常" to "Workspace data is invalid.",
        "网络异常" to "Network error",
        "日历" to "Calendar",
        "日程" to "Events",
        "笔记" to "Notes",
        "家庭" to "Family",
        "设置" to "Settings",
        "尚未同步" to "Not synced yet",
        "上次同步 " to "Last sync ",
        "同步中" to "Syncing",
        "同步" to "Sync",
        "关闭" to "Close",
        "‹ 上个月" to "‹ Prev month",
        "下个月 ›" to "Next month ›",
        "日" to "Su", "一" to "Mo", "二" to "Tu", "三" to "We", "四" to "Th", "五" to "Fr", "六" to "Sa",
        "班" to "Work",
        "休" to "Off",
        "调休上班" to "Adjusted workday",
        "放假" to "Holiday",
        "全天" to "All day",
        "删除" to "Delete",
        "当日备注" to "Day note",
        "写下这一天的记录、待办或心情…" to "Write down today's notes, to-dos or mood…",
        "保存当日备注" to "Save day note",
        "本周想法、重点或复盘…" to "Ideas, priorities or review for this week…",
        "保存周备注" to "Save week note",
        "不提醒" to "No reminder",
        "准时提醒" to "At time",
        "提前 5 分钟" to "5 min before",
        "提前 15 分钟" to "15 min before",
        "提前 30 分钟" to "30 min before",
        "提前 60 分钟" to "60 min before",
        "新建日程" to "New event",
        "编辑日程" to "Edit event",
        "标题" to "Title",
        "日期 yyyy-MM-dd" to "Date yyyy-MM-dd",
        "开始 HH:mm" to "Start HH:mm",
        "结束 HH:mm" to "End HH:mm",
        "备注" to "Notes",
        "提醒：" to "Reminder: ",
        "标题和日期不能为空" to "Title and date are required",
        "保存" to "Save",
        "取消" to "Cancel",
        "+ 新建日程" to "+ New event",
        "还没有日程，点击右上角新建一个吧。" to "No events yet. Tap “New event” in the top right.",
        "编辑" to "Edit",
        "+ 新建笔记" to "+ New note",
        "还没有笔记，试试记录一个想法。" to "No notes yet. Try writing down an idea.",
        "无标题笔记" to "Untitled note",
        "新建笔记" to "New note",
        "编辑笔记" to "Edit note",
        "正文（支持 Markdown 纯文本）" to "Content (plain text with Markdown)",
        "家庭空间" to "Family workspace",
        "我的家庭空间" to "My family workspace",
        "同步中…" to "Syncing…",
        "立即同步" to "Sync now",
        "刷新成员" to "Refresh members",
        "暂无成员信息，点击刷新成员。" to "No member info. Tap Refresh members.",
        "（我）" to " (me)",
        "所有者" to "Owner",
        "管理员" to "Admin",
        "成员" to "Member",
        "设为所有者" to "Make owner",
        "移除" to "Remove",
        "邀请家人加入" to "Invite family members",
        "邀请码 24 小时内有效，仅可使用一次。复制后发送给家人，对方在登录后选择「输入邀请码加入」。" to "Invite codes are valid for 24 hours and can be used once. Copy and send it to your family; after signing in they choose “Join with an invite code”.",
        "生成中…" to "Generating…",
        "生成邀请码" to "Generate invite code",
        "邀请码（长按选择复制）" to "Invite code (long-press to select and copy)",
        "暂无未使用的邀请码。" to "No active invite codes.",
        "撤销" to "Revoke",
        "同步范围：日程、当日备注、周备注、独立笔记（本地修改后自动同步，前台每 60 秒 / 后台约每 15 分钟检查一次）。" to "Synced: events, day notes, week notes and notes (local edits sync automatically; checked every 60 s in foreground and about every 15 min in background).",
        "转让所有者" to "Transfer ownership",
        "移除成员" to "Remove member",
        "确定" to "Confirm",
        "已获得通知权限" to "Notification permission granted",
        "未授予通知权限，提醒可能无法显示" to "Notification permission not granted; reminders may not appear",
        "深色主题" to "Dark theme",
        "莫兰迪灰绿配色" to "Morandi sage palette",
        "每周起始日" to "First day of week",
        "与桌面端同步" to "Synced with desktop",
        "周一" to "Mon",
        "周日" to "Sun",
        "显示节假日" to "Show holidays",
        "同步官方节假日与调休上班标记" to "Sync official holidays and adjusted workdays",
        "显示农历" to "Show lunar dates",
        "日期格下方显示农历日期" to "Show lunar date under each day",
        "显示二十四节气" to "Show 24 solar terms",
        "节气日优先显示节气名称" to "Show solar term name on term days",
        "日程提醒通知权限" to "Event reminder notifications",
        "Android 13+ 需要授权通知才能弹提醒" to "Android 13+ requires notification permission for reminders",
        "授权" to "Grant",
        "电池优化与后台运行" to "Battery optimization & background",
        "若定时提醒或后台同步被系统拦截，请在系统设置中将本应用设为「不限制 / 允许后台运行」" to "If reminders or background sync are blocked, set this app to Unrestricted / allow background activity in system settings.",
        "打开设置" to "Open settings",
        "账户与同步" to "Account & sync",
        "检查更新" to "Check for updates",
        "从 GitHub / Gitee Release 获取最新版本" to "Get the latest version from GitHub / Gitee Releases",
        "前往下载" to "Download",
        "正在检查…" to "Checking…",
        "检查" to "Check",
        "已删除的日程、笔记和备注会保留 30 天，可恢复或彻底删除。" to "Deleted events, notes and memos are kept for 30 days; you can restore or permanently delete them.",
        "打开" to "Open",
        "2027 日历记事本 Android 1.6.0 · 本地 Room 数据库 + Supabase 家庭空间同步" to "2027 Calendar Notebook Android 1.6.0 · Local Room database + Supabase family sync",
        "回收站" to "Recycle bin",
        "回收站是空的。删除的日程和笔记会在这里保留 30 天。" to "Recycle bin is empty. Deleted events and notes are kept here for 30 days.",
        "恢复" to "Restore",
        "彻底删除" to "Delete permanently",
        "界面语言" to "Interface language",
        "简体中文" to "简体中文",
        "English" to "English",
        "检查更新失败：无法访问更新源（网络不可用或仓库尚未发布 Release）。" to "Update check failed: cannot reach update source (network unavailable or no Release published).",
        "注册成功，请前往邮箱点击确认链接，然后回来登录。" to "Registration successful. Check your email for the confirmation link, then sign in.",
        "邮箱或密码不正确。" to "Incorrect email or password.",
        "开启" to "Enable"
    )

    private val patterns: List<Pair<Regex, (MatchResult) -> String>> = listOf(
        Regex("^已登录：(.+)$") to { m -> "Signed in: ${m.groupValues[1]}" },
        Regex("^(\\d+) 年 (\\d+) 月$") to { m -> "Month ${m.groupValues[2]}, ${m.groupValues[1]}" },
        Regex("^(.+) 的安排$") to { m -> "Schedule for ${m.groupValues[1]}" },
        Regex("^农历(.+)$") to { m -> "Lunar ${m.groupValues[1]}" },
        Regex("^节气 (.+)$") to { m -> "Solar term ${m.groupValues[1]}" },
        Regex("^\\+ 在 (.+) 添加日程$") to { m -> "+ Add event on ${m.groupValues[1]}" },
        Regex("^周备注 · (.+)$") to { m -> "Week note · ${m.groupValues[1]}" },
        Regex("^我的日程（(\\d+)）$") to { m -> "My events (${m.groupValues[1]})" },
        Regex("^独立笔记（(\\d+)）$") to { m -> "Notes (${m.groupValues[1]})" },
        Regex("^空间 ID：(.+)$") to { m -> "Workspace ID: ${m.groupValues[1]}" },
        Regex("^成员（(\\d+)）$") to { m -> "Members (${m.groupValues[1]})" },
        Regex("^未使用的邀请（(\\d+)）$") to { m -> "Active invites (${m.groupValues[1]})" },
        Regex("^过期时间（UTC）：(.+)$") to { m -> "Expires (UTC): ${m.groupValues[1]}" },
        Regex("^回收站（(\\d+)）$") to { m -> "Recycle bin (${m.groupValues[1]})" },
        Regex("^上次同步：(.*)$") to { m -> "Last sync: ${m.groupValues[1]}" },
        Regex("^上次同步 (.+)$") to { m -> "Last sync ${m.groupValues[1]}" },
        Regex("^发现新版本 (.+)（当前 (.+)）$") to { m -> "New version ${m.groupValues[1]} available (current ${m.groupValues[2]})" },
        Regex("^已是最新版本（当前 (.+)，最新 (.+)）$") to { m -> "Up to date (current ${m.groupValues[1]}, latest ${m.groupValues[2]})" },
        Regex("^彻底删除失败：(.+)$") to { m -> "Permanent delete failed: ${m.groupValues[1]}" }
    )

    private val fragments: List<Pair<String, String>> = listOf(
        " · 提醒：" to " · Reminder: ",
        "分钟前" to " min before",
        " · 删除于 " to " · Deleted ",
        "（冲突副本）" to " (conflict copy)"
    )

    fun translate(text: String): String {
        if (language != "en" || text.isEmpty()) return text
        static[text]?.let { return it }
        var out = text
        for ((regex, build) in patterns) {
            val m = regex.matchEntire(out)
            if (m != null) return build(m)
        }
        for ((from, to) in fragments) out = out.replace(from, to)
        return out
    }
}

/**
 * 包内 Composable Text：不改变 Material3 调用参数，仅在英文界面时翻译最终显示文本。
 * 同包声明优先于 MainActivity 中的 material3.* 通配导入。
 */
@Composable
fun Text(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    fontSize: TextUnit = TextUnit.Unspecified,
    fontStyle: FontStyle? = null,
    fontWeight: FontWeight? = null,
    fontFamily: FontFamily? = null,
    letterSpacing: TextUnit = TextUnit.Unspecified,
    textDecoration: TextDecoration? = null,
    textAlign: TextAlign? = null,
    lineHeight: TextUnit = TextUnit.Unspecified,
    overflow: TextOverflow = TextOverflow.Clip,
    softWrap: Boolean = true,
    maxLines: Int = Int.MAX_VALUE,
    minLines: Int = 1,
    onTextLayout: ((TextLayoutResult) -> Unit)? = null,
    style: TextStyle = LocalTextStyle.current
) {
    androidx.compose.material3.Text(
        text = I18n.translate(text),
        modifier = modifier,
        color = color,
        fontSize = fontSize,
        fontStyle = fontStyle,
        fontWeight = fontWeight,
        fontFamily = fontFamily,
        letterSpacing = letterSpacing,
        textDecoration = textDecoration,
        textAlign = textAlign,
        lineHeight = lineHeight,
        overflow = overflow,
        softWrap = softWrap,
        maxLines = maxLines,
        minLines = minLines,
        onTextLayout = onTextLayout,
        style = style
    )
}
