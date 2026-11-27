package app.bestschool.sms

import android.app.Activity
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.widget.*
import org.json.JSONObject

class TemplateGallery(private val activity: Activity, private val api: Api) {
    fun mount(parent: LinearLayout, items: List<JSONObject>, use: (JSONObject) -> Unit, edit: ((JSONObject) -> Unit)? = null, create: (() -> Unit)? = null) {
        val ui = ComposerUi(activity)
        var category = "All"; var query = ""
        val favorites = api.prefs.getStringSet("favorites_" + api.draftScope, emptySet())!!.toMutableSet()
        ui.text(parent, "Ready-to-use messages for fees, attendance and more", 13f, false, ReferenceUi.MUTED)
        val search = ui.input(parent, "Search templates (e.g., fee reminder)")
        val chips = ui.column(); parent.addView(chips)
        val top = ui.row(); val count = ui.text(top, "", 13f, false, ReferenceUi.MUTED)
        count.layoutParams = LinearLayout.LayoutParams(0, -2, 1f)
        if (create != null) { val box = ui.column(); ui.button(box, "+ Create template", true, create); top.addView(box) }; parent.addView(top)
        val list = ui.column(); parent.addView(list)
        fun id(item: JSONObject) = item.optString("id", item.optString("template_name"))
        fun redraw() {
            list.removeAllViews()
            val matching = items.filter { (if (category == "Inactive") !it.optBoolean("is_active", true) else it.optBoolean("is_active", true)) && (query.isBlank() || (it.optString("template_name") + it.optString("body_text")).contains(query, true)) && (category == "All" || category == "Inactive" || category == TemplateTokens.category(it) || category == "Favorites" && id(it) in favorites) }
            count.text = "${matching.size} templates"
            if (matching.isEmpty()) ui.text(list, "No matching templates. Try another category or create your own message.")
            matching.forEach { item ->
                val card = ui.card(list); val row = ui.row(); val kind = TemplateTokens.category(item)
                val rect = when(kind) { "Attendance" -> intArrayOf(47,1024,244,1270); "Greetings" -> intArrayOf(49,1382,244,1610); else -> intArrayOf(50,705,241,905) }
                row.addView(ui.art(2, rect, 76, 105)); val copy = ui.column(); row.addView(copy, LinearLayout.LayoutParams(0,-2,1f)); card.addView(row)
                val title = ui.row(); ui.text(title, item.optString("template_name"), 17f, true).apply { layoutParams = LinearLayout.LayoutParams(0,-2,1f) }
                ui.icon(title, if(id(item) in favorites) "Remove favorite" else "Add favorite", if(id(item) in favorites) android.R.drawable.btn_star_big_on else android.R.drawable.btn_star_big_off) { if (!favorites.add(id(item))) favorites.remove(id(item)); api.prefs.edit().putStringSet("favorites_" + api.draftScope, favorites.toSet()).apply(); redraw() }
                if (edit != null && item.optInt("id", -1) > 0) ui.icon(title, "Edit template", android.R.drawable.ic_menu_edit) { edit(item) }
                copy.addView(title)
                ui.badge(copy, "$kind · ${item.optString("channel_type", "multichannel")}")
                val body = item.optString("body_text"); val highlighted = SpannableString(body)
                TemplateTokens.pattern.findAll(body).forEach { highlighted.setSpan(ForegroundColorSpan(ReferenceUi.BLUE), it.range.first, it.range.last+1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) }
                ui.text(copy, body, 13f).text = highlighted
                if (item.optBoolean("is_active", true)) ui.button(copy, "➤ Use template", false) { use(item) }

            }
        }
        fun drawChips() { chips.removeAllViews(); MobileUi.chips(activity, chips, listOf("All", "Favorites", "Fees", "Attendance", "Exams", "Greetings", "Custom") + if(edit != null) listOf("Inactive") else emptyList(), setOf(category)) { category = it; drawChips(); redraw() } }
        MobileUi.watch(search) { query = it; redraw() }; drawChips(); redraw()
    }
}
