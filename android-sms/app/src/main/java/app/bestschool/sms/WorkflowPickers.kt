package app.bestschool.sms

import android.app.Activity
import android.content.res.ColorStateList
import android.widget.*

object SmartFields {
    data class Field(val title:String,val token:String,val detail:String,val y:Int)
    val fields=listOf(
        Field("Student name","{Student}","The student's full name.",688),Field("Student ID","{StudentID}","The student's unique ID.",785),
        Field("Class & section","{Class}","The student's class and section.",880),Field("Fee balance","{Amount}","The current pending fee amount.",975),
        Field("Fee heads","{FeeHeads}","The applicable fee heads.",1070),Field("Academic year","{Year}","The active academic year.",1164),
        Field("Date","{Date}","The message or attendance date; not a fee deadline.",1260),Field("Exam name","{Exam}","The name of the selected exam.",1354),
        Field("Total marks","{Marks}","The exam total reported by the school.",1446),Field("School name","{School}","Your school or college name.",1540),
        Field("Due date","{DueDate}","A deadline you explicitly set for this message.",1260))
    fun show(a:Activity,insert:(String)->Unit) {
        val ui=WorkflowUi(a);val sheet=ui.sheet("Insert a field","Personalize every message automatically.",2,intArrayOf(49,390,274,558),.82f)
        val search=ui.input(sheet.content,"Search fields…");val list=ui.column();sheet.content.addView(list)
        fun draw(q:String){list.removeAllViews();fields.filter{(it.title+it.token+it.detail).contains(q,true)}.forEach{field->
            val card=ui.card(list).apply{setPadding(ui.d(8),ui.d(5),ui.d(8),ui.d(5));(layoutParams as LinearLayout.LayoutParams).bottomMargin=ui.d(4)};val r=ui.row();r.addView(ui.art(2,intArrayOf(55,field.y,155,field.y+74),36,32));val copy=ui.column();val title=ui.row();ui.text(title,field.title,13f,true);ui.pill(title,field.token).apply{textSize=9f;setPadding(ui.d(5),ui.d(2),ui.d(5),ui.d(2));layoutParams=LinearLayout.LayoutParams(-2,-2).apply{marginStart=ui.d(6)}};copy.addView(title);ui.text(copy,field.detail,10.5f,false,ReferenceUi.MUTED);r.addView(copy,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(9)})
            val add=ui.column();ui.button(add,"+"){sheet.close();insert(field.token)}.apply{contentDescription="Insert ${field.title}";minimumHeight=ui.d(32);minHeight=ui.d(32);layoutParams=LinearLayout.LayoutParams(-1,ui.d(32))};r.addView(add,LinearLayout.LayoutParams(ui.d(42),-2));card.addView(r)
        };if(list.childCount==0)ui.text(list,"No matching fields")}
        MobileUi.watch(search,::draw);draw("")
    }
}

object FeeHeadPicker {
    fun category(name:String)=when{ name.contains("transport",true)->"Transport";name.contains("computer",true)||name.contains("lab",true)->"Facilities";name.contains("activity",true)->"Activity";name.contains("exam",true)->"Examination";name.contains("term",true)->"Term Fee";name.contains("tuition",true)->"Tuition";else->"Fees" }
    fun show(a:Activity,names:List<String>,selected:Set<String>,done:(Set<String>)->Unit) {
        val ui=WorkflowUi(a);val sheet=ui.sheet("Choose fee heads","Select the fees to include.",3,intArrayOf(55,541,228,705),.73f)
        val choice=selected.toMutableSet();val count=ui.pill(sheet.footer,if(choice.isEmpty())"All fee heads"else"${choice.size} selected");val search=ui.input(sheet.content,"Search fee heads");val list=ui.column();sheet.content.addView(list)
        val all=CheckBox(a).apply{text="Select all";textSize=13f;minHeight=ui.d(42);setTextColor(ReferenceUi.INK);buttonTintList=ColorStateList.valueOf(ReferenceUi.BLUE)};sheet.content.addView(all,1)
        fun draw(q:String){list.removeAllViews();names.distinct().filter{it.contains(q,true)}.forEach{name->val type=category(name);val y=when(type){"Activity"->932;"Facilities"->1022;"Transport"->1108;"Tuition"->1192;"Term Fee"->1279;else->1362};val r=ui.row().apply{background=ui.u.shape(if(name in choice)ReferenceUi.MINT else android.graphics.Color.WHITE,10,android.graphics.Color.TRANSPARENT)}
            val check=CheckBox(a).apply{isChecked=name in choice;minHeight=ui.d(48);minWidth=ui.d(48);minimumWidth=ui.d(48);buttonTintList=ColorStateList.valueOf(ReferenceUi.BLUE);contentDescription="Select fee head $name"};r.addView(check);r.addView(ui.art(3,intArrayOf(122,y,212,y+77),33,33));ui.text(r,name,13f,true).layoutParams=LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(8)};ui.pill(r,type,when(type){"Facilities"->0xFFE3ECFF.toInt();"Term Fee"->0xFFFFEFCE.toInt();"Examination"->0xFFEDE3FF.toInt();else->ReferenceUi.MINT},ReferenceUi.INK);list.addView(r);r.isFocusable=true;r.contentDescription="Toggle fee head $name";r.setOnClickListener{check.isChecked=!check.isChecked};ui.divider(list)
            check.setOnCheckedChangeListener{_,checked->if(checked)choice.add(name)else choice.remove(name);count.text=if(choice.isEmpty())"All fee heads"else"${choice.size} selected";all.setOnCheckedChangeListener(null);all.isChecked=names.isNotEmpty()&&names.all{it in choice};all.setOnCheckedChangeListener{_,v->if(v)choice.addAll(names)else choice.clear();draw(search.text.toString())};r.background=ui.u.shape(if(checked)ReferenceUi.MINT else android.graphics.Color.WHITE,10,android.graphics.Color.TRANSPARENT)}
        };count.text=if(choice.isEmpty())"All fee heads"else"${choice.size} selected";all.setOnCheckedChangeListener(null);all.isChecked=names.isNotEmpty()&&names.all{it in choice};all.setOnCheckedChangeListener{_,v->if(v)choice.addAll(names)else choice.clear();draw(search.text.toString())};if(list.childCount==0)ui.text(list,"No fee heads found.")}
        MobileUi.watch(search,::draw);draw("");ui.pair(sheet.footer,"Cancel","Apply selection",{sheet.close()},{done(choice.toSet());sheet.close()})
    }
}
