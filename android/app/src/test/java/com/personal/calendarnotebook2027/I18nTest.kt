package com.personal.calendarnotebook2027

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test

class I18nTest {
    @After fun reset() { I18n.language = "zh" }

    @Test fun chineseStaysChineseInZhMode() {
        I18n.language = "zh"
        assertEquals("日历", I18n.translate("日历"))
    }

    @Test fun englishTranslatesStaticLabels() {
        I18n.language = "en"
        assertEquals("Calendar", I18n.translate("日历"))
        assertEquals("Settings", I18n.translate("设置"))
        assertEquals("Day note", I18n.translate("当日备注"))
    }

    @Test fun englishHandlesDynamicStrings() {
        I18n.language = "en"
        assertEquals("Month 1, 2027", I18n.translate("2027 年 1 月"))
        assertEquals("Signed in: a@b.com", I18n.translate("已登录：a@b.com"))
        assertEquals("My events (3)", I18n.translate("我的日程（3）"))
        assertEquals("Schedule for 2027-01-15", I18n.translate("2027-01-15 的安排"))
        assertEquals("Last sync: 2027-01-15", I18n.translate("上次同步：2027-01-15"))
    }

    @Test fun englishTranslatesCompositeReminderAndDeletedSuffix() {
        I18n.language = "en"
        val out = I18n.translate("09:30–10:45 · 提醒：15分钟前")
        assertEquals(true, out.startsWith("09:30–10:45 · Reminder: 15"))
        assertEquals("note · Deleted 12-31 01:00", I18n.translate("note · 删除于 12-31 01:00"))
    }

    @Test fun englishFallsBackForUnknownText() {
        I18n.language = "en"
        assertEquals("hello 世界", I18n.translate("hello 世界"))
    }
}
