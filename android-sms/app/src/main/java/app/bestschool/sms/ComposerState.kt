package app.bestschool.sms

import org.json.JSONArray
import org.json.JSONObject

/** Stable identities keep selection and edits intact through filters, reloads and rotation. */
class ComposerState(val rows: MutableList<JSONObject>, var template: String) {
    val selected = linkedSetOf<String>()
    val edits = mutableMapOf<String, String>()
    var query = ""
    var course = ""
    var section = ""
    var minimum = ""
    var maximum = ""
    var heads = linkedSetOf<String>()
    var channel = 0
    var step = 0
    var previewIndex = 0
    var deduplicate = true
    var pendingOnly = false
    var contactStatus = "all"
    var academicYear = ""
    fun key(row: JSONObject): String = row.optString("Stud_ID") + "/" + row.optString("parent_username") + "/" + row.optString("recipient_role") + "/" + row.optString("MobileNumber")
    fun due(row: JSONObject): Double = if (heads.isEmpty() || row.optJSONObject("fee_balances") == null) row.optDouble("balance", 0.0) else heads.sumOf { row.getJSONObject("fee_balances").optDouble(it, 0.0) }
    fun effective(row: JSONObject): JSONObject = if (heads.isEmpty()) row else JSONObject(row.toString()).put("balance", due(row)).put("fee_heads", heads.joinToString(", "))
    fun visible(country: String = AppSettings.DEFAULT_COUNTRY_CODE): List<JSONObject> = rows.filter { row ->
        (query.isBlank() || listOf("Stud_Name", "Stud_ID", "AdmnNo", "MobileNumber", "Father_Name", "Mother_Name").any { row.optString(it).contains(query, true) }) &&
            (!pendingOnly || due(row) > 0) &&
            (academicYear.isBlank() || row.optString("academic_year", academicYear) == academicYear) &&
            (contactStatus == "all" || MessageTools.validPhone(row.optString("MobileNumber"), country) == (contactStatus == "valid")) &&
            (course.isBlank() || row.optString("Course") == course) && (section.isBlank() || row.optString("Section") == section) &&
            (minimum.toDoubleOrNull()?.let { due(row) >= it } ?: true) &&
            (maximum.toDoubleOrNull()?.let { due(row) <= it } ?: true) &&
            (heads.isEmpty() || if (row.optJSONObject("fee_balances") != null) due(row) > 0 else heads.any { it in row.optString("fee_heads").split(',').map(String::trim) })
    }
    fun selectedRows() = rows.filter { key(it) in selected }
    fun refresh(fresh: List<JSONObject>, country: String) {
        val current = fresh.associateBy { it.optString("Stud_ID") }
        val retained = mutableListOf<JSONObject>()
        val newSelected = linkedSetOf<String>(); val newEdits = mutableMapOf<String, String>()
        rows.forEach { old -> current[old.optString("Stud_ID")]?.let { updated ->
            val originalKey = key(old); val merged = JSONObject(old.toString())
            updated.keys().forEach { merged.put(it, updated.get(it)) }
            val newKey = key(merged); retained.add(merged)
            if (originalKey in selected && MessageTools.validPhone(merged.optString("MobileNumber"), country)) newSelected.add(newKey)
            edits[originalKey]?.let { newEdits[newKey] = it }
        } }
        rows.clear(); rows.addAll(retained); selected.clear(); selected.addAll(newSelected); edits.clear(); edits.putAll(newEdits)
    }
    fun json(): JSONObject = JSONObject().put("rows", JSONArray(rows)).put("selected", JSONArray(selected.toList())).put("edits", JSONObject(edits.toMap()))
        .put("template", template).put("query", query).put("course", course).put("section", section).put("minimum", minimum).put("maximum", maximum)
        .put("heads", JSONArray(heads.toList())).put("channel", channel).put("step", step).put("preview_index", previewIndex).put("deduplicate", deduplicate).put("pending_only", pendingOnly).put("contact_status", contactStatus).put("academic_year_filter", academicYear)
    companion object {
        fun restore(raw: JSONObject): ComposerState {
            val data = raw.optJSONArray("rows") ?: JSONArray()
            return ComposerState((0 until data.length()).map { data.getJSONObject(it) }.toMutableList(), raw.optString("template")).apply {
                raw.optJSONArray("selected")?.let { values -> repeat(values.length()) { selected.add(values.getString(it)) } }
                raw.optJSONObject("edits")?.let { values -> values.keys().forEach { edits[it] = values.getString(it) } }
                pendingOnly = raw.optBoolean("pending_only"); contactStatus = raw.optString("contact_status", "all").takeIf { it in listOf("all", "valid", "missing") } ?: "all"; academicYear = raw.optString("academic_year_filter"); query = raw.optString("query"); course = raw.optString("course"); section = raw.optString("section"); minimum = raw.optString("minimum"); maximum = raw.optString("maximum")
                raw.optJSONArray("heads")?.let { values -> repeat(values.length()) { heads.add(values.getString(it)) } }
                channel = raw.optInt("channel").coerceIn(0, 2); step = raw.optInt("step").coerceIn(0, 2); previewIndex = raw.optInt("preview_index"); deduplicate = raw.optBoolean("deduplicate", true)
            }
        }
        fun segments(text: String): Pair<Int, String> {
            val gsm = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
            val extended = "^{}\\[~]|€\u000c"
            val unicode = text.any { it !in gsm && it !in extended }
            val units = if (unicode) text.length else text.sumOf { if (it in extended) 2 else 1 }
            val single = if (unicode) 70 else 160; val multi = if (unicode) 67 else 153
            return (if (units == 0) 0 else if (units <= single) 1 else (units + multi - 1) / multi) to if (unicode) "Unicode" else "GSM-7"
        }
    }
}
