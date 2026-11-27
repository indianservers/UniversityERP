package app.bestschool.sms

import org.json.JSONObject
import java.time.LocalDate

/** Status labels represent evidence from each channel, never infer delivery from a handoff. */
object HistoryModel {
    fun source(item:JSONObject)=item.optString("history_channel","SMS")
    fun status(item:JSONObject):String {val raw=item.optString("status");return when{
        source(item)=="Phone WhatsApp"->when(raw){"manual_sent"->"confirmed";"chat_opened"->"chat_opened";"skipped"->"skipped";else->"pending"}
        raw=="rejected"&&item.optString("ack_code")=="CANCELLED_LOCAL"->"cancelled"
        raw=="delivered"->"delivered"
        raw in setOf("failed","rejected","invalid","invalid_number","no_mobile_number","no_device")->"failed"
        raw=="accepted"||source(item)=="Business WhatsApp"&&raw=="sent"->"accepted"
        else->"pending"
    }}
    fun label(item:JSONObject)=when { item.optString("status")=="sent" && source(item)=="SMS" -> "Sent · delivery pending"; item.optString("status")=="waiting_device" -> "Waiting for phone"; else -> labelStatus(item) }
    private fun labelStatus(item:JSONObject)=when(status(item)){"confirmed"->"Sent by you · unverified";"chat_opened"->"Chat opened";"skipped"->"Skipped";"cancelled"->"Cancelled";"delivered"->"Delivered";"accepted"->"Accepted · unconfirmed";"failed"->"Failed";else->item.optString("status").replace('_',' ').ifBlank{"Pending"}.replaceFirstChar{it.uppercase()}}
    fun course(item:JSONObject)=item.optString("course").ifBlank{item.optString("Course")}.ifBlank{item.optJSONObject("metadata")?.optString("course").orEmpty()}
    fun section(item:JSONObject)=item.optString("section").ifBlank{item.optString("Section")}.ifBlank{item.optJSONObject("metadata")?.optString("section").orEmpty()}
    fun date(item:JSONObject)=HistoryDates.local(item.optString("queued_at").ifBlank{item.optString("created_at")},source(item)=="Phone WhatsApp")?.toLocalDate()
}

data class HistoryFilter(var query:String="",var period:String="Last 7 days",var from:String=LocalDate.now().minusDays(6).toString(),var to:String=LocalDate.now().toString(),var channel:String="All channels",var status:String="all",var course:String="All classes",var section:String="All sections") {
    fun preset(name:String,today:LocalDate=LocalDate.now()){period=name;from=when(name){"Today"->today.toString();"Last 7 days"->today.minusDays(6).toString();"Last 30 days"->today.minusDays(29).toString();else->""};to=if(name=="All dates")""else today.toString()}
    fun error():String? {if(period=="All dates")return null;val first=runCatching{LocalDate.parse(from)}.getOrNull();val last=runCatching{LocalDate.parse(to)}.getOrNull();return when{first==null||last==null->"Choose both a valid from date and to date";first>last->"From date must not be after to date";else->null}}
    fun matches(item:JSONObject):Boolean {
        val date=HistoryModel.date(item)
        return (query.isBlank()||listOf("recipient_name","stud_name","mobile_number","message_body","rendered_message","batch_label","batch_id","source_ref","reference_id").any{item.optString(it).contains(query,true)})&&
            (channel=="All channels"||HistoryModel.source(item)==channel)&&(status=="all"||HistoryModel.status(item)==status)&&
            (course=="All classes"||HistoryModel.course(item)==course)&&(section=="All sections"||HistoryModel.section(item)==section)&&
            (period=="All dates"||date!=null&&date.toString()>=from&&date.toString()<=to)
    }
}
