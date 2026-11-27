package app.bestschool.sms

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class SchoolBrandTest {
    @Test fun usesServerSettings() {
        val brand = SchoolBrand.from(JSONObject().put("school_name", "  Sunrise School  ").put("sub_line", " Learn together ").put("logo_base64", "server-logo"))
        assertEquals("Sunrise School", brand.name)
        assertEquals("Learn together", brand.tagline)
        assertEquals("server-logo", brand.logo)
        assertEquals("SS", brand.initials)
    }
    @Test fun missingIdentityUsesNeutralFallback() {
        val brand = SchoolBrand.from(JSONObject())
        assertEquals("School", brand.name)
        assertEquals("", brand.tagline)
        assertEquals("", brand.logo)
    }
    @Test fun switchingSchoolsDoesNotRetainPreviousIdentity() {
        SchoolBrand.from(JSONObject().put("school_name", "First School").put("sub_line", "Old tagline").put("logo_base64", "old-logo"))
        val next = SchoolBrand.from(JSONObject().put("school_name", "Next Academy"))
        assertEquals("Next Academy", next.name)
        assertEquals("", next.tagline)
        assertEquals("", next.logo)
    }
    @Test fun blankTaglineStaysBlank() {
        assertEquals("", SchoolBrand.from(JSONObject().put("sub_line", "   ")).tagline)
    }
}
