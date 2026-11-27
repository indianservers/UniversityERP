package app.bestschool.sms
import org.json.JSONArray
import org.json.JSONObject

data class QuickDestination(val key:String,val title:String,val icon:Int,val description:String)
object QuickAccess {
    val entries=listOf(
        QuickDestination("students","Students",1,"Search students and choose message recipients"),
        QuickDestination("attendance","Attendance",2,"Review absence alerts and notify parents"),
        QuickDestination("fees","Fees",3,"Review pending fees and customize reminders"),
        QuickDestination("exams","Exams / Timetable",4,"Exam messages and saved class timetables"),
        QuickDestination("calendar","Calendar",5,"School calendar, attendance dates and greetings"),
        QuickDestination("transport","Transport",6,"Routes, vehicles, stops and assigned students"),
        QuickDestination("reports","Reports",7,"School fee totals and communication history"),
        QuickDestination("certificates","Certificates",8,"Search issued student certificates"))
}
object NativeModuleData {
    fun text(row:JSONObject,vararg keys:String):String=keys.firstNotNullOfOrNull{key->row.opt(key)?.takeUnless{it==JSONObject.NULL}?.toString()?.trim()?.takeIf{it.isNotEmpty()&&it!="null"}}.orEmpty()
    fun rows(data:JSONObject,key:String):List<JSONObject>{val a=data.optJSONArray(key)?:JSONArray();return (0 until a.length()).mapNotNull{a.optJSONObject(it)}}
    fun number(row:JSONObject,key:String):Double?=row.opt(key)?.takeUnless{it==JSONObject.NULL}?.toString()?.toDoubleOrNull()?.takeIf{it.isFinite()}
    fun assigned(row:JSONObject)=text(row,"InRouteNo").isNotBlank()||text(row,"OutRouteNo").isNotBlank()
    fun calendar(data:JSONObject,date:String)=rows(data,"days").filter{text(it,"on_date")==date}
    fun saved(state:JSONObject):JSONObject {val source=state.optJSONObject("savedTimetables")?:JSONObject();return JSONObject().apply{source.keys().asSequence().filter{source.optJSONObject(it)!=null}.forEach{put(it,source.getJSONObject(it))}}}
    fun calendarContains(data:JSONObject,date:java.time.LocalDate):Boolean {val name=date.month.getDisplayName(java.time.format.TextStyle.FULL,java.util.Locale.ENGLISH);return rows(data,"months").any{text(it,"column")==name&&number(it,"year")?.toInt()==date.year}}
    fun monthly(data:JSONObject,date:java.time.LocalDate):List<JSONObject> {if(!calendarContains(data,date))return emptyList();val name=date.month.getDisplayName(java.time.format.TextStyle.FULL,java.util.Locale.ENGLISH);return rows(data,"monthly").filter{text(it,"column")==name}}
    fun orderedDays(days:List<String>):List<String>{val order=listOf("Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday");return days.sortedWith(compareBy<String>{order.indexOf(it).takeIf{n->n>=0}?:7}.thenBy{it})}
    fun scope(row:JSONObject)=listOf(text(row,"course","Course"),text(row,"section","Section")).filter(String::isNotBlank).joinToString(" · ").ifBlank{"Institute"}
}
