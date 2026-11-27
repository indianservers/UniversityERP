package app.bestschool.sms

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.widget.LinearLayout
import org.json.JSONObject

class StudentQuickView(private val activity:Activity,private val discreet:Boolean,private val year:String) {
    fun show(row:JSONObject,correct:((()->Unit)->Unit)?=null) {
        val ui=WorkflowUi(activity);val sheet=ui.sheet("Student Quick View","Student, parent and current fee details",7,intArrayOf(686,568,854,769),.76f)
        fun draw(){sheet.content.removeAllViews();val header=ui.row();ui.c.avatar(header,if(discreet)"?" else row.optString("Stud_Name"),51);val copy=ui.column();ui.text(copy,if(discreet)"Recipient hidden"else row.optString("Stud_Name"),19f,true);ui.pill(copy,listOf(row.optString("Course"),row.optString("Section")).filter(String::isNotBlank).joinToString(" · "));ui.pill(copy,"Admission "+row.optString("AdmnNo",row.optString("Stud_ID")),0xFFEFE8FC.toInt(),ReferenceUi.INK);header.addView(copy,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(9)});header.addView(ui.art(7,intArrayOf(686,568,854,769),63,65));sheet.content.addView(header);ui.gap(sheet.content)
            ui.keyValue(sheet.content,"Parent",if(discreet)"Hidden"else row.optString("Father_Name").ifBlank{row.optString("recipient_name").ifBlank{"Not recorded"}})
            ui.keyValue(sheet.content,"Parent Phone",if(discreet)"Hidden"else ComposerUi.contactNumber(row.optString("MobileNumber")))
            if(correct!=null)ui.button(sheet.content,"✎ Correct parent contact",false){correct{draw()}}
            ui.u.academicYear(sheet.content,row.optString("academic_year",year).ifBlank{year})
            val hero=ui.card(sheet.content,0xFF123363.toInt());val r=ui.row();r.addView(ui.art(7,intArrayOf(63,958,190,1069),53,49));val words=ui.column();ui.text(words,"Outstanding Amount",12f,true,android.graphics.Color.WHITE);ui.text(words,if(row.has("balance"))MobileUi.money(row.optDouble("ledger_balance",row.optDouble("balance")))else"Not loaded",25f,true,android.graphics.Color.WHITE);r.addView(words,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(10)});r.addView(ui.art(7,intArrayOf(641,948,818,1080),65,47));hero.addView(r)
            ui.text(sheet.content,"Fee Breakdown",16f,true);val balances=row.optJSONObject("fee_balances");val card=ui.card(sheet.content)
            if(balances==null)ui.text(card,"Fee breakdown has not been loaded for this student.",12f,false,ReferenceUi.MUTED) else {balances.keys().asSequence().toList().sorted().forEach{name->ui.keyValue(card,name,MobileUi.money(balances.optDouble(name)))};ui.pill(card,"Total  "+if(row.has("balance"))MobileUi.money(row.optDouble("ledger_balance",row.optDouble("balance")))else"Not loaded")}
        }
        draw();ui.pair(sheet.footer,"☎ Call Parent","✓ Done",{
            val phone=ContactDialer.number(row.optString("MobileNumber"))
            if(phone==null) {
                AppDialog.Builder(activity).setTitle("Parent contact needs attention")
                    .setMessage("The stored number is missing or contains unsupported characters. Correct the parent's contact before calling.")
                    .setPositiveButton("Correct contact") { _, _ -> correct?.invoke { draw() } }
                    .setNegativeButton("Close",null).show()
            } else runCatching { activity.startActivity(Intent(Intent.ACTION_DIAL,Uri.fromParts("tel",phone,null))) }
                .onFailure { android.widget.Toast.makeText(activity,"No dialer is available",android.widget.Toast.LENGTH_LONG).show() }
        },{sheet.close()})
    }
}
