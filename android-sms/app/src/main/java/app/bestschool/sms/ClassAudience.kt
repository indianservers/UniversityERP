package app.bestschool.sms

import android.app.*
import android.graphics.Color
import android.view.*
import android.widget.*
import org.json.JSONObject

class ClassAudience(private val a:Activity,private val api:Api,private val courses:List<String>,private val groups:JSONObject) {
    fun show(course:String,section:String,done:(String,String)->Unit) {
        val ui=ReferenceUi(a);val popup=PopupSurface(a,.90f);val dialog=popup.dialog;var selected=course;var selectedSection=section;var college=false
        val body=popup.content
        val intro=ui.row();intro.addView(ui.art(3,54,384,244,541,78,64));val words=ui.column();ui.text(words,"Choose class for ${api.schoolBrand.name}",19f,true);ui.text(words,"Pick a class and section",12f,false,ReferenceUi.MUTED);intro.addView(words,LinearLayout.LayoutParams(0,-2,1f));body.addView(intro);ui.gap(body)
        val tabs=ui.row();body.addView(tabs);val query=ui.input(body,"Search classes or sections");val scroll=ScrollView(a);val list=ui.column();scroll.addView(list);body.addView(scroll,LinearLayout.LayoutParams(-1,ui.d(280)))
        fun isCollege(value:String)=Regex("college|intermediate|degree|b\\.?tech|b\\.?sc|b\\.?com|m\\.?sc|mba|bba|diploma",RegexOption.IGNORE_CASE).containsMatchIn(value)
        fun draw(){ list.removeAllViews();val values=listOf("")+courses.filter { isCollege(it)==college }
            values.filter { it.isBlank() || it.contains(query.text.toString(),true) || (groups.optJSONArray(it)?.toString()?.contains(query.text.toString(),true)==true) }.forEach { name ->
                val card=ui.card(list,if(name==selected)0xFFE8F0FF.toInt() else ReferenceUi.BG).apply { setPadding(ui.d(10),ui.d(2),ui.d(10),ui.d(2)); elevation=0f };val label=ui.text(card,(if(name==selected)"◉  " else "○  ")+name.ifBlank { "All classes" },15f,true);label.minHeight=ui.d(43);label.gravity=Gravity.CENTER_VERTICAL;label.setOnClickListener { selected=name;selectedSection="";draw() }
                if(name.isNotBlank()&&name==selected){ui.text(card,"Select section",12f,false,ReferenceUi.MUTED);val values=groups.optJSONArray(name);val sections=listOf("All")+(0 until(values?.length()?:0)).map { values!!.getString(it) };MobileUi.chips(a,card,sections,setOf(selectedSection.ifBlank{"All"})){ selectedSection=if(it=="All")"" else it;draw() }}
            };if(list.childCount==0)ui.text(list,"No matching classes. Try the other school/college tab.",13f,false,ReferenceUi.MUTED)
        }
        fun tabs(){tabs.removeAllViews();listOf("School","College").forEachIndexed { i,value->val box=ui.column();ui.button(box,value,college==(i==1)){college=i==1;tabs();draw()};tabs.addView(box,LinearLayout.LayoutParams(0,-2,1f)) }}
        MobileUi.watch(query){draw()};tabs();draw();ui.button(popup.footer,"✓  Apply selection"){api.prefs.edit().putString("filter_course",selected.ifBlank{"All classes"}).putString("filter_section",selectedSection.ifBlank{"All sections"}).apply();dialog.dismiss();done(selected,selectedSection)}
        popup.show()
    }
}

