package app.bestschool.sms

import android.app.Activity
import android.text.InputType
import android.widget.*
import org.json.JSONObject

class PendingFeeSheet(private val activity:Activity,private val state:ComposerState,private val country:String) {
    fun show(done:()->Unit) {
        val ui=WorkflowUi(activity);val draft=ComposerState.restore(state.json()).apply{pendingOnly=true};val sheet=ui.sheet("Filter pending fees","Filter by due amount, fee heads and a quick range.",1,intArrayOf(47,445,241,636),.77f)
        sheet.headerActions.layoutParams=LinearLayout.LayoutParams(ui.d(50),-2);val reset=ui.button(sheet.headerActions,"Reset",false){}.apply{textSize=11f;maxLines=1;setPadding(ui.d(3),ui.d(6),ui.d(3),ui.d(6))}
        ui.text(sheet.content,"Minimum due",13f,true);val minimum=ui.input(sheet.content,"Minimum due",draft.minimum).apply{inputType=InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL}
        ui.text(sheet.content,"Maximum due",13f,true);val maximum=ui.input(sheet.content,"Maximum due",draft.maximum).apply{inputType=minimum.inputType}
        val rangeLabel=ui.text(sheet.content,"",11f,true,ReferenceUi.MUTED)
        val ceiling=maxOf(50000.0,state.rows.maxOfOrNull{it.optDouble("balance",0.0)}?:0.0)
        val slider=FeeRangeSlider(activity,ceiling,draft.minimum.toDoubleOrNull()?:0.0,draft.maximum.toDoubleOrNull()?:ceiling){low,high->minimum.setText(low.toLong().toString());maximum.setText(high.toLong().toString())};sheet.content.addView(slider,LinearLayout.LayoutParams(-1,ui.d(36)))
        ui.text(sheet.content,"Quick range",13f,true);val quick=ui.column();sheet.content.addView(quick)
        var headText:TextView?=null
        headText=ui.field(sheet.content,"Fee heads",draft.heads.joinToString().ifBlank{"All fee heads"}){val names=state.rows.flatMap{it.optJSONObject("fee_balances")?.keys()?.asSequence()?.toList()?:it.optString("fee_heads").split(',').map(String::trim)}.filter(String::isNotBlank).distinct().sorted();FeeHeadPicker.show(activity,names,draft.heads){draft.heads=linkedSetOf<String>().apply{addAll(it)};headText?.text=it.joinToString().ifBlank{"All fee heads"};updateCount?.invoke()}}
        val count=ui.pill(sheet.footer,"");val error=ui.text(sheet.footer,"",11f,true,0xFFB42E3C.toInt())
        fun update(){val validation=TemplateTokens.rangeError(draft.minimum,draft.maximum);error.text=validation.orEmpty();count.text="${draft.visible(country).count{draft.due(it)>0}} matching students";rangeLabel.text=(draft.minimum.ifBlank{"0"})+" to "+draft.maximum.ifBlank{"Any amount"};slider.setAmounts(draft.minimum,draft.maximum)}
        updateCount=::update
        fun chooseRange(min:String,max:String){minimum.setText(min);maximum.setText(max)}
        ui.chips(quick,listOf("Any amount","₹1k – ₹10k","₹10k+")){when(it){"Any amount"->chooseRange("","");"₹1k – ₹10k"->chooseRange("1000","10000");else->chooseRange("10000","")}}
        MobileUi.watch(minimum){draft.minimum=it;update()};MobileUi.watch(maximum){draft.maximum=it;update()}
        fun reset(){draft.heads.clear();headText?.text="All fee heads";chooseRange("","");update()};reset.setOnClickListener{reset()}
        val actions=ui.row();val clearBox=ui.column();val cancelBox=ui.column();val applyBox=ui.column();ui.button(clearBox,"Clear",false){reset()};ui.button(cancelBox,"Cancel",false){sheet.close()};ui.button(applyBox,"Apply filters"){val issue=TemplateTokens.rangeError(draft.minimum,draft.maximum);if(issue!=null)error.text=issue else{state.minimum=draft.minimum;state.maximum=draft.maximum;state.heads=draft.heads;state.pendingOnly=true;sheet.close();done()}};actions.addView(clearBox,LinearLayout.LayoutParams(0,-2,.8f));actions.addView(cancelBox,LinearLayout.LayoutParams(0,-2,.9f).apply{marginStart=ui.d(4)});actions.addView(applyBox,LinearLayout.LayoutParams(0,-2,1.3f).apply{marginStart=ui.d(4)});sheet.footer.addView(actions);update()
    }
    private var updateCount:(()->Unit)?=null
}

