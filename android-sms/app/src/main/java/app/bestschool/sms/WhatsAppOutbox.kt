package app.bestschool.sms

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject

/** Click-to-chat handoff; never claims a WhatsApp delivery receipt. */
class WhatsAppOutbox(private val activity: Activity, private val api: Api, private val screen: (String) -> LinearLayout, private val home: () -> Unit) {
    private val key get() = "wa_outbox_" + api.draftScope
    fun start(recipients: JSONArray) {
        if (api.prefs.contains(key)) {
            AppDialog.Builder(activity).setMessage("Replace the existing WhatsApp phone batch? Its progress will be cleared.")
                .setNegativeButton("Keep existing") { _, _ -> show() }.setPositiveButton("Replace") { _, _ -> saveNew(recipients) }.show()
        } else saveNew(recipients)
    }
    private fun saveNew(recipients: JSONArray) { save(JSONObject().put("batch_id", java.util.UUID.randomUUID().toString()).put("recipients", recipients).put("index", 0).put("marked_sent", 0).put("skipped", 0).put("opened", false)); show() }
    private fun save(state: JSONObject) {
        if (!state.has("batch_id")) state.put("batch_id", java.util.UUID.randomUUID().toString())
        val historyKey = "wa_history_" + api.draftScope
        val old = JSONArray(api.prefs.getString(historyKey, "[]")); val records = linkedMapOf<String, JSONObject>()
        repeat(old.length()) { val item = old.getJSONObject(it); records[item.optString("local_id")] = item }
        val rows = state.getJSONArray("recipients")
        repeat(rows.length()) { i -> val row = rows.getJSONObject(i); val id = state.getString("batch_id") + "/" + i
            records[id] = JSONObject(row.toString()).put("local_id", id).put("history_channel", "Phone WhatsApp").put("status", row.optString("handoff_status", if (i == state.optInt("index") && state.optBoolean("opened")) "chat_opened" else "prepared"))
                .put("batch_id", state.getString("batch_id")).put("batch_label", "Phone WhatsApp " + state.getString("batch_id").take(8)).put("created_at", row.optString("handoff_at", java.time.LocalDateTime.now().toString()))
        }
        api.prefs.edit().putString(key, state.toString()).putString(historyKey, JSONArray(records.values.toList().takeLast(1000)).toString()).commit()
    }
    fun show() {
        val parent = screen("")
        val ui = WorkflowUi(activity); ui.c.brand(parent, api.prefs.getString("school", "BestSchool")!!)
        val raw = api.prefs.getString(key, null)
        if (raw == null) { ui.title(parent, "WhatsApp batch", "No saved phone batch. Prepare recipients from Compose.", 5, intArrayOf(510,155,699,383)); ui.button(parent, "Home", false, home); return }
        val state = JSONObject(raw); val recipients = state.getJSONArray("recipients"); val index = state.optInt("index").coerceIn(0, recipients.length()); state.put("index", index)
        val top = ui.row(); val heading = ui.column(); ui.text(heading, "WhatsApp batch", 21f, true); ui.text(heading, "Send one by one and confirm each message yourself.", 12f, false, ReferenceUi.MUTED); top.addView(heading, LinearLayout.LayoutParams(0,-2,1f))
        val options = ui.column(); val menu = ui.button(options, "⋮", false) {}; top.addView(ui.art(5,intArrayOf(510,155,699,383),105,95));top.addView(options, LinearLayout.LayoutParams(ui.d(28),-2)); parent.addView(top)
        menu.setOnClickListener { ui.u.choice("Batch options",listOf("Home","Clear batch")){item->if(item=="Home")home()else AppDialog.Builder(activity).setTitle("Clear this batch?").setMessage("Clear saved WhatsApp messages and progress? Local handoff history stays available.").setNegativeButton("Cancel",null).setPositiveButton("Clear"){_,_->api.prefs.edit().remove(key).apply();show()}.show()} }
        val counts = ui.card(parent); val summary = ui.row()
        listOf("${state.optInt("marked_sent")} sent by you", "${state.optInt("skipped")} skipped", "${recipients.length()-index} remaining").forEachIndexed { i, value -> val box=ui.column();ui.pill(box,value,if(i==1)0xFFFFEFCE.toInt() else if(i==2)0xFFE7EDFF.toInt() else ReferenceUi.MINT,ReferenceUi.INK);summary.addView(box,LinearLayout.LayoutParams(0,-2,1f)) }; counts.addView(summary)
        ui.text(parent, "Progress: $index of ${recipients.length()} processed", 12f, true)
        parent.addView(ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply { max=recipients.length(); progress=index; progressTintList=android.content.res.ColorStateList.valueOf(0xFF09B76A.toInt()) }, LinearLayout.LayoutParams(-1,ui.d(9)))
        ui.gap(parent)
        if(index < recipients.length()) {
            val recipient = recipients.getJSONObject(index); val card = ui.card(parent); val discreet=api.prefs.getBoolean("discreet",false)
            val identity=ui.row();ui.c.avatar(identity,if(discreet)"?"else recipient.optString("recipient_name"),45);val copy=ui.column();ui.text(copy,"${index+1} of ${recipients.length()} · "+if(discreet)"Recipient hidden"else recipient.optString("recipient_name"),16f,true);ui.text(copy,if(discreet)"Contact hidden"else listOf(recipient.optString("course"),recipient.optString("section"),ComposerUi.contactNumber(recipient.optString("mobile_number"))).filter(String::isNotBlank).joinToString(" · "),11f,false,ReferenceUi.MUTED);identity.addView(copy,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(8)});card.addView(identity)
            ui.pill(card,if(state.optBoolean("opened"))"Chat opened · sending unverified"else"Ready to open chat")
            ui.text(card,"Message to send (editable)",13f,true)
            val message=ui.input(card,"WhatsApp message",recipient.optString("message_body"),true).apply { minLines=2;maxLines=6;filters=arrayOf(android.text.InputFilter.LengthFilter(6000)) }
            MobileUi.watch(message){recipient.put("message_body",it);save(state)}
            val help=ui.card(parent,0xFFFFF7E5.toInt());ui.text(help,"How to send (WhatsApp)",15f,true);val steps=ui.row()
            listOf("1  Open chat" to "Open the prepared WhatsApp chat with this parent.","2  Tap Send" to "In WhatsApp, tap Send to share the message.","3  Return here" to "Return and tap 'I sent it' to continue.").forEach{step->val box=ui.column().apply{setPadding(ui.d(4),ui.d(6),ui.d(4),ui.d(6))};ui.text(box,step.first,11f,true);ui.text(box,step.second,10f,false,ReferenceUi.MUTED);steps.addView(box,LinearLayout.LayoutParams(0,-2,1f))};help.addView(steps)
            ui.button(parent,"Open WhatsApp chat") {
                val body=message.text.toString().trim()
                if(body.isBlank()||TemplateTokens.pattern.containsMatchIn(body)){Toast.makeText(activity,"Enter a message and resolve all personalized fields first",Toast.LENGTH_LONG).show();return@button}
                recipient.put("message_body",body);save(state);openChat(recipient){state.put("opened",true);recipient.put("handoff_status","chat_opened").put("handoff_at",java.time.LocalDateTime.now().toString());save(state);show()}
            }.apply { background=android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.TL_BR,intArrayOf(0xFF00B558.toInt(),0xFF007937.toInt())).apply{cornerRadius=ui.d(12).toFloat()} }
            ui.button(parent,"I sent it · next recipient") {
                if(!state.optBoolean("opened")){Toast.makeText(activity,"Open this chat and send in WhatsApp first",Toast.LENGTH_LONG).show();return@button}
                recipient.put("handoff_status","manual_sent").put("handoff_at",java.time.LocalDateTime.now().toString());state.put("index",index+1).put("marked_sent",state.optInt("marked_sent")+1).put("opened",false);save(state);show()
            }.isEnabled=state.optBoolean("opened")
            ui.button(parent,"Skip recipient",false){recipient.put("handoff_status","skipped").put("handoff_at",java.time.LocalDateTime.now().toString());state.put("index",index+1).put("skipped",state.optInt("skipped")+1).put("opened",false);save(state);show()}
        } else { ui.pill(parent,"Batch complete · manual confirmations only");ui.button(parent,"Home",false,home) }
        ui.pill(parent,"Your confirmation records sending; delivery is not verified.",0xFFE3EEFF.toInt(),ReferenceUi.INK)
    }
    @Suppress("DEPRECATION")
    private fun openChat(recipient: JSONObject, opened: () -> Unit) {
        val installed = listOf("com.whatsapp", "com.whatsapp.w4b").filter { runCatching { activity.packageManager.getPackageInfo(it, 0) }.isSuccess }
        if (installed.isEmpty()) { AppDialog.Builder(activity).setMessage("Install WhatsApp or WhatsApp Business on this phone, then resume this batch.").setPositiveButton("OK", null).show(); return }
        fun launch(packageName: String) {
            val url = "https://wa.me/" + recipient.getString("mobile_number").removePrefix("+") + "?text=" + Uri.encode(recipient.getString("message_body"))
            try { activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(packageName)); opened() }
            catch (error: Exception) { Toast.makeText(activity, "Could not open WhatsApp: ${error.message}", Toast.LENGTH_LONG).show() }
        }
        if (installed.size == 1) launch(installed[0]) else AppDialog.Builder(activity).setTitle("Choose WhatsApp app")
            .setItems(arrayOf("WhatsApp", "WhatsApp Business")) { _, index -> launch(installed[index]) }.show()
    }
}
