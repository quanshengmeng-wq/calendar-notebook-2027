package com.personal.calendarnotebook2027

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LegacyLocalParserTest {
    @Test fun parsesLegacyEventFieldsIncludingNullReminderAndTombstone() {
        val json = """[
            {"id":"e1","date":"2027-01-15","title":"开会","allDay":true,"start":"09:30","end":"10:45","notes":"带上资料","reminderMin":15,"updatedAt":"2026-12-31T00:00:00.000Z","deletedAt":null,"dirty":true},
            {"id":"e2","date":"2027-01-16","title":"已删除","allDay":false,"start":"08:00","end":"09:00","notes":"","reminderMin":null,"updatedAt":"2026-12-30T00:00:00.000Z","deletedAt":"2026-12-30T01:00:00.000Z","dirty":false}
        ]"""
        val events = LegacyLocalParser.parseEvents(json)
        assertEquals(2, events.size)
        val first = events[0]
        assertEquals("e1", first.id)
        assertEquals("2027-01-15", first.date)
        assertEquals("开会", first.title)
        assertTrue(first.allDay)
        assertEquals("09:30", first.start)
        assertEquals("10:45", first.end)
        assertEquals("带上资料", first.notes)
        assertEquals(15, first.reminderMin)
        assertNull(first.deletedAt)
        assertTrue(first.dirty)
        val second = events[1]
        assertNull(second.reminderMin)
        assertEquals("2026-12-30T01:00:00.000Z", second.deletedAt)
        assertFalse(second.dirty)
    }

    @Test fun parsesPagesDayNotesAndWeekNotes() {
        val pages = LegacyLocalParser.parsePages("""[{"id":"p1","title":"灵感","content":"笔记内容","updatedAt":"2026-12-31T00:00:00.000Z","deletedAt":null,"dirty":false}]""")
        assertEquals(1, pages.size)
        assertEquals("p1", pages[0].id)
        assertEquals("灵感", pages[0].title)
        assertEquals("笔记内容", pages[0].content)
        assertNull(pages[0].deletedAt)
        assertFalse(pages[0].dirty)

        val days = LegacyLocalParser.parseDayNotes("""[{"id":"d1","date":"2027-01-15","content":"日备注","updatedAt":"t1","deletedAt":"t2","dirty":true}]""")
        assertEquals(DayNoteItem("d1", "2027-01-15", "日备注", "t1", "t2", true), days.single())

        val weeks = LegacyLocalParser.parseWeekNotes("""[{"id":"w1","weekKey":"2027-01-11","content":"周备注","updatedAt":"t3","deletedAt":null,"dirty":false}]""")
        assertEquals(WeekNoteItem("w1", "2027-01-11", "周备注", "t3", null, false), weeks.single())
    }

    @Test fun emptyNullAndMalformedJsonYieldEmptyLists() {
        assertTrue(LegacyLocalParser.parseEvents(null).isEmpty())
        assertTrue(LegacyLocalParser.parsePages("[]").isEmpty())
        assertTrue(LegacyLocalParser.parseDayNotes("not-json").isEmpty())
        assertTrue(LegacyLocalParser.parseWeekNotes("{\"id\":\"broken\"}").isEmpty())
    }
}
