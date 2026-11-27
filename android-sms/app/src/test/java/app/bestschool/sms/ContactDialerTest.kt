package app.bestschool.sms
import org.junit.Assert.*
import org.junit.Test
class ContactDialerTest {
    @Test fun localAndTrunkNumbersDoNotUseSmsCountryRules() {
        assertEquals("01234567890",ContactDialer.number("01234567890"))
        assertEquals("9618222220",ContactDialer.number("96182 22220"))
    }
    @Test fun internationalFormattingIsPreservedForDialer() { assertEquals("+919618222220",ContactDialer.number("+91 (96182) 22220")) }
    @Test fun missingAndMaskedNumbersAreNotPassedToDialer() { listOf("","+91 98****21","call me","123").forEach { assertNull(ContactDialer.number(it)) } }
}
