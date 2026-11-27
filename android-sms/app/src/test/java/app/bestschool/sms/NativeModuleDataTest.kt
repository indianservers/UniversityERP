package app.bestschool.sms
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate

class NativeModuleDataTest {
    @Test fun unassignedStudentsAreNotCountedAsTransportAssignments(){assertFalse(NativeModuleData.assigned(JSONObject().put("InRouteNo",JSONObject.NULL).put("OutRouteNo","")));assertTrue(NativeModuleData.assigned(JSONObject().put("OutRouteNo","Route A")))}
    @Test fun missingReportAmountsAreUnknownAndRecordedZeroIsValid(){assertNull(NativeModuleData.number(JSONObject(),"total_paid"));assertNull(NativeModuleData.number(JSONObject().put("total_paid",JSONObject.NULL),"total_paid"));assertEquals(0.0,NativeModuleData.number(JSONObject().put("total_paid",0),"total_paid")!!,0.0);assertNull(NativeModuleData.number(JSONObject().put("total_paid","NaN"),"total_paid"))}
    @Test fun draftLessonsAreNeverPresentedAsSavedTimetables(){val state=JSONObject("""{"timetable":{"draft":{"Monday":[{"subjectName":"Math"}]}},"savedTimetables":{"saved":{"week":{}},"bad":null}}""");val saved=NativeModuleData.saved(state);assertTrue(saved.has("saved"));assertFalse(saved.has("draft"));assertFalse(saved.has("bad"))}
    @Test fun monthlyTotalsCannotLeakIntoSameMonthOfAnotherYear(){val data=JSONObject("""{"months":[{"column":"June","year":2026}],"monthly":[{"column":"June","working":20}],"days":[{"on_date":"2026-06-01","status":"holiday"}]}""");assertEquals(1,NativeModuleData.monthly(data,LocalDate.of(2026,6,1)).size);assertTrue(NativeModuleData.monthly(data,LocalDate.of(2027,6,1)).isEmpty());assertEquals(1,NativeModuleData.calendar(data,"2026-06-01").size);assertTrue(NativeModuleData.calendar(data,"2026-06-02").isEmpty())}
    @Test fun timetableDaysUseWeekOrder(){assertEquals(listOf("Monday","Wednesday","Friday"),NativeModuleData.orderedDays(listOf("Friday","Monday","Wednesday")))}
    @Test fun quickAccessHasOnlyKnownLocalDestinationsAndRespectiveIcons(){assertEquals(setOf("students","attendance","fees","exams","calendar","transport","reports","certificates"),QuickAccess.entries.map{it.key}.toSet());assertEquals(listOf(1,2,3,4,5,6,7,8),QuickAccess.entries.map{it.icon});assertTrue(QuickAccess.entries.none{it.key.contains("http")||it.title.contains(".html")})}
}
