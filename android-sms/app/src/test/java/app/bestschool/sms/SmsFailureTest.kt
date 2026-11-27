package app.bestschool.sms
import org.junit.Assert.*
import org.junit.Test
class SmsFailureTest {
    @Test fun actionableSimAndPermissionFailures() {
        assertTrue(SmsFailure.describe(4).contains("signal"))
        assertTrue(SmsFailure.describe(14).contains("format"))
        assertTrue(SmsFailure.describe(20).contains("denied"))
        assertTrue(SmsFailure.describe(32).contains("default SMS app"))
    }
    @Test fun rateLimitDoesNotPromiseImmediateRetry() { assertTrue(SmsFailure.describe(5).contains("wait")) }
    @Test fun unknownCodesRemainDiagnosable() { assertTrue(SmsFailure.describe(999).contains("999")) }
}
