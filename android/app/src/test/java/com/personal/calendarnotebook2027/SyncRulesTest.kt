package com.personal.calendarnotebook2027

import org.junit.Assert.assertEquals
import org.junit.Test

class SyncRulesTest {
    @Test fun naturalKeyTablesUseWorkspaceCompositeConflict() {
        assertEquals("workspace_id,date", SyncRules.onConflictColumn("day_notes"))
        assertEquals("workspace_id,week_key", SyncRules.onConflictColumn("week_notes"))
        assertEquals("workspace_id,key", SyncRules.onConflictColumn("workspace_settings"))
        assertEquals("workspace_id", SyncRules.onConflictColumn("workspace_holidays"))
    }

    @Test fun uuidTablesUseIdConflict() {
        assertEquals("id", SyncRules.onConflictColumn("events"))
        assertEquals("id", SyncRules.onConflictColumn("pages"))
    }

    @Test fun conflictCopiesBecomeReadablePages() {
        assertEquals("日备注 2027-01-15 冲突副本", SyncRules.conflictPageTitle("日备注", "2027-01-15"))
        assertEquals("周备注 2027-W03 冲突副本", SyncRules.conflictPageTitle("周备注", "2027-W03"))
    }
}
