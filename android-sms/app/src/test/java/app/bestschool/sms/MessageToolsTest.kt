package app.bestschool.sms

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class MessageToolsTest {
    @Test fun formatsLocalAndInternationalNumbers() {
        assertEquals("919000000001", MessageTools.phone("90000 00001"))
        assertEquals("919000000001", MessageTools.phone("+91 (90000) 00001"))
        assertEquals("447123456789", MessageTools.phone("00447123456789"))
        assertFalse(MessageTools.validPhone("", "91"))
        assertFalse(MessageTools.validPhone("9abc618222220", "91"))
    }
    @Test fun completeCohortsAreChunkedWithoutLosingContacts() {
        val all = JSONArray()
        repeat(275) { all.put(JSONObject().put("reference_id", "student-$it").put("mobile_number", "+919000000001").put("message_body", "Reminder $it")) }
        val chunks = MessageTools.chunks(MessageTools.prepare(all, "91"))
        assertEquals(listOf(100, 100, 75), chunks.map { it.length() })
        assertEquals("student-274", chunks.last().getJSONObject(74).getString("reference_id"))
    }
    @Test fun siblingsKeepPersonalizedMessagesAndExactDuplicatesAreRemoved() {
        fun recipient(id: String) = JSONObject().put("reference_id", id).put("mobile_number", "9000000001").put("message_body", "Custom reminder for $id")
        assertEquals(2, MessageTools.prepare(JSONArray().put(recipient("one")).put(recipient("one")).put(recipient("two")), "91").length())
        val first = recipient("one").put("message_body", "Same school notice")
        val second = recipient("two").put("message_body", "Same school notice")
        assertEquals(1, MessageTools.prepare(JSONArray().put(first).put(second), "91").length())
    }
    @Test fun parentContactsKeepTheirStudentAndContactIdentity() {
        val row = JSONObject().put("Stud_ID", "one").put("Stud_Name", "Student")
            .put("parent_contacts", JSONArray().put(JSONObject().put("mobile_number", "9000000001").put("recipient_name", "Guardian").put("parent_username", "parent-one")))
        val result = MessageTools.flatten(JSONArray().put(row)).single()
        assertEquals("one", result.getString("Stud_ID"))
        assertEquals("parent-one", result.getString("parent_username"))
        assertEquals("9000000001", result.getString("MobileNumber"))
    }
    @Test fun customMessagesUsePersonalizationAndAliasTokens() {
        val row = JSONObject().put("Stud_Name", "ఆదిత్య").put("Course", "VI").put("Section", "B").put("balance", 2500.0)
        val text = MessageTools.render("Hi {{name}}, %class% owes %Amt% — %school%", row, "2026-2027", "School", "2026-11-13")
        assertEquals("Hi ఆదిత్య, VI-B owes Rs 2,500 — School", text)
    }
    @Test fun doesNotReplaceTokensInsideStudentNames() {
        val row = JSONObject().put("Stud_Name", "Name %Amt%").put("balance", 10)
        assertEquals("Name %Amt%", MessageTools.render("%StudName%", row, "", "", ""))
    }
    @Test(expected = IllegalArgumentException::class) fun unresolvedTokensCannotBeSent() {
        MessageTools.prepare(JSONArray().put(JSONObject().put("mobile_number", "9000000001").put("message_body", "Dear %Unknown%")), "91")
    }
}
