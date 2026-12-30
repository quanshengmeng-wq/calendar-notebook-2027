package com.personal.calendarnotebook2027

import org.json.JSONArray
import org.json.JSONObject

/**
 * Parses the pre-1.5 SharedPreferences JSON payload (events/pages/day_notes/week_notes)
 * into the in-memory models. Kept as pure functions so first-run migration can be unit tested
 * on the JVM without Android/Room.
 */
object LegacyLocalParser {
    private fun parseArray(text: String?): List<JSONObject> {
        return try {
            val arr = JSONArray(text ?: "[]")
            (0 until arr.length()).map { arr.getJSONObject(it) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun parseEvents(text: String?): List<EventItem> = parseArray(text).map { e ->
        EventItem(
            id = e.str("id"),
            date = e.str("date"),
            title = e.str("title"),
            allDay = e.optBoolean("allDay", false),
            start = e.str("start"),
            end = e.str("end"),
            notes = e.str("notes"),
            reminderMin = if (e.isNull("reminderMin")) null else e.optInt("reminderMin"),
            updatedAt = e.str("updatedAt"),
            deletedAt = e.nullableStr("deletedAt"),
            dirty = e.optBoolean("dirty", false)
        )
    }

    fun parsePages(text: String?): List<PageItem> = parseArray(text).map { p ->
        PageItem(
            p.str("id"), p.str("title"), p.str("content"), p.str("updatedAt"),
            p.nullableStr("deletedAt"), p.optBoolean("dirty", false)
        )
    }

    fun parseDayNotes(text: String?): List<DayNoteItem> = parseArray(text).map { d ->
        DayNoteItem(
            d.str("id"), d.str("date"), d.str("content"), d.str("updatedAt"),
            d.nullableStr("deletedAt"), d.optBoolean("dirty", false)
        )
    }

    fun parseWeekNotes(text: String?): List<WeekNoteItem> = parseArray(text).map { w ->
        WeekNoteItem(
            w.str("id"), w.str("weekKey"), w.str("content"), w.str("updatedAt"),
            w.nullableStr("deletedAt"), w.optBoolean("dirty", false)
        )
    }
}
