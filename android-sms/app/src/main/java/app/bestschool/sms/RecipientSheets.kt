package app.bestschool.sms

import android.app.Activity
import android.graphics.*
import android.text.InputType
import android.view.MotionEvent
import android.view.View
import android.widget.*
import org.json.JSONObject

class RecipientSheets(
    private val activity: Activity, private val api: Api, private val state: ComposerState, private val country: String,
    private val render: (String, JSONObject) -> String, private val save: () -> Unit,
    private val correct: (JSONObject, String, (Result<String>) -> Unit) -> Unit,
) {
    private val ui = ComposerUi(activity)
    private fun valid(row: JSONObject) = MessageTools.validPhone(row.optString("MobileNumber"), country)
    private fun discreet() = api.prefs.getBoolean("discreet", false)
    fun selection(done: () -> Unit) {
        val sheet = ui.sheet("Selected recipients", "Inspect or remove people without losing your source list", 3, intArrayOf(628,475,850,630))
        val selection = state.selected.toMutableSet()
        val count = ui.badge(sheet.content, "${selection.size} recipients selected")
        val search = ui.input(sheet.content, "Search within selection…"); val list = ui.column(); sheet.content.addView(list)
        val summary = ui.text(sheet.content, "", 12f, true)
        fun draw(query: String) {
            list.removeAllViews(); val selected = state.rows.filter { state.key(it) in selection }
            count.text = "${selected.size} recipients selected"; summary.text = "${selected.count(::valid)} ready · ${selected.count { !valid(it) }} missing or invalid contacts"
            val matches = selected.filter { query.isBlank() || it.optString("Stud_Name").contains(query, true) || it.optString("MobileNumber").contains(query) }
            matches.take(60).forEach { row ->
                val card = ui.card(list); val line = ui.row(); val copy = ui.column()
                ui.identity(copy, row, discreet()); ui.text(copy, if (discreet()) "Contact hidden" else ComposerUi.contactNumber(row.optString("MobileNumber")), 11f, false, ReferenceUi.MUTED)
                line.addView(copy, LinearLayout.LayoutParams(0, -2, 1f))
                ui.icon(line, "Remove ${row.optString("Stud_Name")}", android.R.drawable.ic_menu_close_clear_cancel) { selection.remove(state.key(row)); draw(query) }
                card.addView(line)
            }
            if (matches.isEmpty()) ui.text(list, "No recipients match this selection search.", 13f, false, ReferenceUi.MUTED)
            if (matches.size > 60) ui.text(list, "Showing 60. Search a name or number to find anyone selected.", 11f, false, ReferenceUi.MUTED)
        }
        MobileUi.watch(search, ::draw); draw("")
        ui.button(sheet.content, "Clear selection", false) { selection.clear(); draw(search.text.toString()) }
        ui.pair(sheet.footer, "Cancel", "Apply selection", { sheet.close() }, { state.selected.clear(); state.selected.addAll(selection); save(); sheet.close(); done() })
    }
    fun filters(done: () -> Unit) {
        val draft = ComposerState.restore(state.json()).apply { academicYear = "" }
        val sheet = ui.sheet("Filter recipients", "Refine this loaded audience. Your selections stay saved.", 9, intArrayOf(42,468,194,579), .91f)
        val fields = ui.column(); sheet.content.addView(fields)
        val matching = ui.badge(sheet.footer, "${draft.visible(country).size} matching recipients")
        val error = ui.text(sheet.footer, "", 11f, false, 0xFFB52A3C.toInt())
        fun count() { matching.text = "${draft.visible(country).size} matching recipients" }
        fun draw() {
            fields.removeAllViews()
            ui.button(fields, "↻ Reset filters", false) { draft.course = ""; draft.section = ""; draft.minimum = ""; draft.maximum = ""; draft.heads.clear(); draft.contactStatus = "all"; draft.academicYear = ""; draft.pendingOnly = false; draw(); count() }
            ui.ui.academicYear(fields,state.rows.map{it.optString("academic_year")}.firstOrNull{it.isNotBlank()}.orEmpty())
            ui.ui.groupFields(fields,draft.course.ifBlank{"All classes"},draft.section.ifBlank{"All sections"},{
                val courses=listOf("All classes")+state.rows.map{it.optString("Course")}.filter(String::isNotBlank).distinct().sorted()
                ui.ui.choice("Class",courses){draft.course=it.takeUnless{it=="All classes"}.orEmpty();draft.section="";draw();count()}
            },{
                val sections=listOf("All sections")+state.rows.filter{draft.course.isBlank()||it.optString("Course")==draft.course}.map{it.optString("Section")}.filter(String::isNotBlank).distinct().sorted()
                ui.ui.choice("Section",sections){draft.section=it.takeUnless{it=="All sections"}.orEmpty();draw();count()}
            })
            if (state.rows.all { it.has("balance") }) {
                ui.text(fields, "Fee due range", 13f, true)
                val amounts = ui.row(); val minBox = ui.column(); val maxBox = ui.column()
                val minimum = ui.input(minBox, "Minimum due", draft.minimum); val maximum = ui.input(maxBox, "Maximum due", draft.maximum)
                minimum.inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL; maximum.inputType = minimum.inputType
                amounts.addView(minBox, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = ui.d(4) }); amounts.addView(maxBox, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = ui.d(4) }); fields.addView(amounts)
                val ceiling = maxOf(50000.0, state.rows.maxOfOrNull { it.optDouble("balance") } ?: 0.0)
                val slider = FeeRangeSlider(activity, ceiling, draft.minimum.toDoubleOrNull() ?: 0.0, draft.maximum.toDoubleOrNull() ?: ceiling) { low, high -> minimum.setText(low.toLong().toString()); maximum.setText(high.toLong().toString()) }
                fields.addView(slider, LinearLayout.LayoutParams(-1, ui.d(40)))
                ui.text(fields, "0 to ${MobileUi.money(ceiling)} · edit the amounts for an exact range", 10f, false, ReferenceUi.MUTED)
                MobileUi.watch(minimum) { draft.minimum = it; slider.setAmounts(draft.minimum, draft.maximum); error.text = TemplateTokens.rangeError(draft.minimum, draft.maximum).orEmpty(); count() }
                MobileUi.watch(maximum) { draft.maximum = it; slider.setAmounts(draft.minimum, draft.maximum); error.text = TemplateTokens.rangeError(draft.minimum, draft.maximum).orEmpty(); count() }
                ui.gap(fields); ui.text(fields, "Fee heads", 13f, true); ui.text(fields, "Choose one or more fee heads. Blank means all.", 10f, false, ReferenceUi.MUTED)
                val heads = state.rows.flatMap { it.optString("fee_heads").split(',').map(String::trim) }.filter(String::isNotBlank).distinct().sorted()
                MobileUi.chips(activity, fields, heads.map { if (it in draft.heads) "✓ $it" else it }, draft.heads.map { "✓ $it" }.toSet()) { label -> val name = label.removePrefix("✓ "); if (!draft.heads.add(name)) draft.heads.remove(name); draw(); count() }
            } else ui.text(fields, "Load current fee balances from Recipients to enable fee ranges and fee-head filters.", 11f, false, ReferenceUi.MUTED)
            ui.gap(fields)
            ui.ui.field(fields, "Contact status", when (draft.contactStatus) { "valid" -> "All valid contacts"; "missing" -> "Missing or invalid contacts"; else -> "All contacts" }, 8) {
                val names = listOf("All contacts", "All valid contacts", "Missing or invalid contacts")
                ui.ui.choice("Contact status", names) { draft.contactStatus = listOf("all", "valid", "missing")[names.indexOf(it)]; draw(); count() }
            }
        }
        draw()
        ui.pair(sheet.footer, "Cancel", "Apply filters", { sheet.close() }, {
            val validation = TemplateTokens.rangeError(draft.minimum, draft.maximum)
            if (validation != null) error.text = validation
            else {
                state.course = draft.course; state.section = draft.section; state.minimum = draft.minimum; state.maximum = draft.maximum
                state.pendingOnly = draft.pendingOnly; state.heads = draft.heads; state.contactStatus = draft.contactStatus; state.academicYear = draft.academicYear
                save(); sheet.close(); done()
            }
        })
    }
    fun missing(done: () -> Unit) {
        val sheet = ui.sheet("Missing contacts", "Complete contact details to include these recipients", 4, intArrayOf(292,205,590,490), .9f)
        val count = ui.badge(sheet.content, "", 0xFFFFECCC.toInt(), 0xFFA75A00.toInt())
        val list = ui.column(); sheet.content.addView(list)
        fun draw() {
            list.removeAllViews(); val missing = state.rows.filter { !valid(it) }; count.text = "${missing.size} need attention"
            missing.take(60).forEach { row -> val card = ui.card(list); ui.identity(card, row, discreet())
                ui.text(card, if (row.optString("MobileNumber").isBlank()) "Missing parent mobile" else "Invalid mobile number", 12f, true, 0xFFC12D3B.toInt())
                ui.text(card, if (discreet()) "Contact hidden" else "Parent: " + row.optString("Father_Name").ifBlank { "—" }, 11f, false, ReferenceUi.MUTED)
                ui.button(card, "Fix contact ›") { contact(row) { draw(); done() } }
            }
            if (missing.isEmpty()) ui.text(list, "All loaded contacts have a valid number.", 15f, true)
            if (missing.size > 60) ui.text(list, "Showing 60. Correct these contacts to continue through the list.", 11f, false, ReferenceUi.MUTED)
        }
        draw(); ui.badge(sheet.footer, "Excluded from sending until corrected.")
        ui.button(sheet.footer, "← Back to recipients") { sheet.close(); done() }
    }
    fun contact(row: JSONObject, done: () -> Unit) {
        if (row.optString("faculty_id").isNotBlank() || row.optString("Stud_ID").isBlank()) {
            Toast.makeText(activity, "Update this contact in the staff record or original import file.", Toast.LENGTH_LONG).show(); return
        }
        val sheet = ui.sheet("Correct contact", "Update the registered mobile number for this student", 10, intArrayOf(68,801,297,990), .79f)
        val identity = ui.card(sheet.content, 0xFFF0EDFA.toInt()); ui.identity(identity, row, discreet())
        ui.text(sheet.content, "Parent mobile number", 14f, true)
        var code = country
        val oldNumber = row.optString("MobileNumber")
        val line = ui.row(); val codeBox = ui.column(); val phoneBox = ui.column()
        val codeButton = ui.button(codeBox, "+$code ⌄", false) { }
        val phone = ui.input(phoneBox, "Parent mobile number", if (oldNumber.startsWith("+$code")) oldNumber.removePrefix("+$code") else oldNumber).apply { inputType = InputType.TYPE_CLASS_PHONE }
        line.addView(codeBox, LinearLayout.LayoutParams(ui.d(91), -2)); line.addView(phoneBox, LinearLayout.LayoutParams(0, -2, 1f)); sheet.content.addView(line)
        val validation = ui.text(sheet.content, "", 12f, true)
        fun normalized(): String {
            val raw = phone.text.toString().trim()
            if (raw.startsWith("+") || raw.startsWith("00")) return "+" + MessageTools.phone(raw, code)
            val digits = raw.replace(Regex("[\\s()\\-]"), "")
            return "+" + MessageTools.phone("+" + if (digits.startsWith(code) && digits.length > 10) digits else code + digits, code)
        }
        fun check() { val valid = runCatching { normalized() }.isSuccess; validation.text = if (valid) "✓ Valid format" else "Enter a complete, valid mobile number"; validation.setTextColor(if (valid) 0xFF09874B.toInt() else 0xFFB52A3C.toInt()) }
        codeButton.setOnClickListener { ui.ui.choice("Country calling code", listOf("+91", "+1", "+44", "+61", "+971", "Custom")) { choice ->
            if (choice == "Custom") { val input = ui.ui.detachedInput("Calling code", code); AppDialog.Builder(activity).setTitle("Country calling code").setView(input).setPositiveButton("Apply") { _, _ -> val value = input.text.toString().removePrefix("+"); if (value.matches(Regex("[1-9][0-9]{0,3}"))) { code = value; codeButton.text = "+$code ⌄"; check() } }.setNegativeButton("Cancel", null).show() }
            else { code = choice.removePrefix("+"); codeButton.text = "$choice ⌄"; check() }
        } }
        MobileUi.watch(phone) { check() }; check(); ui.gap(sheet.content)
        ui.badge(sheet.content, "Saving updates the student's school record.")
        val error = ui.text(sheet.content, "", 12f, false, 0xFFB52A3C.toInt())
        val actions = ui.row(); val cancel = ui.column(); val commit = ui.column(); ui.button(cancel, "Cancel", false) { sheet.close() }
        val saveButton = ui.button(commit, "Save contact") { }
        // A second tap is rejected while the prior request is in flight; errors re-enable retry.
        var saving = false
        saveButton.setOnClickListener {
            if (saving) return@setOnClickListener
            val number = runCatching { normalized() }.getOrElse { error.text = it.message; return@setOnClickListener }
            saving = true; saveButton.isEnabled = false; error.text = "Saving…"; val oldKey = state.key(row)
            correct(row, number) { result ->
                saving = false; saveButton.isEnabled = true
                result.onSuccess { saved -> row.put("MobileNumber", saved); if (state.selected.remove(oldKey)) state.selected.add(state.key(row)); state.edits.remove(oldKey)?.let { state.edits[state.key(row)] = it }; save(); sheet.close(); done(); Toast.makeText(activity, "Contact updated", Toast.LENGTH_LONG).show() }
                    .onFailure { error.text = it.message ?: "Check connection and try again." }
            }
        }
        actions.addView(cancel, LinearLayout.LayoutParams(0, -2, 1f)); actions.addView(commit, LinearLayout.LayoutParams(0, -2, 1f)); sheet.footer.addView(actions)
    }
    fun personalize(row: JSONObject, done: () -> Unit) {
        val sheet = ui.sheet("Personalize message", "Edit the message for this recipient only", 5, intArrayOf(634,600,842,772), .86f)
        val identity = ui.card(sheet.content, 0xFFE8F1FF.toInt()); ui.identity(identity, row, discreet())
        ui.text(identity, if (discreet()) "Contact hidden" else ComposerUi.contactNumber(row.optString("MobileNumber")), 11f, false, ReferenceUi.MUTED)
        val key = state.key(row); val shared = render(state.template, state.effective(row))
        val badge = ui.badge(sheet.content, if (key in state.edits) "Personal edit · only this recipient" else "Shared template · only this recipient will change")
        val body = ui.input(sheet.content, "Individual message", state.edits[key] ?: shared, true).apply { minLines = 5; filters = arrayOf(android.text.InputFilter.LengthFilter(6000)) }
        val count = ui.text(sheet.content, "", 11f, false, ReferenceUi.MUTED)
        fun counter() { val parts = ComposerState.segments(body.text.toString()); count.text = "${body.length()} / 6000 · ${parts.first} SMS segment(s) · ${parts.second}" }
        MobileUi.watch(body) { counter(); badge.text = if (it == shared) "Shared template" else "Personal edit · only this recipient" }; counter()
        ui.button(sheet.content, "↶ Restore shared template", false) { body.setText(shared) }
        sheet.content.addView(ui.art(5, intArrayOf(639,1398,839,1497), 91, 48))
        val error = ui.text(sheet.content, "", 12f, false, 0xFFB52A3C.toInt())
        ui.pair(sheet.footer, "Cancel", "Save changes", { sheet.close() }, {
            if (body.text.isBlank()) error.text = "Enter a message or restore the shared template"
            else { if (body.text.toString() == shared) state.edits.remove(key) else state.edits[key] = body.text.toString(); save(); sheet.close(); done() }
        })
    }
}

