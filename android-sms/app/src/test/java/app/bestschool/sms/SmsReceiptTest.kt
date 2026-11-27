package app.bestschool.sms
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
class SmsReceiptTest {
    private fun state() = JSONObject().put("uuid","test").put("parts",2).put("ack",JSONObject().put("status","accepted"))
    private fun status(s:JSONObject) = s.getJSONObject("ack").getString("status")
    @Test fun waitsForEverySentPart() { val s=state(); SmsReceipt.update(s,"sent",0,-1); assertEquals("accepted",status(s)); SmsReceipt.update(s,"sent",1,-1); assertEquals("sent",status(s)) }
    @Test fun duplicateCallbackDoesNotCountTwice() { val s=state(); repeat(2){SmsReceipt.update(s,"sent",0,-1)}; assertEquals("accepted",status(s)) }
    @Test fun deliveredDoesNotRegressToSent() { val s=state(); repeat(2){SmsReceipt.update(s,"delivered",it,-1)}; SmsReceipt.update(s,"sent",0,4); assertEquals("delivered",status(s)) }
    @Test fun partialFailureStaysFailed() { val s=state(); SmsReceipt.update(s,"sent",0,4); SmsReceipt.update(s,"sent",1,-1); assertEquals("failed",status(s)); assertTrue(s.getJSONObject("ack").getString("ack_message").contains("service")) }
    @Test fun invalidCallbacksIgnored() { val s=state(); assertFalse(SmsReceipt.update(s,"other",0,-1)); assertFalse(SmsReceipt.update(s,"sent",8,-1)); assertEquals("accepted",status(s)) }
    @Test fun deliveryNeedsAllParts() { val s=state(); repeat(2){SmsReceipt.update(s,"sent",it,-1)}; SmsReceipt.update(s,"delivered",0,-1); assertEquals("sent",status(s)); SmsReceipt.update(s,"delivered",1,-1); assertEquals("delivered",status(s)) }
}
