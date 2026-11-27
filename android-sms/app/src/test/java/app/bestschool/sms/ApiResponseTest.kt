package app.bestschool.sms

import org.junit.Assert.*
import org.junit.Test

class ApiResponseTest {
    @Test fun plainTextServerFailuresKeepActionableStatus() {
        val error = runCatching { Api.decodeResponse("Internal Server Error", 500) }.exceptionOrNull()!!
        assertTrue(error.message!!.contains("HTTP 500")); assertTrue(error.message!!.contains("draft remains saved"))
    }
    @Test fun expiredSessionsAndEmptySuccessAreHandled() {
        assertTrue(runCatching { Api.decodeResponse("{\"detail\":\"Not authenticated\"}", 401) }.exceptionOrNull()!!.message!!.contains("401"))
        assertEquals("success", Api.decodeResponse("", 204).getString("status"))
        assertTrue(runCatching { Api.decodeResponse("<html></html>", 200) }.exceptionOrNull()!!.message!!.contains("Settings"))
    }
}
