package app.bestschool.sms

import org.junit.Assert.*
import org.junit.Test
import java.time.ZoneId

class HistoryDatesTest {
    @Test fun utcHistoryUsesThePhonesCalendarDay() {
        val zone = ZoneId.of("Asia/Kolkata")
        assertEquals("2026-11-14", HistoryDates.local("2026-11-13 20:00:00", false, zone)!!.toLocalDate().toString())
        assertEquals("2026-11-13", HistoryDates.local("2026-11-13T20:00:00", true, zone)!!.toLocalDate().toString())
        assertEquals(HistoryDates.local("2026-11-13T20:00:00Z", false, zone), HistoryDates.local("2026-11-14T01:30:00+05:30", false, zone))
        assertNull(HistoryDates.local("", false, zone))
    }
}
