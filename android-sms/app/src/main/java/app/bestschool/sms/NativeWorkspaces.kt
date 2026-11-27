package app.bestschool.sms

import android.app.Activity
import android.view.Gravity
import android.widget.*
import org.json.JSONObject
import java.net.URLEncoder
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

/** Native read-only ERP workspaces. Web management is always an explicit secondary action. */
class NativeWorkspaces(private val a:Activity,private val host:LinearLayout,private val year:String,
    private val load:(String,(Result<JSONObject>)->Unit)->Unit,private val action:(String)->Unit,
    private val campaign:(String,String)->Unit,private val web:(String)->Unit) {
    private val ui=ReferenceUi(a);private var generation=0
    private fun enc(s:String)=URLEncoder.encode(s,"UTF-8")
    private fun reset(icon:Int,title:String,detail:String){generation++;host.removeAllViews();val line=ui.row();line.addView(HomeDashboard.moduleIcon(a,icon,55));val words=ui.column();ui.text(words,title,19f,true);ui.text(words,detail,12f,false,ReferenceUi.MUTED);line.addView(words,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(10)});host.addView(line);ui.gap(host)}
    private fun remote(path:String,render:(LinearLayout,JSONObject)->Unit){val panel=ui.column();host.addView(panel);val token=++generation
        fun run(){panel.removeAllViews();ui.text(panel,"Loading school data…",13f,false,ReferenceUi.MUTED);load(path){result->if(generation!=token)return@load;panel.removeAllViews();result.fold({data->try{check(!data.has("error"));render(panel,data);ui.button(panel,"Refresh",false){run()}}catch(_:Exception){panel.removeAllViews();failure(panel,::run)}},{failure(panel,::run)})}}
        run()
    }
    private fun failure(p:LinearLayout,retry:()->Unit){val card=ui.card(p);ui.text(card,"Data unavailable",16f,true);ui.text(card,"Check your connection and school access, then retry. No records are assumed to be zero.",12f,false,ReferenceUi.MUTED);ui.button(card,"Retry",false,retry)}
    private fun online(label:String,path:String){ui.gap(host);ui.text(host,"Advanced management",11f,false,ReferenceUi.MUTED);ui.button(host,label,false){web(path)}.apply{textSize=12f;minHeight=ui.d(44);gravity=Gravity.START or Gravity.CENTER_VERTICAL;background=ui.shape(android.graphics.Color.TRANSPARENT,10,android.graphics.Color.TRANSPARENT)}}
    private fun empty(p:LinearLayout,text:String){val card=ui.card(p,0xFFF0F5FF.toInt());ui.text(card,text,13f,false,ReferenceUi.MUTED)}
    private fun record(p:LinearLayout,title:String,detail:String,open:()->Unit){val card=ui.card(p);ui.text(card,title,14f,true);ui.text(card,detail,11.5f,false,ReferenceUi.MUTED);card.minimumHeight=ui.d(58);card.isFocusable=true;card.contentDescription=title+". Open details";card.setOnClickListener{open()}}
    private fun details(title:String,icon:Int,values:List<Pair<String,String>>){val popup=PopupSurface(a);popup.heading(title,"School records",HomeDashboard.moduleIcon(a,icon,48));val w=WorkflowUi(a);values.forEach{w.keyValue(popup.content,it.first,it.second.ifBlank{"Not recorded"})};popup.action("Done",false){popup.dialog.dismiss()};popup.show()}
    private fun searchable(p:LinearLayout,rows:List<JSONObject>,hint:String,draw:(LinearLayout,JSONObject)->Unit){val search=ui.input(p,hint);val count=ui.text(p,"",11f,false,ReferenceUi.MUTED);val list=ui.column();p.addView(list);var limit=40
        fun render(q:String){list.removeAllViews();val matches=rows.filter{row->q.isBlank()||row.keys().asSequence().any{NativeModuleData.text(row,it).contains(q,true)}};count.text="${matches.size} matching records";matches.take(limit).forEach{draw(list,it)};if(matches.isEmpty())empty(list,"No records match. Try another search.");if(matches.size>limit)ui.button(list,"Show more",false){limit+=40;render(q)}}
        MobileUi.watch(search){limit=40;render(it)};render("")
    }
    fun transport(tab:String="Routes",route:String=""){
        reset(6,"School transport","Browse route and vehicle records inside the app")
        val tabs=ui.row();listOf("Routes","Vehicles","Stops","Students").forEach{name->val cell=ui.text(tabs,name,12f,tab==name,if(tab==name)android.graphics.Color.WHITE else ReferenceUi.INK).apply{gravity=Gravity.CENTER;minimumHeight=ui.d(48);background=ui.shape(if(tab==name)ReferenceUi.BLUE else android.graphics.Color.WHITE,12,0xFFDCE3F1.toInt());isFocusable=true;contentDescription=name+if(tab==name)", selected"else"";setOnClickListener{transport(name)}};cell.layoutParams=LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(2);marginEnd=ui.d(2)}};host.addView(tabs);ui.gap(host,6)
        val path=when(tab){"Vehicles"->"/transport/buses";"Stops"->"/transport/stops"+(if(route.isBlank())""else"?route="+enc(route));"Students"->"/transport/assignments";else->"/transport/routes"}
        remote(path){p,data->val key=when(tab){"Vehicles"->"buses";"Stops"->"stops";"Students"->"assignments";else->"routes"};check(data.optJSONArray(key)!=null);val all=NativeModuleData.rows(data,key);val rows=if(tab=="Students")all.filter(NativeModuleData::assigned)else all
            ui.text(p,if(route.isNotBlank())"Route: $route"else if(tab=="Students")"${rows.size} assigned students · ${all.size} student records checked"else"${rows.size} ${tab.lowercase()}",12f,true)
            if(rows.isEmpty())empty(p,if(tab=="Students")"No students have a saved transport route."else"No ${tab.lowercase()} have been added yet.")else searchable(p,rows,"Search ${tab.lowercase()}"){list,row->
                fun t(vararg keys:String)=NativeModuleData.text(row,*keys)
                when(tab){
                    "Vehicles"->record(list,t("Plate_tag","VIN"),listOf(t("Make","Model"),t("Route"),t("Current_Driver")).filter(String::isNotBlank).joinToString(" · ")){details("Vehicle details",6,listOf("Registration" to t("Plate_tag"),"VIN" to t("VIN"),"Make / model" to listOf(t("Make"),t("Model")).filter(String::isNotBlank).joinToString(" "),"Route" to t("Route"),"Driver" to t("Current_Driver"),"Contact" to ComposerUi.contactNumber(t("Mobile")),"Capacity" to t("Capacity")))}
                    "Stops"->record(list,t("Stop"),listOf(t("RouteNo"),"Pickup "+t("PickupTime").ifBlank{"not recorded"},"Drop "+t("DropTime").ifBlank{"not recorded"}).joinToString(" · ")){details("Stop details",6,listOf("Stop" to t("Stop"),"Route" to t("RouteNo"),"Stop order" to t("StopOrder"),"Pickup time" to t("PickupTime"),"Drop time" to t("DropTime"),"Assigned students" to t("student_count")))}
                    "Students"->record(list,t("Stud_Name"),listOf(NativeModuleData.scope(row),"Pickup: "+t("InRouteNo").ifBlank{"not assigned"},"Drop: "+t("OutRouteNo").ifBlank{"not assigned"}).joinToString(" · ")){details("Student transport",6,listOf("Student" to t("Stud_Name"),"Class / section" to NativeModuleData.scope(row),"Pickup route" to t("InRouteNo"),"Pickup stop" to t("InStop"),"Drop route" to t("OutRouteNo"),"Drop stop" to t("OutStop")))}
                    else->record(list,t("Route"),"${t("stop_count")} stops · ${t("bus_count")} vehicles · ${t("student_count")} students"){transport("Stops",t("Route"))}
                }
            }
        };online("Manage transport online","TransportManagement.html")
    }
    fun reports(){reset(7,"School reports","Current school fees and communication reports")
        remote("/frmFeesReport/summary?scope=Institute&use_course_filter=0&academic_year="+enc(year)){p,data->val card=ui.card(p,ReferenceUi.MINT);ui.text(card,"Fee overview",16f,true)
            listOf("Students" to "total_students","Fees collected" to "total_paid","Pending balance" to "total_remaining").forEach{(label,key)->val number=NativeModuleData.number(data,key);val value=if(number==null)"Not reported"else if(key=="total_students")number.toLong().toString()else MobileUi.money(number);WorkflowUi(a).keyValue(card,label,value)}
            ui.text(card,"Institute totals for $year",10.5f,false,ReferenceUi.MUTED)
        }
        ui.menuCard(host,1,"Fee reminders","Review students with pending balances"){action("fees")};ui.menuCard(host,5,"Message delivery report","Search SMS and WhatsApp history"){action("messages")}
        online("Open detailed fee reports online","FeeReports.html")
    }
    fun certificates(){reset(8,"Issued certificates","Search the latest 500 issued school records")
        remote("/student-certificates?limit=500"){p,data->check(data.optJSONArray("certificates")!=null);val rows=NativeModuleData.rows(data,"certificates");if(rows.isEmpty())empty(p,"No issued certificates are recorded yet.")else searchable(p,rows,"Search student, certificate or class"){list,row->fun t(vararg keys:String)=NativeModuleData.text(row,*keys)
            record(list,t("stud_name"),listOf(t("certificate_type"),t("certificate_id"),t("academic_year")).filter(String::isNotBlank).joinToString(" · ")){details("Certificate details",8,listOf("Student" to t("stud_name"),"Certificate" to t("certificate_id"),"Type" to t("certificate_type"),"Class / section" to NativeModuleData.scope(row),"Academic year" to t("academic_year"),"Admission number" to t("admn_no"),"Issued" to t("issued_at").replace('T',' '),"Issued by" to t("issued_by"),"Status" to t("status")))}
        }};online("Certificate design and issuing online","CertificateTemplates.html")
    }
    fun calendar(){reset(5,"School calendar","Choose a date for school records and messages")
        remote("/institute-working-days/workspace?academic_year="+enc(year)){p,data->var chosen=LocalDate.now();val calendar=CalendarView(a);p.addView(calendar,LinearLayout.LayoutParams(-1,ui.d(360)));val day=ui.column();p.addView(day)
            fun render(){day.removeAllViews();ui.text(day,chosen.toString(),15f,true);val records=NativeModuleData.calendar(data,chosen.toString());if(records.isEmpty())empty(day,if(NativeModuleData.calendarContains(data,chosen))"No day-specific calendar entry is recorded for this date."else"This date is outside the loaded academic calendar ($year).")else records.forEach{row->record(day,NativeModuleData.scope(row),listOf(NativeModuleData.text(row,"status"),NativeModuleData.text(row,"note")).filter(String::isNotBlank).joinToString(" · ")){details("Calendar entry",5,listOf("Date" to chosen.toString(),"Scope" to NativeModuleData.scope(row),"Status" to NativeModuleData.text(row,"status"),"Note" to NativeModuleData.text(row,"note")))}}
                ui.button(day,"Absence alerts for this date",false){campaign("absentees",chosen.toString())};ui.button(day,"Birthday greetings for this date",false){campaign("greetings",chosen.toString())}
                val month=chosen.month.getDisplayName(TextStyle.FULL,Locale.ENGLISH);val monthly=NativeModuleData.monthly(data,chosen);if(monthly.isNotEmpty()){ui.text(day,"Recorded monthly totals · $month",13f,true);searchable(day,monthly,"Search calendar class / section"){list,row->record(list,NativeModuleData.scope(row),"Working total: "+NativeModuleData.text(row,"working")+" · "+NativeModuleData.text(row,"source")){details("Monthly calendar entry",5,listOf("Scope" to NativeModuleData.scope(row),"Month" to month,"Recorded working total" to NativeModuleData.text(row,"working"),"Holidays" to NativeModuleData.text(row,"holidays"),"Source" to NativeModuleData.text(row,"source"),"Review note" to NativeModuleData.text(row,"review_note")))}}}
            }
            calendar.setOnDateChangeListener{_,y,m,d->chosen=LocalDate.of(y,m+1,d);render()};render()
        }
    }
    fun timetable(){reset(4,"Saved timetable","Read saved class lessons inside the app")
        remote("/timetable-builder-v2/state"){p,data->val state=data.optJSONObject("state")?:error("Timetable unavailable");val saved=NativeModuleData.saved(state);val ids=saved.keys().asSequence().toList();val classes=NativeModuleData.rows(state,"classes").associateBy{NativeModuleData.text(it,"id")}
            if(ids.isEmpty())empty(p,"No saved class timetable is available. Draft schedules are not shown as saved lessons.")else{
                fun label(id:String)=NativeModuleData.text(saved.getJSONObject(id),"classLabel").ifBlank{classes[id]?.let{listOf(NativeModuleData.text(it,"name"),NativeModuleData.text(it,"section")).filter(String::isNotBlank).joinToString(" · ")}.orEmpty()}.ifBlank{"Saved class"}
                var selected=ids.first();var chosen="";val controls=ui.column();p.addView(controls);val lessons=ui.column();p.addView(lessons)
                fun draw(){controls.removeAllViews();lessons.removeAllViews();val entry=saved.getJSONObject(selected);val week=entry.optJSONObject("week")?:JSONObject();val days=NativeModuleData.orderedDays(week.keys().asSequence().toList());if(chosen !in days)chosen=LocalDate.now().dayOfWeek.getDisplayName(TextStyle.FULL,Locale.ENGLISH).takeIf{it in days}?:days.firstOrNull().orEmpty()
                    ui.field(controls,"Class / section",label(selected),0){ui.choice("Saved timetable class",ids.map(::label),label(selected)){name->selected=ids.first{label(it)==name};chosen="";draw()}}
                    ui.field(controls,"Day",chosen.ifBlank{"No saved days"},2){if(days.isNotEmpty())ui.choice("Timetable day",days,chosen){chosen=it;draw()}}
                    ui.text(controls,"Saved: "+NativeModuleData.text(entry,"savedAt").replace('T',' ').ifBlank{"Date not recorded"},11f,false,ReferenceUi.MUTED)
                    val slots=week.optJSONArray(chosen);if(slots==null||slots.length()==0)empty(lessons,"No lessons saved for this day.")else repeat(slots.length()){index->val row=slots.optJSONObject(index);val card=ui.card(lessons);ui.text(card,"Period ${index+1} · "+(row?.let{NativeModuleData.text(it,"subjectName")}.orEmpty().ifBlank{"No lesson recorded"}),14f,true);if(row!=null)ui.text(card,listOf(NativeModuleData.text(row,"teacherName"),NativeModuleData.text(row,"roomName")).filter(String::isNotBlank).joinToString(" · "),12f,false,ReferenceUi.MUTED)}
                };draw()
            }
        };online("Edit timetable online","TimetableBuilder2.html")
    }
}
