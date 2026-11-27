package app.bestschool.sms

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ComposerReviewTest {
    private fun student(id: String, phone: String = "+919618222220") = JSONObject().put("Stud_ID", id).put("Stud_Name", "Student $id").put("MobileNumber", phone).put("balance", 4500).put("fee_heads", "Tuition").put("academic_year", "2026-27")
    private fun render(text: String, row: JSONObject) = MessageTools.render(text, row, "2026-27", "BestSchool", "2026-11-14")
    @Test fun readableVariablesKeepLegacyCompatibility() {
        val result = render("{Student} {Amount} {FeeHead} {School} %StudName% {{name}}", student("1"))
        assertTrue(result.contains("Student 1 Rs 4,500 Tuition BestSchool Student 1 Student 1"))
        assertFalse(TemplateTokens.pattern.containsMatchIn(result))
    }
    @Test fun dueDateRequiresExplicitData() {
        val state = ComposerState(mutableListOf(student("1")), "Pay by {DueDate}"); state.selected.add(state.key(state.rows[0]))
        assertEquals(0, ComposerAudit.inspect(state, "91", ::render).ready)
        state.rows[0].put("message_due_date", "2026-11-20")
        assertEquals("Pay by 2026-11-20", ComposerAudit.inspect(state, "91", ::render).prepared!!.getJSONObject(0).getString("message_body"))
    }
    @Test fun unknownVariablesBlockSending() {
        val state = ComposerState(mutableListOf(student("1")), "Hello {Unknown}"); state.selected.add(state.key(state.rows[0]))
        assertNotNull(ComposerAudit.inspect(state, "91", ::render).error)
        state.template = "Pay by {Due date}"
        assertNotNull(ComposerAudit.inspect(state, "91", ::render).error)
    }
    @Test fun auditSeparatesInvalidDuplicateAndPersonalizedMessages() {
        val rows = mutableListOf(student("1"), student("2"), student("3", ""), student("4"))
        val state = ComposerState(rows, "Same message"); rows.take(3).forEach { state.selected.add(state.key(it)) }
        state.edits[state.key(rows[3])] = "Unselected edit"
        val report = ComposerAudit.inspect(state, "91", ::render)
        assertEquals(3, report.selected); assertEquals(1, report.invalid); assertEquals(1, report.duplicates); assertEquals(1, report.ready); assertEquals(0, report.edits); assertEquals(1, report.segments)
        state.edits[state.key(rows[1])] = "Personal message"
        assertEquals(2, ComposerAudit.inspect(state, "91", ::render).ready)
    }
    @Test fun contactAndYearFiltersPersistWithoutRemovingSelection() {
        val state = ComposerState(mutableListOf(student("1"), student("2", "")), "Hello"); state.rows.forEach { state.selected.add(state.key(it)) }
        state.academicYear = "2026-27"; state.contactStatus = "missing"
        val restored = ComposerState.restore(state.json()); assertEquals(1, restored.visible("91").size); assertEquals(2, restored.selectedRows().size)
        restored.academicYear = "2025-26"; assertTrue(restored.visible("91").isEmpty())
    }
    @Test fun malformedAndInvertedRangesAreRejected() {
        listOf("-1", "NaN", "Infinity", "abc").forEach { assertNotNull(TemplateTokens.rangeError(it, "")) }
        assertNotNull(TemplateTokens.rangeError("100", "50")); assertNull(TemplateTokens.rangeError("", "")); assertNull(TemplateTokens.rangeError("0", "50"))
    }
}
