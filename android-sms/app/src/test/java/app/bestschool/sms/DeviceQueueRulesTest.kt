package app.bestschool.sms

import org.junit.Assert.*
import org.junit.Test

class DeviceQueueRulesTest {
    @Test fun personalMessagesSupportShortCodesAndTrunkPrefixes(){assertEquals(listOf("12345","01234567890","+15555550123"),DeviceAddresses.recipients("12345, 01234 567890; +1 (555) 555-0123"))}
    @Test fun personalRecipientsAreDeduplicated(){assertEquals(listOf("12345"),DeviceAddresses.recipients("12345,12345"))}
    @Test(expected=IllegalArgumentException::class) fun malformedAddressIsRejected(){DeviceAddresses.recipients("12345,phone-number")}
    @Test fun processDeathNeverRetriesAnUncertainModemHandoff(){assertEquals("unknown",DeviceQueueRules.recover("sending"));assertFalse(DeviceQueueRules.maySend("unknown",true,true,false))}
    @Test fun previouslyReviewedQueuedWorkSurvivesRestart(){assertEquals("queued",DeviceQueueRules.recover("queued"));assertTrue(DeviceQueueRules.maySend("queued",true,true,false))}
    @Test fun roleLossPausesUnsentWorkAndMarksInFlightUnknown(){assertEquals("paused",DeviceQueueRules.suspend("queued"));assertEquals("unknown",DeviceQueueRules.suspend("sending"))}
    @Test fun roleAndPermissionAreBothRequired(){assertFalse(DeviceQueueRules.maySend("queued",false,true,false));assertFalse(DeviceQueueRules.maySend("queued",true,false,false));assertFalse(DeviceQueueRules.maySend("queued",false,false,false))}
    @Test fun manualPauseAlwaysWins(){assertFalse(DeviceQueueRules.maySend("queued",true,true,true));assertEquals("paused",DeviceQueueRules.recover("paused"))}
    @Test fun terminalStatesNeverAutoRetry(){listOf("sent","delivered","failed","cancelled","unknown").forEach{assertFalse(DeviceQueueRules.maySend(it,true,true,false));assertEquals(it,DeviceQueueRules.recover(it));assertEquals(it,DeviceQueueRules.suspend(it))}}
    @Test fun interruptedDownloadCanRetryWithoutResendingSms(){assertEquals("download_required",DeviceQueueRules.recover("downloading"));assertFalse(DeviceQueueRules.maySend("download_required",true,true,false))}
    @Test fun reviewedApprovalCannotBeUsedForAnotherSchoolOrPhone(){val phone="+15555550123";val hash=DeviceQueueRules.fingerprint(phone,"Hello");assertTrue(DeviceApprovalRules.matches(hash,"school-a",phone,"Hello","school-a"));assertFalse(DeviceApprovalRules.matches(hash,"school-a",phone,"Hello","school-b"));assertFalse(DeviceApprovalRules.matches(hash,"school-a","+15555550124","Hello","school-a"))}
    @Test fun serverCannotAlterReviewedText(){val hash=DeviceQueueRules.fingerprint("+15555550123","Reviewed");assertFalse(DeviceApprovalRules.matches(hash,"a","+15555550123","Different","a"))}
    @Test fun approvalIsStableForFormattingButNotDifferentMessage(){assertEquals(DeviceQueueRules.fingerprint("+1 555 555 0123","Hello"),DeviceQueueRules.fingerprint("15555550123","Hello"));assertNotEquals(DeviceQueueRules.fingerprint("15555550123","Hello"),DeviceQueueRules.fingerprint("15555550123","Hello "))}
}
