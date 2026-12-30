package com.personal.calendarnotebook2027

import org.junit.Assert.assertEquals
import org.junit.Test

class VersionCompareTest {
    @Test fun patchUpdateIsNewer() {
        assertEquals(1, compareVersions("1.4.1", "1.4.0"))
        assertEquals(-1, compareVersions("1.4.0", "1.4.1"))
        assertEquals(0, compareVersions("1.4.0", "1.4.0"))
    }

    @Test fun numericNotLexicographic() {
        assertEquals(1, compareVersions("1.10.0", "1.9.9"))
        assertEquals(-1, compareVersions("1.9.9", "1.10.0"))
    }

    @Test fun vPrefixAndShortVersion() {
        assertEquals(0, compareVersions("v1.4.0", "1.4"))
        assertEquals(1, compareVersions("V1.4.1", "v1.4.0"))
        assertEquals(-1, compareVersions("abc", "1.0.0"))
    }
}
