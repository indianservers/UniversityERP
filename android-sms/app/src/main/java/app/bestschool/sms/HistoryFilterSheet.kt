package app.bestschool.sms

import android.app.Activity
import android.widget.LinearLayout
import org.json.JSONObject
import java.time.LocalDate
import java.time.format.DateTimeFormatter

object HistoryFilterSheet {
    fun show(a:Activity,items:List<JSONObject>,current:HistoryFilter,apply:(HistoryFilter)->Unit) {
        val ui=WorkflowUi(a);val sheet=ui.sheet("Filter history","Refine the loaded history records with filters",8,intArrayOf(40,442,123,525),.81f);var draft=current.copy();val fields=ui.column();sheet.content.addView(fields);val count=ui.pill(sheet.footer,"");val error=ui.text(sheet.footer,"",11f,true,0xFFB42E3C.toInt())
        fun update(){count.text="${items.count(draft::matches)} matching records";error.text=draft.error().orEmpty()}
        fun display(value:String)=runCatching{LocalDate.parse(value).format(DateTimeFormatter.ofPattern("d MMM yyyy"))}.getOrDefault("Choose date")
        fun draw(){fields.removeAllViews();sheet.headerActions.removeAllViews();sheet.headerActions.layoutParams=LinearLayout.LayoutParams(ui.d(50),-2);ui.button(sheet.headerActions,"Reset",false){draft=HistoryFilter(query=current.query);draw()}.apply{textSize=11f;maxLines=1;setPadding(ui.d(3),ui.d(6),ui.d(3),ui.d(6))}
            ui.text(fields,"Date range",13f,true);val range=ui.row();val choices=ui.column();listOf("Today","Last 7 days","Last 30 days","Custom","All dates").forEach{name->val radio=android.widget.RadioButton(a).apply{text=name;textSize=12f;setTextColor(ReferenceUi.INK);buttonTintList=android.content.res.ColorStateList.valueOf(ReferenceUi.BLUE);isChecked=draft.period==name;minimumHeight=ui.d(30);minHeight=ui.d(30);setPadding(0,0,0,0);setOnClickListener{if(name=="Custom"){draft.period=name;if(draft.from.isBlank())draft.from=LocalDate.now().minusDays(6).toString();if(draft.to.isBlank())draft.to=LocalDate.now().toString()}else draft.preset(name);draw()}};choices.addView(radio,LinearLayout.LayoutParams(-1,ui.d(32)))};range.addView(choices,LinearLayout.LayoutParams(0,-2,1f));range.addView(ui.art(8,intArrayOf(447,579,840,864),138,112));fields.addView(range)
            if(draft.period!="All dates"){val dates=ui.row();val first=ui.column();val last=ui.column();ui.field(first,"From date",display(draft.from)){ui.u.date(draft.from){draft.from=it;draft.period="Custom";draw()}};ui.field(last,"To date",display(draft.to)){ui.u.date(draft.to){draft.to=it;draft.period="Custom";draw()}};dates.addView(first,LinearLayout.LayoutParams(0,-2,1f).apply{marginEnd=ui.d(4)});dates.addView(last,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(4)});fields.addView(dates)}
            fun option(label:String,value:String,action:()->Unit){val line=ui.row();line.minimumHeight=ui.d(43);ui.text(line,label,13f,true).layoutParams=LinearLayout.LayoutParams(ui.d(102),-2);val control=ui.text(line,value+"  ⌄",12f).apply{maxLines=1;ellipsize=android.text.TextUtils.TruncateAt.END;setPadding(ui.d(10),ui.d(8),ui.d(10),ui.d(8));background=ui.u.shape(android.graphics.Color.WHITE,9,0xFFBEC6D8.toInt());isFocusable=true;contentDescription="$label, $value";setOnClickListener{action()}};control.layoutParams=LinearLayout.LayoutParams(0,-2,1f);fields.addView(line,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=ui.d(5)})}
            option("Channel",draft.channel){ui.u.choice("Channel",listOf("All channels","SMS","Phone WhatsApp","Business WhatsApp"),draft.channel){draft.channel=it;draw()}}
            val statuses=linkedMapOf("All statuses" to "all","Delivered" to "delivered","Accepted" to "accepted","Pending" to "pending","Failed" to "failed","Sent by you · unverified" to "confirmed","Chat opened" to "chat_opened","Skipped" to "skipped")
            option("Status",statuses.entries.firstOrNull{it.value==draft.status}?.key?:"All statuses"){ui.u.choice("Status",statuses.keys.toList()){draft.status=statuses[it]!!;draw()}}
            ui.u.groupFields(fields,draft.course,draft.section,{
                ui.u.choice("Class",listOf("All classes")+items.map(HistoryModel::course).filter(String::isNotBlank).distinct().sorted()){draft.course=it;draft.section="All sections";draw()}
            },{
                ui.u.choice("Section",listOf("All sections")+items.filter{draft.course=="All classes"||HistoryModel.course(it)==draft.course}.map(HistoryModel::section).filter(String::isNotBlank).distinct().sorted()){draft.section=it;draw()}
            });update()
        }
        draw();ui.pair(sheet.footer,"Cancel","Apply filters",{sheet.close()},{val issue=draft.error();if(issue!=null)error.text=issue else{apply(draft);sheet.close()}})
    }
}
