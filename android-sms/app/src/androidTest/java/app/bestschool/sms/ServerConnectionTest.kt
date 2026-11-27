package app.bestschool.sms

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ServerConnectionTest {
    @Test fun signInAndLoadSchoolData() {
        val args = InstrumentationRegistry.getArguments()
        val origin = args.getString("erpOrigin").orEmpty()
        val password = args.getString("erpPassword").orEmpty()
        assumeTrue(origin.isNotBlank() && password.isNotBlank())
        val api = Api(InstrumentationRegistry.getInstrumentation().targetContext)
        val previous = api.prefs.getString("server", null)
        try {
            api.prefs.edit().putString("server", Api.validateServer(origin)).commit()
            val session = api.call("/auth/login", JSONObject()
                .put("username", args.getString("erpUsername"))
                .put("school_code", args.getString("erpSchool"))
                .put("password", password))
            assertEquals("admin", session.getString("role"))
            api.schoolScope = session.getString("school_id")
            api.startCache(session.getString("username"))
            api.call("/mobile/sms/bootstrap")
            api.call("/mobile/sms/groups")
            api.call("/admin/school-profile").getJSONObject("data")
        } finally {
            runCatching { api.call("/auth/logout", JSONObject()) }
            api.close()
            api.prefs.edit().putString("server", previous).commit()
        }
    }
}
