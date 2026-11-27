package app.bestschool.sms

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.MotionEvent
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject

class RecipientComposer(
    private val activity: Activity, private val api: Api, data: JSONArray,
    private val initialTemplate: String, private val draftKind: String,
    private val render: (String, JSONObject) -> String,
    private val loadTemplates: ((JSONObject) -> Unit) -> Unit,
    private val saveTemplate: (JSONObject, (Result<JSONObject>) -> Unit) -> Unit,
    private val correctContact: (JSONObject, String, (Result<String>) -> Unit) -> Unit,
    private val review: (Int, JSONArray) -> Unit, private val home: () -> Unit,
    private val initialChannel: Int = 0, private val preselect: Boolean = false,
    private val loadFees: (((JSONObject) -> Unit) -> Unit)? = null,
    private val identityHeader: ((LinearLayout) -> Unit)? = null,
) {
    private val ui = ComposerUi(activity)
    private val country get() = api.prefs.getString("country_code", AppSettings.DEFAULT_COUNTRY_CODE)!!
    private val draftKey get() = "composer_" + api.draftScope + "/" + draftKind
    private var state = ComposerState(MessageTools.flatten(data).toMutableList(), initialTemplate).apply {
        channel = initialChannel
        val courses = rows.map { it.optString("Course") }.distinct(); if (courses.size == 1) course = courses.single()
        val sections = rows.map { it.optString("Section") }.distinct(); if (sections.size == 1) section = sections.single()
        rows.firstOrNull()?.optJSONArray("message_fee_heads")?.let { values -> repeat(values.length()) { heads.add(values.getString(it)) } }
        if (preselect) { rows.forEach { selected.add(key(it)) }; step = 1 }
    }
    private lateinit var host: LinearLayout
    private lateinit var sticky: LinearLayout
    private var ready = "Checking phone and channel readiness…"
    private var businessReady = false
    private var readinessText: TextView? = null
    private var selectedButton: Button? = null
    private var allButton: Button? = null
    private var resultsHost:LinearLayout?=null
    private var pageIndex = 0
    private fun valid(row: JSONObject) = MessageTools.validPhone(row.optString("MobileNumber"), country)
    private fun discreet() = api.prefs.getBoolean("discreet", false)
    private fun audit() = ComposerAudit.inspect(state, country, render)
    private fun save() { api.prefs.edit().putString(draftKey, state.json().put("kind", draftKind).put("saved_at", System.currentTimeMillis()).toString()).putString("last_composer_" + api.draftScope, draftKey).apply() }
    fun mount(parent: LinearLayout, footer: LinearLayout, restore: Boolean = false) {
        host = parent; sticky = footer
        val raw = api.prefs.getString(draftKey, null)
        if (raw != null && restore) state = ComposerState.restore(JSONObject(raw))
        else if (raw != null) AppDialog.Builder(activity).setTitle("Resume saved draft?").setMessage("Restore your saved audience, template and individual edits, or use this new group.")
            .setPositiveButton("Resume draft") { _, _ -> state = ComposerState.restore(JSONObject(raw)); draw() }
            .setNegativeButton("Use new group") { _, _ -> save(); draw() }.show()
        draw()
    }
    fun readiness(summary: String, configured: Boolean) { ready = summary; businessReady = configured; readinessText?.text = summary; footer() }
    fun back(): Boolean { if (state.step == 0) return false; state.step--; save(); draw(); return true }
    private fun sheets() = RecipientSheets(activity, api, state, country, render, ::save, correctContact)
    private fun draw() {
        host.removeAllViews(); sticky.removeAllViews(); readinessText = null; selectedButton = null; allButton = null
        if (identityHeader != null) identityHeader.invoke(host) else ui.brand(host, api.prefs.getString("school", "BestSchool")!!)
        if (state.step != 1) ui.steps(host, state.step) { next ->
            if (next > 0 && state.selectedRows().none(::valid)) message("Choose at least one recipient with a valid contact first")
            else { state.step = next; save(); draw() }
        }
        when (state.step) { 0 -> recipients(); 1 -> compose(); else -> preview() }
        footer()
        host.isFocusableInTouchMode = true; host.requestFocus()
        (host.parent as? ScrollView)?.post { (host.parent as? ScrollView)?.scrollTo(0, 0) }
    }
    private fun footer() {
        sticky.removeAllViews(); val selected = state.selectedRows(); selectedButton?.text = "✓ Selected (${selected.size})"
        val visible=state.visible(country);allButton?.text=if(visible.isNotEmpty()&&visible.all{state.key(it) in state.selected})"Clear all (${visible.size})"else"Select all (${visible.size})"
        if (state.step == 2) {
            val result = audit()
            ui.pair(sticky, "Save draft", if (state.channel == 1) "Confirm & prepare" else "Confirm & send",
                { save(); Toast.makeText(activity, "Draft saved on this phone", Toast.LENGTH_LONG).show() }, { submit() })
            (sticky.getChildAt(0) as? LinearLayout)?.getChildAt(1)?.let { (it as? LinearLayout)?.getChildAt(0)?.isEnabled = result.ready > 0 && (state.channel != 2 || businessReady) }
        } else if(state.step==1) {
            val w=WorkflowUi(activity);val line=w.row();w.pill(line,"✓ ${audit().ready} ready");val box=w.column();w.button(box,"Next: review messages →"){state.step=2;save();draw()};line.addView(box,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=w.d(9)});sticky.addView(line)
        } else {
            ui.text(sticky, "${selected.size} selected · ${selected.count(::valid)} ready · ${state.rows.count { !valid(it) }} need contact", 11f, true)
            ui.button(sticky, if (state.step == 0) "Next: customize message →" else "Next: review messages →") {
                if (selected.none(::valid)) { message("Select at least one valid recipient"); return@button }
                state.step++; save(); draw()
            }
        }
    }
    private fun recipients() {
        ui.intro(host, if(draftKind=="faculty")"Choose staff recipients"else"Choose recipients", if(draftKind=="faculty")"Select staff to send a personalized message"else"Select students to send a personalized message", 8, intArrayOf(585,167,854,390))
        val search = ui.input(host, if(draftKind=="faculty")"Search staff by name or phone"else"Search by name, admission no. or phone", state.query)
        val tools = ui.row(); val filterBox = ui.column(); val selectionBox = ui.column()
        ui.button(filterBox, "Filter", false) { openFilters() }
        selectedButton = ui.button(selectionBox, "✓ Selected (${state.selected.size})", false) { sheets().selection { draw() } }
        tools.addView(filterBox, LinearLayout.LayoutParams(0, -2, 1f)); tools.addView(selectionBox, LinearLayout.LayoutParams(0, -2, 1f)); host.addView(tools)
        val summary = ui.card(host, ReferenceUi.MINT)
        readinessText = ui.text(summary, ready, 11f, false, ReferenceUi.MUTED)
        ui.text(summary, state.course.ifBlank { "All loaded classes" } + " · " + state.section.ifBlank { "All sections" }, 12f, true)
        if (activity.checkSelfPermission(android.Manifest.permission.SEND_SMS) != android.content.pm.PackageManager.PERMISSION_GRANTED)
            ui.button(summary, "Grant SMS permission in Android settings", false) { activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:${activity.packageName}"))) }
        if (draftKind != "faculty" && state.rows.any { !it.has("balance") }) {
            ui.text(summary, "Fees have not been loaded. Contact selection remains available.", 11f, false, ReferenceUi.MUTED)
            if (loadFees != null) ui.button(summary, "Load current fee balances", false) { loadFees.invoke { result -> state.refresh(MessageTools.flatten(result.getJSONArray("data")), country); save(); draw() } }
        }
        if(state.rows.any{it.has("balance")}) {
            val w=WorkflowUi(activity);val pending=w.card(host);val due=state.rows.filter{state.due(it)>0};w.text(pending,"Pending fees",15f,true);w.text(pending,"${due.size} students · "+MobileUi.money(due.sumOf{state.due(it)}),12f,false,ReferenceUi.MUTED);w.button(pending,"Filter pending fees",false){ensureFeeDetails { PendingFeeSheet(activity,state,country).show{save();draw()} }}
        }
        val actions = ui.row(); val allBox = ui.column(); val fixes = ui.column()
        allButton=ui.button(allBox, "Select all (${state.visible(country).size})", false) { val keys=state.visible(country).map(state::key);if(keys.isNotEmpty()&&keys.all{it in state.selected})state.selected.removeAll(keys.toSet())else state.selected.addAll(keys);save();cards(resultsHost!!);footer() }
        ui.button(fixes, "Fix ${state.rows.count { !valid(it) }} contacts", false) { sheets().missing { draw() } }
        actions.addView(allBox, LinearLayout.LayoutParams(0, -2, 1f)); actions.addView(fixes, LinearLayout.LayoutParams(0, -2, 1f)); host.addView(actions)
        val results = ui.column();resultsHost=results; host.addView(results)
        MobileUi.watch(search) { state.query = it; pageIndex = 0; save(); cards(results); footer() }
        cards(results)
    }
    private fun openFilters() { ensureFeeDetails { sheets().filters { pageIndex = 0; draw() } } }
    private fun cards(parent: LinearLayout) {
        parent.removeAllViews(); val rows = state.visible(country); val start = (pageIndex * 20).coerceAtMost(((rows.size - 1).coerceAtLeast(0) / 20) * 20)
        pageIndex = start / 20
        ui.text(parent, "${rows.size} matching recipients", 12f, true)
        if (rows.isEmpty()) { ui.text(parent, if(draftKind=="faculty"&&state.rows.isEmpty())"No staff contacts are available. Add staff mobile numbers in the school records."else"No matches. Change the filters; your selections stay saved.", 13f, false, ReferenceUi.MUTED); return }
        if (rows.size > 20) MobileUi.chips(activity, parent, listOf("Previous", "Page ${pageIndex + 1}", "Next")) {
            if (it == "Previous" && pageIndex > 0) pageIndex-- else if (it == "Next" && start + 20 < rows.size) pageIndex++
            cards(parent)
        }
        rows.drop(start).take(20).forEach { row ->
            val key = state.key(row); val card = ui.card(parent, if (valid(row)) android.graphics.Color.WHITE else 0xFFFFF5EA.toInt())
            val line = ui.row(); val check = ui.ui.checkbox("Select ${row.optString("Stud_Name")}",key in state.selected)
            line.addView(check,LinearLayout.LayoutParams(ui.d(48),ui.d(48)))
            ui.avatar(line, if (discreet()) "?" else row.optString("Stud_Name"), 34)
            val copy = ui.column(); ui.text(copy, if (discreet()) "Recipient hidden" else row.optString("Stud_Name"), 13f, true)
            ui.text(copy, row.optString("Course") + " · " + row.optString("Section"), 10.5f, false, ReferenceUi.MUTED)
            line.addView(copy, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = ui.d(8) })
            ui.text(line, if (!valid(row)) "Missing contact" else if (discreet()) "Hidden" else ComposerUi.contactNumber(row.optString("MobileNumber")), 10f, false, if (valid(row)) 0xFF07824C.toInt() else 0xFFB76500.toInt())
            card.addView(line)
            val extras = ui.row(); ui.text(extras, if (row.has("balance")) "Dues ${MobileUi.money(state.due(row))}" else "Fees not loaded", 11f, true, if (state.due(row) > 0) 0xFFB42939.toInt() else 0xFF07824C.toInt())
            ui.text(extras, "  ·  " + row.optString("AdmnNo", row.optString("Stud_ID")), 10f, false, ReferenceUi.MUTED); card.addView(extras)
            if (!valid(row)) ui.button(card, "Fix contact", false) { sheets().contact(row) { draw() } }
            else ui.icon(extras,"View ${row.optString("Stud_Name")} details",android.R.drawable.ic_menu_info_details){quickView(row)}
            line.isFocusable=true;line.contentDescription="Toggle selection for ${row.optString("Stud_Name")}";line.setOnClickListener{check.isChecked=!check.isChecked}
            check.setOnCheckedChangeListener { _, checked -> if (checked) state.selected.add(key) else state.selected.remove(key); save(); footer() }
        }
    }
    private fun ensureFeeDetails(done: () -> Unit) {
        if(loadFees == null || draftKind == "faculty" || state.rows.all { it.optJSONObject("fee_balances") != null }) { done(); return }
        Toast.makeText(activity, "Loading current fee breakdown…", Toast.LENGTH_SHORT).show()
        loadFees.invoke { result ->
            val rows=result.optJSONArray("data")?:JSONArray();val fresh=(0 until rows.length()).map{rows.getJSONObject(it)}.associateBy{it.optString("Stud_ID")}
            fun yearKey(value:String)=value.filter(Char::isDigit).let{it.take(4)+it.takeLast(2)}
            state.rows.forEach { row -> fresh[row.optString("Stud_ID")]?.let { value ->
                if(row.optString("academic_year").isBlank() || yearKey(row.optString("academic_year"))==yearKey(value.optString("academic_year"))) {
                    listOf("fee_balances","academic_year").filter{value.has(it)}.forEach{row.put(it,value.get(it))}
                    if(value.has("balance"))row.put("ledger_balance",value.get("balance"))
                    if(!row.has("balance")){row.put("balance",value.opt("balance"));row.put("fee_heads",value.optString("fee_heads"))}
                }
            } }
            save(); done()
        }
    }
    private fun quickView(row: JSONObject) {
        ensureFeeDetails { StudentQuickView(activity, discreet(), row.optString("academic_year")).show(row) { done -> sheets().contact(row) { save(); done() } } }
    }
    private fun compose() {
        val w = WorkflowUi(activity)
        w.title(host, "Customize message", "Compose and personalize your message for selected recipients.", 6, intArrayOf(593,155,847,327))
        ui.steps(host, 1) { next -> state.step=next; save(); draw() }
        val names=listOf("SIM SMS", "Phone WhatsApp", "Business WhatsApp")
        w.text(host,"Channel",13f,true)
        val channel=w.button(host,names[state.channel]+" ⌄",false){}
        channel.setOnClickListener { ui.ui.choice("Message channel",names,names[state.channel]){state.channel=names.indexOf(it);save();draw()} }
        w.pill(host,when(state.channel){0->"Carrier charges apply; keep paired phone connected.";1->"Tap Send yourself inside each WhatsApp chat.";else->if(businessReady)"Business provider configured · delivery tracked separately."else"Set up the school's Business API in web Settings."},0xFFFFEFCE.toInt(),0xFF895300.toInt())
        w.gap(host);w.text(host,"Message template",13f,true)
        val body=w.input(host,"Write your message in any language",state.template,true).apply{minLines=4;maxLines=8;filters=arrayOf(android.text.InputFilter.LengthFilter(6000))}
        val actions=w.row();val insert=w.column();val reuse=w.column()
        w.button(insert,"+ Insert field ⌄",false){SmartFields.show(activity){token->body.text.insert(body.selectionStart.coerceAtLeast(0),token)}}
        w.button(reuse,"▣ Save template",false){saveReusable()}
        actions.addView(insert,LinearLayout.LayoutParams(0,-2,1f));actions.addView(reuse,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=w.d(6)});host.addView(actions)
        val count=w.pill(host,"",0xFFEAF1FF.toInt(),ReferenceUi.INK)
        val deadline=w.button(host,"Set due date for this message",false){ui.ui.date(state.rows.firstOrNull()?.optString("message_due_date").orEmpty()){value->state.rows.forEach{it.put("message_due_date",value)};save();draw()}}
        val heading=w.row();w.text(heading,"Preview recipient",14f,true).layoutParams=LinearLayout.LayoutParams(0,-2,1f);val editBox=w.column();val edit=w.button(editBox,"✎ Edit message",false){};heading.addView(editBox);host.addView(heading)
        val preview=w.card(host)
        fun sample(){
            deadline.visibility=if(state.template.contains("{DueDate}"))android.view.View.VISIBLE else android.view.View.GONE
            preview.removeAllViews();val rows=state.selectedRows().filter(::valid);if(rows.isEmpty()){w.text(preview,"Choose recipients first");return}
            state.previewIndex=state.previewIndex.coerceIn(0,rows.lastIndex);val row=rows[state.previewIndex];val key=state.key(row)
            val value=state.edits[key]?:render(state.template,state.effective(row));val segments=ComposerState.segments(value);count.text="${segments.first} segments per message · ${segments.second} · ${value.length} characters"
            val line=w.row();w.c.avatar(line,if(discreet())"?"else row.optString("Stud_Name"),38);val copy=w.column();w.text(copy,"${state.previewIndex+1} of ${rows.size} · "+if(discreet())"Recipient hidden"else row.optString("Stud_Name"),13f,true);w.pill(copy,if(key in state.edits)"✎ Custom"else"Shared template");line.addView(copy,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=w.d(7)})
            val previous=w.column();val next=w.column();w.button(previous,"‹",false){state.previewIndex=(state.previewIndex+rows.size-1)%rows.size;save();sample()}.contentDescription="Previous preview";w.button(next,"›",false){state.previewIndex=(state.previewIndex+1)%rows.size;save();sample()}.contentDescription="Next preview"
            line.addView(previous,LinearLayout.LayoutParams(w.d(34),-2));line.addView(next,LinearLayout.LayoutParams(w.d(34),-2).apply{marginStart=w.d(4)});preview.addView(line)
            val bubble=ui.bubble(preview,if(discreet())"Message preview hidden"else value)
            edit.setOnClickListener{sheets().personalize(row){save();sample();footer()}}
            var x=0f;var y=0f;bubble.setOnTouchListener{view,event->when(event.actionMasked){MotionEvent.ACTION_DOWN->{x=event.x;y=event.y;true};MotionEvent.ACTION_UP->{if(kotlin.math.abs(event.x-x)>w.d(60)&&kotlin.math.abs(event.x-x)>kotlin.math.abs(event.y-y)){state.previewIndex=(state.previewIndex+if(event.x<x)1 else rows.size-1)%rows.size;save();sample()};view.performClick();true};else->false}}
            val unresolved=TemplateTokens.pattern.findAll(value).map{it.value}.distinct().toList();if(unresolved.isNotEmpty())w.text(preview,"Resolve before sending: "+unresolved.joinToString(),11f,true,0xFFB42E3C.toInt())
        }
        MobileUi.watch(body){state.template=it;save();sample();footer()}
        val duplicate=w.card(host);val toggle=Switch(activity).apply{text="Avoid identical copies to a shared number";textSize=12f;setTextColor(ReferenceUi.INK);minHeight=w.d(48);isChecked=state.deduplicate};duplicate.addView(toggle);w.text(duplicate,"Personalized sibling messages stay separate.",11f,false,ReferenceUi.MUTED);toggle.setOnCheckedChangeListener{_,v->state.deduplicate=v;save();footer()}
        w.button(host,"Templates & favorites",false){loadTemplates{result->val sheet=w.sheet("Templates & favorites","Choose a shared template",4,intArrayOf(72,503,287,731));val array=result.optJSONArray("data")?:JSONArray();TemplateGallery(activity,api).mount(sheet.content,(0 until array.length()).map{array.getJSONObject(it)},{item->state.template=item.optString("body_text");save();sheet.close();draw()});w.button(sheet.footer,"Close",false){sheet.close()}}}
        sample()
    }
    private fun preview() {
        val result = audit()
        ui.intro(host, "Review messages", "Check recipients and personalized messages before sending.", 1, intArrayOf(615,230,860,388))
        val hero = ui.card(host, 0xFF143568.toInt()); val line = ui.row(); val copy = ui.column()
        ui.text(copy, "${result.ready} messages ready", 24f, true, android.graphics.Color.WHITE)
        ui.badge(copy, listOf("SIM SMS", "Phone WhatsApp", "Business WhatsApp")[state.channel])
        line.addView(copy, LinearLayout.LayoutParams(0, -2, 1f)); line.addView(ui.art(1, intArrayOf(645,416,833,543), 86, 67)); hero.addView(line)
        val totals = ui.card(host)
        fun metric(value: String, rect: IntArray, bold: Boolean = false, color: Int = ReferenceUi.INK) {
            val metric = ui.row(); metric.addView(ui.art(1, rect, 25, 25)); ui.text(metric, value, 13f, bold, color).apply { layoutParams = LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = ui.d(10) } }; totals.addView(metric); ui.gap(totals, 7)
        }
        metric("${result.selected} selected", intArrayOf(60,584,122,631), true)
        metric("${result.invalid} invalid contacts excluded", intArrayOf(60,648,122,694), color = if(result.invalid > 0) 0xFFB52A3C.toInt() else ReferenceUi.MUTED)
        metric("${result.edits} personalized edits", intArrayOf(60,711,122,755))
        metric("Estimated SMS segments: ${result.segments}", intArrayOf(60,773,122,817), true)
        if (result.duplicates > 0) ui.text(totals, "${result.duplicates} exact duplicate copies combined", 11f, false, ReferenceUi.MUTED)
        val note = ui.card(host, ReferenceUi.MINT)
        ui.text(note, if (state.channel == 0) "Carrier charges apply per SMS segment." else if (state.channel == 1) "Prepared chats are sent manually inside WhatsApp. Opening a chat does not send it." else "Provider acceptance and delivery are separate statuses.", 12f)
        result.error?.let { ui.text(note, it, 12f, true, 0xFFB52A3C.toInt()) }
        if (state.channel == 2 && !businessReady) ui.text(note, "Configure the school's Business API before sending, or choose Phone WhatsApp.", 12f, true)
        ui.text(host, "Recipients & personalized messages", 16f, true)
        val search = ui.input(host, "Search recipients by name or number"); val list = ui.column(); host.addView(list)
        fun show(query: String) {
            list.removeAllViews(); val rows = state.selectedRows().filter { query.isBlank() || it.optString("Stud_Name").contains(query, true) || it.optString("MobileNumber").contains(query) }
            rows.take(30).forEach { row -> val card = ui.card(list); ui.identity(card, row, discreet()); val key = state.key(row)
                ui.text(card, if (discreet()) "Contact hidden" else ComposerUi.contactNumber(row.optString("MobileNumber")), 11f, false, ReferenceUi.MUTED)
                ui.bubble(card, if (discreet()) "Message hidden" else state.edits[key] ?: render(state.template, state.effective(row)))
                ui.button(card, if (key in state.edits) "✎ Edit · Personal edit" else "✎ Edit", false) { sheets().personalize(row) { draw() } }
            }
            if (rows.isEmpty()) ui.text(list, "No selected recipients match this search.", 13f, false, ReferenceUi.MUTED)
            if (rows.size > 30) ui.text(list, "Showing 30. Search any selected recipient to inspect their message.", 11f, false, ReferenceUi.MUTED)
        }
        MobileUi.watch(search, ::show); show("")
        ui.button(host, "Back to customization", false) { state.step = 1; save(); draw() }
    }
    private fun saveReusable() { SaveTemplateSheet.show(activity,api,state.template,draftKind,saveTemplate) }
    private fun submit() {
        val result = audit()
        if (result.prepared == null || result.ready == 0) { message(result.error ?: "Select valid recipients and review the messages first"); return }
        if (state.channel == 2 && !businessReady) { message("Configure the Business API or choose Phone WhatsApp"); return }
        save(); review(state.channel, result.prepared)
    }
    private fun message(value: String) { AppDialog.Builder(activity).setMessage(value).setPositiveButton("OK", null).show() }
}