/** Visual dual-thumb range control; the exact amounts remain editable and accessible above it. */
internal class FeeRangeSlider(activity: Activity, private val ceiling: Double, private var low: Double, private var high: Double, private val change: (Double, Double) -> Unit) : View(activity) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val inset = MobileUi.dp(activity, 15).toFloat()
    private var leftThumb = true
    init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO; isClickable = true }
    fun setAmounts(minimum: String, maximum: String) {
        if (TemplateTokens.rangeError(minimum, maximum) != null) return
        low = (minimum.toDoubleOrNull() ?: 0.0).coerceIn(0.0, ceiling)
        high = (maximum.toDoubleOrNull() ?: ceiling).coerceIn(low, ceiling)
        invalidate()
    }
    override fun onDraw(canvas: Canvas) {
        val end = width - inset; val y = height / 2f; val startX = inset + ((end - inset) * low / ceiling).toFloat(); val endX = inset + ((end - inset) * high / ceiling).toFloat()
        paint.strokeWidth = MobileUi.dp(context as Activity, 4).toFloat(); paint.strokeCap = Paint.Cap.ROUND; paint.color = 0xFFD9D9E2.toInt(); canvas.drawLine(inset, y, end, y, paint)
        paint.color = ReferenceUi.BLUE; canvas.drawLine(startX, y, endX, y, paint)
        for (x in listOf(startX, endX)) { paint.color = ReferenceUi.BLUE; canvas.drawCircle(x, y, inset * .6f, paint); paint.color = Color.WHITE; canvas.drawCircle(x, y, inset * .43f, paint) }
    }
    override fun onTouchEvent(event: MotionEvent): Boolean {
        val value = (((event.x - inset) / (width - 2 * inset)).coerceIn(0f, 1f) * ceiling / 100).toLong() * 100.0
        if (event.actionMasked == MotionEvent.ACTION_DOWN) { parent.requestDisallowInterceptTouchEvent(true); leftThumb = kotlin.math.abs(value - low) < kotlin.math.abs(value - high) }
        if (event.actionMasked in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE, MotionEvent.ACTION_UP)) {
            if (leftThumb) low = value.coerceAtMost(high) else high = value.coerceAtLeast(low)
            invalidate(); change(low, high)
            if (event.actionMasked == MotionEvent.ACTION_UP) { parent.requestDisallowInterceptTouchEvent(false); performClick() }
            return true
        }
        return false
    }
}
