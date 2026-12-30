package com.personal.calendarnotebook2027

/** 纯规则函数，供 Android 同步逻辑与 JVM 单元测试共用。 */
internal object SyncRules {
    /** PostgREST upsert 的 on_conflict 列集合，必须与 Supabase 唯一约束一致。 */
    fun onConflictColumn(table: String): String = when (table) {
        "day_notes" -> "workspace_id,date"
        "week_notes" -> "workspace_id,week_key"
        "workspace_settings" -> "workspace_id,key"
        "workspace_holidays" -> "workspace_id"
        else -> "id"
    }

    /** 日/周备注发生较新远端覆盖时，将本地内容另存为独立笔记而不是写入非法的 date/week_key。 */
    fun conflictPageTitle(kind: String, key: String): String = "$kind $key 冲突副本"
}
