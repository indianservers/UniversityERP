package app.bestschool.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DeviceInboxTest {
    @Test fun inboxSortsBeforeLimitingAndBreaksTimestampTies() {
        fun message(thread: Long, date: Long) =
            DeviceMessage("", thread, "Sender", "", date, true, false, "Conversation")
        val rows = listOf(message(1, 30), message(2, 10), message(3, 30), message(4, 20))
        assertEquals(listOf(3L, 1L, 4L), DeviceInboxRules.newest(rows, 3).map { it.thread })
    }

    @Test fun codesRequireExplicitVerificationContext() {
        assertEquals("182945", DeviceInboxRules.codeMatch("Your OTP is 182945. Do not share it.")?.value)
        assertEquals("01829", DeviceInboxRules.codeMatch("01829 is your verification code.")?.value)
        assertEquals("1234", DeviceInboxRules.codeMatch("Login code: 1234")?.value)
        assertNull(DeviceInboxRules.codeMatch("Your receipt number is 182945."))
        assertNull(DeviceInboxRules.codeMatch("Your OTP is 1234567890."))
        assertNull(DeviceInboxRules.codeMatch("Open https://example.test/123456 to request your OTP."))
    }

    @Test fun individualMessagesSortTogetherAcrossSmsAndMms() {
        val sms = DeviceMessage("content://sms/9", 10, "Example", "SMS", 1_000, true, true, "Received")
        val newerSmsAtSameTime = sms.copy(uri = "content://sms/11")
        val mms = sms.copy(uri = "content://mms/3", thread = 1, date = 2_000, mms = true)
        assertEquals(
            listOf(mms, newerSmsAtSameTime, sms),
            DeviceInboxRules.newest(listOf(sms, mms, newerSmsAtSameTime), 3)
        )
    }

    @Test fun paymentFilterRequiresFinancialContext() {
        assertTrue(DeviceInboxRules.isPayment("INR 499 debited from your account."))
        assertTrue(DeviceInboxRules.isPayment("Payment of ₹340 received."))
        assertFalse(DeviceInboxRules.isPayment("Payment is due tomorrow."))
    }

    @Test fun newerMessagesResurfaceArchivedThreads() {
        assertTrue(DeviceInboxRules.isArchived(100, 100))
        assertFalse(DeviceInboxRules.isArchived(101, 100))
        assertFalse(DeviceInboxRules.isArchived(100, null))
    }
}
