package app.bestschool.sms

import org.json.JSONArray
import org.json.JSONObject

object TemplateTokens {
    val aliases = linkedMapOf(
        "{Student}" to "%StudName%", "{Amount}" to "%Amt%", "{FeeHead}" to "%Fees%",
        "{School}" to "%school%", "{Class}" to "%class%", "{AcademicYear}" to "%academic_year%",
        "{StudentID}" to "%StudentID%", "{FeeHeads}" to "%Fees%", "{Year}" to "%academic_year%", "{Marks}" to "%total%",
        "{Date}" to "%date%", "{Exam}" to "%EXAM%", "{Total}" to "%total%", "{Grade}" to "%grade%"
    )
    val pattern = Regex("%[A-Za-z_][A-Za-z0-9_]*%|\\{\\{[^}]+\\}\\}|\\{[^{}\\r\\n]+\\}")
    fun canonical(value: String): String = aliases.entries.fold(value) { text, (alias, token) -> text.replace(alias, token) }
    fun dueDate(row: JSONObject): String = row.optString("message_due_date").ifBlank { row.optString("due_date") }.ifBlank { "{DueDate}" }
    fun category(item: JSONObject): String {
        val explicit = Regex("category:(fees|attendance|exams|greetings|custom)", RegexOption.IGNORE_CASE).find(item.optString("notes"))?.groupValues?.get(1)?.lowercase()
        if (explicit != null) return explicit.replaceFirstChar { it.uppercase() }
        val value = (item.optString("template_name") + " " + item.optString("notes")).lowercase()
        return when { "fee" in value -> "Fees"; "attend" in value || "absen" in value -> "Attendance"; "exam" in value || "result" in value -> "Exams"; "birthday" in value || "greeting" in value -> "Greetings"; else -> "Custom" }
    }
    fun rangeError(minimum: String, maximum: String): String? {
        val min = minimum.takeIf { it.isNotBlank() }?.toDoubleOrNull()
        val max = maximum.takeIf { it.isNotBlank() }?.toDoubleOrNull()
        if (minimum.isNotBlank() && (min == null || !min.isFinite() || min < 0)) return "Enter a valid minimum due of zero or more"
        if (maximum.isNotBlank() && (max == null || !max.isFinite() || max < 0)) return "Enter a valid maximum due of zero or more"
        return if (min != null && max != null && min > max) "Minimum due must not exceed maximum due" else null
    }
}

data class ComposerAudit(val selected: Int, val ready: Int, val invalid: Int, val duplicates: Int, val edits: Int, val segments: Int, val prepared: JSONArray?, val error: String?) {
    companion object {
        fun inspect(state: ComposerState, country: String, render: (String, JSONObject) -> String): ComposerAudit {
            val selected = state.selectedRows(); val valid = selected.filter { MessageTools.validPhone(it.optString("MobileNumber"), country) }
            val source = JSONArray(valid.map { row -> MessageTools.recipient(row, row.optString("MobileNumber"), state.edits[state.key(row)] ?: render(state.template, state.effective(row))) })
            var error: String? = null
            val prepared = try { MessageTools.prepare(source, country, state.deduplicate) } catch (e: Exception) { error = e.message; null }
            return ComposerAudit(selected.size, prepared?.length() ?: 0, selected.size - valid.size, if (prepared != null) source.length() - prepared.length() else 0,
                selected.count { state.key(it) in state.edits }, if (prepared == null) 0 else (0 until prepared.length()).sumOf { ComposerState.segments(prepared.getJSONObject(it).getString("message_body")).first }, prepared, error)
        }
    }
}
