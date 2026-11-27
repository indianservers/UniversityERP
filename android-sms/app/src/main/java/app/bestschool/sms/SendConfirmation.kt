package app.bestschool.sms

import android.app.Activity
import android.widget.*
import org.json.JSONArray

/** Last explicit gate: opening the sheet never starts a send. */
class SendConfirmation(private val activity: Activity, input: JSONArray, private val channel: Int, private val send: (JSONArray) -> Unit) {
    private val recipients = JSONArray(input.toString())
    fun show() {
        val ui = ComposerUi(activity)
        val sheet = ui.sheet("Ready to send?", "${recipients.length()} personalized messages", 7, intArrayOf(260,580,647,766), .88f)
        val summary = ui.card(sheet.content)
        val name = listOf("SIM SMS", "WhatsApp on phone", "WhatsApp Business API")[channel]
        ui.text(summary, "Channel", 14f, true); ui.text(summary, name)
        ui.text(summary, "Recipients", 14f, true); ui.text(summary, "${recipients.length()} recipients")
        if (channel == 0) { ui.text(summary, "Estimated SMS segments", 14f, true); ui.text(summary, (0 until recipients.length()).sumOf { ComposerState.segments(recipients.getJSONObject(it).getString("message_body")).first }.toString()) }
        ui.text(sheet.content, "Message preview", 16f, true)
        val discreet = activity.getSharedPreferences("settings", 0).getBoolean("discreet", false)
        for (i in 0 until minOf(3, recipients.length())) {
            val row = recipients.getJSONObject(i); val card = ui.card(sheet.content)
            ui.text(card, if(discreet) "Recipient hidden" else row.optString("recipient_name", "Recipient"), 14f, true)
            if (!discreet) ui.text(card, ComposerUi.contactNumber(row.optString("mobile_number")), 12f, false, ReferenceUi.MUTED)
            ui.bubble(card, row.getString("message_body"), true)
        }
        if (recipients.length() > 3) ui.text(sheet.content, "First 3 shown. All ${recipients.length()} messages are available on the review screen.", 12f)
        ui.badge(sheet.content, if(channel == 0) "Carrier charges may apply per SMS segment." else if(channel == 1) "Each chat needs your final Send tap in WhatsApp." else "Uses the school's configured WhatsApp Business provider.")
        var submitted = false
        val button = ui.button(sheet.footer, if(channel == 1) "Prepare ${recipients.length()} chats" else "Send ${recipients.length()} messages") { }
        button.setOnClickListener { if (!submitted) { submitted = true; button.isEnabled = false; sheet.close(); send(JSONArray(recipients.toString())) } }
        ui.button(sheet.footer, "← Back to review", false) { sheet.close() }
    }
}
