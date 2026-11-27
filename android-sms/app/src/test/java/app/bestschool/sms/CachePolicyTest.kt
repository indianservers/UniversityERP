package app.bestschool.sms
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class CachePolicyTest {
    @Test fun refreshIsThrottledAndHandlesClockChanges() {
        assertTrue(CachePolicy.due(0,100))
        assertFalse(CachePolicy.due(100,101))
        assertFalse(CachePolicy.due(100,100+CachePolicy.intervalMs-1))
        assertTrue(CachePolicy.due(100,100+CachePolicy.intervalMs))
        assertTrue(CachePolicy.due(100,99))
    }
    @Test fun identitiesSeparateServersSchoolsAndAccounts() {
        val scope=CachePolicy.scope("https://a", "1", "admin")
        assertNotEquals(scope,CachePolicy.scope("https://b","1","admin"))
        assertNotEquals(scope,CachePolicy.scope("https://a","2","admin"))
        assertNotEquals(scope,CachePolicy.scope("https://a","1","other"))
        assertNotEquals(CachePolicy.scope("a/b","c","d"),CachePolicy.scope("a","b/c","d"))
    }
    @Test fun downloadedContactsNeverInventZeroFeeBalances() {
        val message=MessageTools.render("Due %Amt%",JSONObject().put("Stud_Name","Student"),"","School","")
        assertEquals("Due %Amt%",message)
    }
    @Test fun unsupportedFiltersNeverSilentlyUseBroaderCachedRoster() {
        assertTrue(CachePolicy.supportsRoster(JSONObject().put("Course","VI").put("Section","A")))
        assertFalse(CachePolicy.supportsRoster(JSONObject().put("Hostler",true)))
    }
}