object SaveTemplateSheet {
    fun show(activity:Activity,api:Api,body:String,kind:String,save:(JSONObject,(Result<JSONObject>)->Unit)->Unit) {
        val ui=WorkflowUi(activity);val sheet=ui.sheet("Save as template","Reuse this message for future updates.",4,intArrayOf(72,503,287,731),.76f)
        ui.text(sheet.content,"Template name",13f,true);val name=ui.input(sheet.content,"Template name")
        var category=when(kind){"fee-reminders"->"Fees";"absentees"->"Attendance";"exam-results"->"Exams";"greetings"->"Greetings";else->"Custom"}
        lateinit var categoryText:TextView;categoryText=ui.field(sheet.content,"Category",category){ui.u.choice("Template category",listOf("Fees","Attendance","Exams","Greetings","Custom"),category){category=it;categoryText.text=it}}
        ui.text(sheet.content,"Channel",13f,true);val channels=ui.row();val sms=CheckBox(activity).apply{text="SMS";isChecked=true;minHeight=ui.d(44);setTextColor(ReferenceUi.INK)};val wa=CheckBox(activity).apply{text="WhatsApp";isChecked=true;minHeight=ui.d(44);setTextColor(ReferenceUi.INK)};channels.addView(sms,LinearLayout.LayoutParams(0,-2,1f));channels.addView(wa,LinearLayout.LayoutParams(0,-2,1f));sheet.content.addView(channels)
        sms.textSize=13f;wa.textSize=13f
        fun paintChannels(){sms.buttonTintList=android.content.res.ColorStateList.valueOf(ReferenceUi.BLUE);wa.buttonTintList=android.content.res.ColorStateList.valueOf(0xFF009E62.toInt());sms.background=ui.u.shape(if(sms.isChecked)0xFFE6EEFF.toInt()else android.graphics.Color.WHITE,11,ReferenceUi.BLUE);wa.background=ui.u.shape(if(wa.isChecked)ReferenceUi.MINT else android.graphics.Color.WHITE,11,0xFF58BB94.toInt());sms.setPadding(ui.d(6),ui.d(4),ui.d(6),ui.d(4));wa.setPadding(ui.d(6),ui.d(4),ui.d(6),ui.d(4))}
        sms.setOnCheckedChangeListener{_,_->paintChannels()};wa.setOnCheckedChangeListener{_,_->paintChannels()};(wa.layoutParams as LinearLayout.LayoutParams).marginStart=ui.d(7);paintChannels()
        ui.text(sheet.content,"Message preview",13f,true);val preview=ui.c.bubble(sheet.content,body).apply{background=ui.u.shape(0xFFFFF8ED.toInt(),13,0xFFECD9B6.toInt())};val highlighted=android.text.SpannableString(body);TemplateTokens.pattern.findAll(body).forEach{token->highlighted.setSpan(android.text.style.BackgroundColorSpan(0xFFFFE3A0.toInt()),token.range.first,token.range.last+1,android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);highlighted.setSpan(android.text.style.ForegroundColorSpan(0xFF704100.toInt()),token.range.first,token.range.last+1,android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)};preview.text=highlighted
        val favorite=Switch(activity).apply{text="Add to favorites";isChecked=true;minHeight=ui.d(48);setTextColor(ReferenceUi.INK);textSize=13f};sheet.content.addView(favorite);ui.text(sheet.content,"Keep this template handy for future messages.",11f,false,ReferenceUi.MUTED)
        val error=ui.text(sheet.footer,"",11f,true,0xFFB42E3C.toInt());var saving=false
        val buttons=ui.row();val cancel=ui.column();val submit=ui.column();ui.button(cancel,"Cancel",false){sheet.close()};val button=ui.button(submit,"▣ Save template"){}
        buttons.addView(cancel,LinearLayout.LayoutParams(0,-2,1f));buttons.addView(submit,LinearLayout.LayoutParams(0,-2,1.3f).apply{marginStart=ui.d(6)});sheet.footer.addView(buttons)
        button.setOnClickListener{if(saving)return@setOnClickListener;if(name.text.isBlank()||body.isBlank()){error.text="Enter a template name and message";return@setOnClickListener};if(!sms.isChecked&&!wa.isChecked){error.text="Choose at least one channel";return@setOnClickListener};saving=true;button.isEnabled=false;error.text="Saving…"
            val payload=JSONObject().put("template_name",name.text.toString().trim()).put("body_text",body).put("channel_type",if(sms.isChecked&&wa.isChecked)"multichannel" else if(sms.isChecked)"sms" else "whatsapp").put("notes","category:"+category.lowercase()).put("is_active",true)
            save(payload){result->saving=false;button.isEnabled=true;result.onSuccess{response->if(favorite.isChecked){val id=(response.optJSONObject("data")?:response).optString("id",name.text.toString().trim());val key="favorites_"+api.draftScope;val ids=api.prefs.getStringSet(key,emptySet())!!.toMutableSet();ids.add(id);api.prefs.edit().putStringSet(key,ids).apply()};sheet.close();Toast.makeText(activity,"Template saved",Toast.LENGTH_LONG).show()}.onFailure{error.text=it.message?:"Could not save template. Try again."}}
        }
    }
}
