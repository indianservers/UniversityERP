package app.bestschool.sms
import org.junit.Assert.*
import org.junit.Test

class AudienceSelectionTest {
    @Test fun individualDeselectionUpdatesMasterAndNextSelectAllRestoresEveryone() {
        val state=AudienceSelection();state.loaded(setOf("a","b","c"),setOf("a","b","c"))
        state.set("a",false);assertFalse(state.all(listOf("a","b","c")))
        state.setAll(listOf("a","b","c"),true);assertTrue(state.all(listOf("a","b","c")))
    }
    @Test fun clearingSurvivesRefreshInsteadOfSelectingEveryoneAgain() {
        val state=AudienceSelection();state.loaded(setOf("a","b"),setOf("a","b"));state.setAll(listOf("a","b"),false)
        state.loaded(setOf("a","b"),setOf("a","b"));assertTrue(state.selected.isEmpty())
    }
    @Test fun masterOnlyChangesSearchMatchesAndKeepsOtherSelections() {
        val state=AudienceSelection();state.loaded(setOf("a","b","c"),setOf("a","b","c"))
        state.setAll(listOf("a","b"),false);assertEquals(setOf("c"),state.selected)
        state.setAll(listOf("a"),true);assertEquals(setOf("a","c"),state.selected)
    }
    @Test fun invalidContactsAreExcludedFromInitialAndMasterEligibleKeys() {
        val state=AudienceSelection();state.loaded(setOf("valid","missing"),setOf("valid"));assertEquals(setOf("valid"),state.selected)
        assertTrue(state.all(listOf("valid")));assertFalse(state.all(emptyList()))
    }
    @Test fun refreshRemovesDeletedContactsWithoutSelectingNewOnes() {
        val state=AudienceSelection();state.loaded(setOf("a","b"),setOf("a","b"));state.loaded(setOf("b","c"),setOf("b","c"))
        assertEquals(setOf("b"),state.selected)
    }
    @Test fun repeatedToggleDoesNotDuplicateRecipients() {
        val state=AudienceSelection();state.loaded(setOf("a"),setOf("a"));repeat(4){state.set("a",true)};assertEquals(1,state.selected.size)
        state.set("a",false);assertFalse(state.all(listOf("a")));state.set("a",true);assertTrue(state.all(listOf("a")))
    }
}
