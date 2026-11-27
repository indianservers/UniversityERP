package app.bestschool.sms

import android.app.Activity
import android.widget.*
import org.json.JSONObject

class TemplateEditor(private val activity: Activity, private val school: String, private val identityHeader: ((LinearLayout) -> Unit)? = null) {
    fun mount(parent: LinearLayout, footer: LinearLayout, item: JSONObject, save: (JSONObject, (Result<Unit>) -> Unit) -> Unit, cancel: () -> Unit, delete: (() -> Unit)? = null) {
        val ui = ComposerUi(activity)
        if (identityHeader != null) identityHeader.invoke(parent) else ui.brand(parent, school)
        ui.intro(parent, "Edit template", "Update your reusable message template", 6, intArrayOf(646,155,844,323))
        ui.text(parent, "Template name *", 13f, true); val name = ui.input(parent, "Template name", item.optString("template_name"))
        ui.text(parent, "Subject (optional)", 13f, true); val subject = ui.input(parent, "Subject", item.optString("subject_line"))
        var channel = item.optString("channel_type", "multichannel")
        val channels = linkedMapOf("sms" to "SMS", "whatsapp" to "WhatsApp", "multichannel" to "SMS & WhatsApp")
        val channelButton = ui.button(parent, "Channel: ${channels[channel] ?: "SMS & WhatsApp"}", false) { }
        channelButton.setOnClickListener { ui.ui.choice("Channel", channels.values.toList()) { label -> channel = channels.entries.first { it.value == label }.key; channelButton.text = "Channel: $label" } }
        ui.text(parent, "Message body *", 13f, true)
        val body = ui.input(parent, "Message body", item.optString("body_text"), true).apply { minLines = 4; filters = arrayOf(android.text.InputFilter.LengthFilter(6000)) }
        ui.text(parent, "Insert variable", 12f, false, ReferenceUi.MUTED)
        MobileUi.chips(activity, parent, listOf("{Student}", "{Amount}", "{FeeHead}", "{DueDate}", "{School}", "{Class}"), emptySet()) { token -> val position = body.selectionStart.coerceAtLeast(0); body.text.insert(position, token) }
        val counter = ui.text(parent, "", 11f, false, ReferenceUi.MUTED)
        val preview = ui.card(parent, ReferenceUi.MINT); ui.text(preview, "Live preview · example data", 16f, true)
        ui.text(preview, "Example student · example tuition balance", 11f, false, ReferenceUi.MUTED)
        val bubble = ui.bubble(preview, "", true)
        val unresolved = ui.text(preview, "", 11f, true, 0xFFBA273A.toInt())
        val sample = JSONObject().put("Stud_Name", "Example student").put("balance", 4500).put("fee_heads", "Tuition").put("Course", "Class 6").put("academic_year", "2026–27").put("message_due_date", java.time.LocalDate.now().plusDays(7).toString())
        fun update() { val parts = ComposerState.segments(body.text.toString()); counter.text = "${body.length()} / 6000 · ${parts.first} SMS segment(s) · ${parts.second}"; bubble.text = MessageTools.render(body.text.toString(), sample, sample.getString("academic_year"), school, java.time.LocalDate.now().toString()); val missing = TemplateTokens.pattern.findAll(bubble.text).map { it.value }.distinct().toList(); unresolved.text = if(missing.isEmpty()) "" else "Unresolved variables: ${missing.joinToString()}. Insert a variable using the chips above." }
        MobileUi.watch(body) { update() }; update()
        ui.text(parent, "Notes (optional)", 13f, true); val notes = ui.input(parent, "Notes for your reference", item.optString("notes"))
        val active = Switch(activity).apply { text = "Active · available for communication"; isChecked = item.optBoolean("is_active", true); minimumHeight = ui.d(48) }; parent.addView(active)
        val error = ui.text(footer, "", 12f, false, 0xFFBA273A.toInt())
        var saving = false
        val button = ui.button(footer, "▣ Save template") { }
        button.setOnClickListener {
            if (saving) return@setOnClickListener
            if (name.text.isBlank() || body.text.isBlank()) { error.text = "Enter a template name and message body"; return@setOnClickListener }
            val payload = JSONObject().put("template_name", name.text.toString().trim()).put("subject_line", subject.text.toString().trim()).put("channel_type", channel).put("body_text", body.text.toString()).put("notes", notes.text.toString()).put("is_active", active.isChecked)
            saving = true; button.isEnabled = false; error.text = "Saving…"
            save(payload) { result -> saving = false; button.isEnabled = true; result.onFailure { error.text = it.message ?: "Could not save template. Try again." } }
        }
        ui.button(parent, "Back to templates", false, cancel)
        if (delete != null) ui.button(parent, "Delete template", false, delete)
    }
}
