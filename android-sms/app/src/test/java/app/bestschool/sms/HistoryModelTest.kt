package app.bestschool.sms

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate

class HistoryModelTest {
    private fun message(source:String,status:String,date:String="2026-11-14T10:00:00")=JSONObject().put("history_channel",source).put("status",status).put("created_at",date).put("recipient_name","Mock student").put("course","Class 6").put("section","A")
    @Test fun channelEvidenceNeverInfersDelivery(){
        assertEquals("pending",HistoryModel.status(message("SMS","sent")))
        assertEquals("accepted",HistoryModel.status(message("Business WhatsApp","sent")))
        assertEquals("confirmed",HistoryModel.status(message("Phone WhatsApp","manual_sent")))
        assertEquals("chat_opened",HistoryModel.status(message("Phone WhatsApp","chat_opened")))
        assertEquals("delivered",HistoryModel.status(message("SMS","delivered")))
    }
    @Test fun failuresIncludeRejectedAndMissingDevice(){listOf("failed","rejected","no_device","invalid","invalid_number","no_mobile_number").forEach{assertEquals("failed",HistoryModel.status(message("SMS",it)))}}
    @Test fun submittedAndModemSentRemainDistinctFromDelivery() {
        assertEquals("Waiting for phone",HistoryModel.label(message("SMS","waiting_device")))
        assertEquals("Sent · delivery pending",HistoryModel.label(message("SMS","sent")))
    }
    @Test fun inclusivePresetExcludesFutureAndUnknownDates(){
        val filter=HistoryFilter();filter.preset("Last 7 days",LocalDate.of(2026,11,14))
        assertTrue(filter.matches(message("Phone WhatsApp","prepared","2026-11-08T00:00:00")))
        assertTrue(filter.matches(message("Phone WhatsApp","prepared","2026-11-14T23:59:59")))
        assertFalse(filter.matches(message("Phone WhatsApp","prepared","2026-11-07T23:59:59")))
        assertFalse(filter.matches(message("Phone WhatsApp","prepared","2026-11-15T00:00:00")))
        assertFalse(filter.matches(message("Phone WhatsApp","prepared","")))
    }
    @Test fun customRangeValidationAndDraftIsolation(){val applied=HistoryFilter();val draft=applied.copy();draft.from="2026-12-01";draft.to="2026-11-01";assertNotNull(draft.error());assertNotEquals(applied.from,draft.from);draft.period="All dates";assertNull(draft.error())}
    @Test fun filtersCombineAndSearchBatchReferences(){val filter=HistoryFilter(period="All dates",channel="SMS",status="failed",course="Class 6",section="A",query="fee-123");val row=message("SMS","failed").put("batch_label","FEE-123");assertTrue(filter.matches(row));row.put("status","delivered");assertFalse(filter.matches(row));row.put("status","failed").put("section","B");assertFalse(filter.matches(row))}
    @Test fun readableReferenceFieldsResolveAndKeepLegacySyntax(){val row=JSONObject().put("Stud_ID","BS1024").put("Stud_Name","Example").put("balance",4500).put("fee_heads","Tuition").put("total_marks",95).put("academic_year","2026-27");val result=MessageTools.render("{StudentID} {FeeHeads} {Year} {Marks} %StudentID%",row,"2026-27","BestSchool","2026-11-14");assertEquals("BS1024 Tuition 2026-27 95 BS1024",result);assertFalse(TemplateTokens.pattern.containsMatchIn(result))}
    @Test fun pendingFeeFilterExcludesPaidAndPersistsWithoutDroppingSelections(){val due=JSONObject().put("Stud_ID","1").put("balance",100);val paid=JSONObject().put("Stud_ID","2").put("balance",0);val state=ComposerState(mutableListOf(due,paid),"Hello");state.rows.forEach{state.selected.add(state.key(it))};state.pendingOnly=true;val restored=ComposerState.restore(state.json());assertEquals(1,restored.visible().size);assertEquals(2,restored.selectedRows().size);due.put("fee_balances",JSONObject().put("Tuition",60).put("Transport",40));state.heads.add("Tuition");assertEquals(60.0,state.due(due),0.0);assertEquals(60.0,state.effective(due).getDouble("balance"),0.0);assertEquals(100.0,due.getDouble("balance"),0.0)}
    @Test fun explicitTemplateCategoryWinsOverNameHeuristics(){assertEquals("Custom",TemplateTokens.category(JSONObject().put("template_name","Fee reminder").put("notes","category:custom")));assertEquals("Fees",TemplateTokens.category(JSONObject().put("template_name","Fee reminder")))}
    @Test fun missingExamDataStaysUnresolvedWhileExplicitZeroIsValid(){val row=JSONObject().put("Stud_Name","Example");val missing=MessageTools.render("{Exam}: {Marks}",row,"2026-27","BestSchool","2026-11-14");assertTrue(TemplateTokens.pattern.containsMatchIn(missing));row.put("Exam","Term 1").put("total_marks",0);assertEquals("Term 1: 0",MessageTools.render("{Exam}: {Marks}",row,"2026-27","BestSchool","2026-11-14"))}
}
