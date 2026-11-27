package app.bestschool.sms

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ComposerStateTest {
    private fun student(id: Int, course: String, section: String, due: Int) = JSONObject().put("Stud_ID", "$id").put("Stud_Name", "Student $id").put("Course", course).put("Section", section).put("balance", due).put("MobileNumber", "9000000001").put("fee_heads", "Tuition, Transport")
    @Test fun searchAndFeeFiltersNeverDropSelections() {
        val first = student(1, "VI", "A", 2500); val second = student(2, "VII", "B", 5000)
        val state = ComposerState(mutableListOf(first, second), "Hi %StudName%")
        state.selected.add(state.key(first)); state.query = "Student 2"
        assertEquals(listOf(second), state.visible()); assertEquals(listOf(first), state.selectedRows())
        state.query = ""; state.minimum = "3000"; state.heads.add("Transport")
        assertEquals(listOf(second), state.visible()); state.course = "VI"; assertTrue(state.visible().isEmpty())
        assertEquals(1, state.selectedRows().size)
    }
    @Test fun completeDraftSurvivesSerialization() {
        val row = student(1, "VI", "A", 2500)
        val state = ComposerState(mutableListOf(row), "తెలుగు message").apply { selected.add(key(row)); edits[key(row)] = "Individual override"; channel = 1; step = 2; minimum = "1000"; section = "A"; deduplicate = false }
        val restored = ComposerState.restore(JSONObject(state.json().toString()))
        assertEquals("తెలుగు message", restored.template); assertEquals(1, restored.selectedRows().size)
        assertEquals("Individual override", restored.edits[restored.key(restored.rows[0])]); assertEquals(1, restored.channel); assertEquals(2, restored.step); assertFalse(restored.deduplicate)
    }
    @Test fun estimatesGsmUnicodeAndExtensionSegments() {
        assertEquals(1, ComposerState.segments("a".repeat(160)).first)
        assertEquals(2, ComposerState.segments("a".repeat(161)).first)
        assertEquals("Unicode", ComposerState.segments("తెలుగు").second)
        assertEquals(2, ComposerState.segments("అ".repeat(71)).first)
        assertEquals(2, ComposerState.segments("^".repeat(81)).first)
        assertEquals(0, ComposerState.segments("").first)
    }
    @Test fun classAndSectionFiltersHaveDistinctScopes() {
        val state = ComposerState(mutableListOf(student(1, "VI", "A", 1000), student(2, "VI", "B", 2000), student(3, "VII", "A", 0)), "Test")
        state.course = "VI"; assertEquals(2, state.visible().size)
        state.section = "B"; assertEquals("2", state.visible().single().getString("Stud_ID"))
    }
    @Test fun feeHeadFiltersUseActualOutstandingAmounts() {
        val first = student(1, "VI", "A", 3000).put("fee_balances", JSONObject().put("Tuition", 2500).put("Transport", 500))
        val second = student(2, "VI", "A", 5000).put("fee_balances", JSONObject().put("Tuition", 5000).put("Transport", 0))
        val state = ComposerState(mutableListOf(first, second), "Test").apply { heads.add("Transport") }
        assertEquals(listOf(first), state.visible()); assertEquals(500.0, state.due(first), 0.01)
        assertEquals(500.0, state.effective(first).getDouble("balance"), 0.01)
    }
    @Test fun refreshedDraftPreservesEditsButDropsRemovedAndInvalidContacts() {
        val first = student(1, "VI", "A", 1000); val removed = student(2, "VI", "A", 2000)
        val state = ComposerState(mutableListOf(first, removed), "Test").apply { selected.add(key(first)); selected.add(key(removed)); edits[key(first)] = "My edit" }
        val updated = JSONObject(first.toString()).put("MobileNumber", "+919000000002").put("balance", 500)
        state.refresh(listOf(updated), "91")
        assertEquals(1, state.rows.size); assertEquals(1, state.selectedRows().size)
        assertEquals("My edit", state.edits[state.key(state.rows.single())]); assertEquals(500.0, state.due(state.rows.single()), 0.01)
        state.refresh(listOf(JSONObject(updated.toString()).put("MobileNumber", "")), "91")
        assertTrue(state.selectedRows().isEmpty())
    }
}