class StudentAudienceScreen(private val a:Activity,private val api:Api,private val host:LinearLayout,private val footer:LinearLayout,private val courses:List<String>,private val groups:JSONObject,private val year:String,private val load:(JSONObject,(JSONObject)->Unit)->Unit,private val continueWith:(org.json.JSONArray)->Unit,private val openDetails:((JSONObject)->Unit)?=null) {
    private val ui=ReferenceUi(a);private var course=api.prefs.getString("filter_course","").orEmpty().takeUnless{it=="All classes"}.orEmpty();private var section=api.prefs.getString("filter_section","").orEmpty().takeUnless{it=="All sections"}.orEmpty()
    private var rows=listOf<JSONObject>();private val selection=AudienceSelection();private val selected get()=selection.selected;private var query="";private var limit=30;private var request=0
    private val country=api.prefs.getString("country_code",AppSettings.DEFAULT_COUNTRY_CODE)!!
    private val summary:TextView;private val list:LinearLayout;private val courseText:TextView;private val sectionText:TextView
    init {
        ui.banner(host,"Send messages to students","Notices, updates, reminders and more",6,intArrayOf(52,301,237,443),0xFFE5EEFF.toInt()).also { ui.compactBanner(it) }
        val search=ui.input(host,"Name, admission no. or phone");val controls=ui.groupFields(host,course.ifBlank{"All classes"},section.ifBlank{"All sections"},{choose()},{chooseSection()});courseText=controls.first;sectionText=controls.second
        val stats=ui.card(host,ReferenceUi.MINT);summary=ui.text(stats,"Loading students…",12.5f,true);list=ui.column();host.addView(list);MobileUi.watch(search){query=it;limit=30;draw()};fetch()
    }
    private fun choose(){ClassAudience(a,api,courses,groups).show(course,section){c,s->course=c;section=s;courseText.text=c.ifBlank{"All classes"};sectionText.text=s.ifBlank{"All sections"};fetch()}}
    private fun chooseSection(){val values=(if(course.isBlank())courses else listOf(course)).flatMap{c->groups.optJSONArray(c)?.let{arr->(0 until arr.length()).map{arr.getString(it)}}?:emptyList()}+rows.map{it.optString("Section")}.filter(String::isNotBlank);ui.choice("Section",listOf("All sections")+values.distinct().sorted(),section.ifBlank{"All sections"}){section=it.takeUnless{it=="All sections"}.orEmpty();api.prefs.edit().putString("filter_section",it).apply();sectionText.text=it;fetch()}}
    private fun key(row:JSONObject)=row.optString("Stud_ID")+"/"+row.optString("MobileNumber")
    private fun valid(row:JSONObject)=MessageTools.validPhone(row.optString("MobileNumber"),country)
    private fun fetch(){val version=++request;summary.text="Loading students…";load(JSONObject().put("Course",course).put("Section",section)){result->if(version!=request)return@load;rows=MessageTools.flatten(result.optJSONArray("data")?:org.json.JSONArray());selection.loaded(rows.map(::key).toSet(),rows.map(::key).toSet());draw()}}
    private fun draw(){list.removeAllViews();summary.text="${rows.size} students found  •  ${rows.count(::valid)} mobile numbers available";val matches=rows.filter { row->listOf("Stud_Name","Stud_ID","AdmnNo","MobileNumber").any { row.optString(it).contains(query,true) } }
        val card=ui.card(list);val keys=matches.map(::key)
        val all=ui.checkbox("Select all matching students",selection.all(keys),keys.isNotEmpty()).apply{text="Select all (${keys.size})";setTextColor(ReferenceUi.INK);textSize=14f}
        card.addView(all,LinearLayout.LayoutParams(-1,ui.d(48)))
        all.setOnClickListener { selection.setAll(keys,!selection.all(keys));draw() }
        fun sync(){all.isChecked=selection.all(keys);foot()}
        matches.take(limit).forEach { row->
            val line=ui.row();val name=row.optString("Stud_Name");val check=ui.checkbox("Select $name",key(row) in selected,true)
            line.addView(check,LinearLayout.LayoutParams(ui.d(48),ui.d(54)))
            line.addView(ui.avatar(name.take(1)),LinearLayout.LayoutParams(ui.d(34),ui.d(34)))
            val words=ui.column();ui.text(words,name,14f,true);ui.text(words,row.optString("Course")+" · "+row.optString("Section"),11f,false,ReferenceUi.MUTED)
            ui.text(words,if(api.prefs.getBoolean("discreet",false))"Contact hidden"else if(valid(row))ComposerUi.contactNumber(row.optString("MobileNumber"))else row.optString("MobileNumber").ifBlank{"Missing mobile number"}+" · Needs correction for SMS",10f,false,if(valid(row))0xFF07884A.toInt()else ReferenceUi.MUTED)
            line.addView(words,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(8)})
            if(openDetails!=null){val details=Button(a).apply{text="ⓘ";textSize=20f;isAllCaps=false;contentDescription="View student $name";background=ui.shape(ReferenceUi.BG);setTextColor(ReferenceUi.BLUE);minWidth=0;minimumWidth=0;setPadding(0,0,0,0);setOnClickListener{openDetails.invoke(row)}};line.addView(details,LinearLayout.LayoutParams(ui.d(48),ui.d(48)))}
            line.isFocusable=true;line.contentDescription="Toggle selection for $name";line.setOnClickListener{if(check.isEnabled)check.isChecked=!check.isChecked}
            check.setOnCheckedChangeListener{_,v->selection.set(key(row),v);sync()}
            card.addView(line);card.addView(View(a).apply{setBackgroundColor(0xFFEAE4E2.toInt())},LinearLayout.LayoutParams(-1,ui.d(1)))
        }
        if(matches.isEmpty())ui.text(card,"No students match. Change the class or search.",13f,false,ReferenceUi.MUTED)
        if(matches.size>limit)ui.button(list,"Show more students",false){limit+=30;draw()};foot()
    }
    private fun foot(){
        footer.removeAllViews()
        val chosen=rows.filter { key(it) in selected }
        val ready=chosen.count(::valid)
        ui.text(footer,"${chosen.size} selected · $ready ready for SMS · ${chosen.size-ready} need contact",11f,false,ReferenceUi.MUTED)
        ui.button(footer,"➤  Continue with ${chosen.size} students") {
            if(chosen.isEmpty())Toast.makeText(a,"Select at least one student",Toast.LENGTH_LONG).show()
            else continueWith(org.json.JSONArray(chosen))
        }.isEnabled=chosen.isNotEmpty()
    }
}
