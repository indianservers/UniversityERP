package app.bestschool.sms

import android.app.Activity
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import org.json.JSONObject

object BatchReceipt {
    fun show(a:Activity,job:JSONObject,history:()->Unit,records:List<JSONObject> = emptyList()) {
        val ui=WorkflowUi(a);val total=job.optJSONArray("recipients")?.length()?:job.optInt("total");val offset=job.optInt("offset").coerceIn(0,total)
        val reference=job.optString("batch_label").ifBlank{"Android "+job.optString("id").take(8)}
        val complete=offset==total&&total>0;val business=job.optInt("channel")==2
        val exact=records.filter{item->val label=item.optString("batch_label");HistoryModel.source(item)==(if(business)"Business WhatsApp"else"SMS")&&(label==reference||business&&label.startsWith(reference+"/"))}
        val delivered=complete&&exact.count{HistoryModel.status(it)=="delivered"}>=total
        val popup=PopupSurface(a,.85f)
        popup.heading(if(complete)"Batch submitted"else"Batch saved",if(complete)"$offset ${if(offset==1)"message"else"messages"} queued or accepted"else"$offset of $total messages queued or accepted",ui.art(9,intArrayOf(284,449,573,695),78,68),true)
        val notice=ui.row().apply{background=popup.ui.shape(if(delivered)ReferenceUi.MINT else 0xFFEAF1FF.toInt(),14,Color.TRANSPARENT);setPadding(ui.d(12),ui.d(13),ui.d(12),ui.d(13))}
        ui.text(notice,if(delivered)"✓"else"◷",25f,true,if(delivered)0xFF108857.toInt()else ReferenceUi.BLUE).apply{gravity=Gravity.CENTER;layoutParams=LinearLayout.LayoutParams(ui.d(34),-2)}
        val copy=ui.column();ui.text(copy,if(delivered)"Delivery confirmed"else if(complete)"Delivery confirmation is pending"else"Your progress is saved",13f,true,0xFF224778.toInt())
        ui.text(copy,if(delivered)"Loaded history confirms these deliveries."else"Check History for the latest delivery status.",12f,false,ReferenceUi.MUTED).apply{setPadding(0,ui.d(5),0,0)}
        notice.addView(copy,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(8)});popup.content.addView(notice)
        if(job.optString("last_error").isNotBlank())ui.text(popup.content,job.optString("last_error"),12f,true,0xFFB42E3C.toInt()).apply{setPadding(0,ui.d(10),0,0)}
        val details=ui.column().apply{visibility=View.GONE};popup.content.addView(details)
        ui.keyValue(details,"Channel",listOf("SIM SMS","Phone WhatsApp","Business WhatsApp")[job.optInt("channel").coerceIn(0,2)]);ui.keyValue(details,"Batch reference",reference)
        ui.keyValue(details,"Submitted",job.optString("submitted_at").takeIf{it.isNotBlank()}?.let{HistoryDates.local(it,false)?.format(java.time.format.DateTimeFormatter.ofPattern("d MMM yyyy · h:mm a"))?:it}?:"Not recorded")
        ui.button(popup.headerActions,"Details",false){details.visibility=if(details.visibility==View.GONE)View.VISIBLE else View.GONE}.apply{textSize=11f;minHeight=ui.d(44);layoutParams=LinearLayout.LayoutParams(ui.d(72),ui.d(44));background=popup.ui.shape(Color.TRANSPARENT,10,Color.TRANSPARENT)}
        popup.action("View history"){popup.dialog.dismiss();history()};popup.action("Close",false){popup.dialog.dismiss()};popup.show()
    }
}
