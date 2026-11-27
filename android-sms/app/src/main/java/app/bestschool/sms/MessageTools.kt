package app.bestschool.sms

import org.json.JSONArray
import org.json.JSONObject

object MessageTools {
    fun render(template: String, row: JSONObject, year: String, school: String, today: String): String {
        fun number(key: String) = runCatching { java.math.BigDecimal(row.optString(key, "0")).stripTrailingZeros().toPlainString() }.getOrDefault("0")
        val amount = java.text.NumberFormat.getNumberInstance(java.util.Locale.forLanguageTag("en-IN")).apply { maximumFractionDigits = 2 }.format(java.math.BigDecimal(number("balance")))
        val values = linkedMapOf("%StudName%" to row.optString("Stud_Name"), "%StudentID%" to row.optString("Stud_ID"),
            "%class%" to listOf(row.optString("Course"), row.optString("Section")).filter { it.isNotBlank() }.joinToString("-"),
            "%date%" to row.optString("On_Date", today), "%Amt%" to if(row.has("balance")) "Rs $amount" else "%Amt%", "%Fees%" to if(row.has("fee_heads")) row.optString("fee_heads") else "%Fees%",
            "%academic_year%" to row.optString("academic_year", year), "%EXAM%" to row.optString("Exam").ifBlank { "%EXAM%" }, "%total%" to row.optString("total_marks").toBigDecimalOrNull()?.stripTrailingZeros()?.toPlainString().orEmpty().ifBlank { "%total%" },
            "%per%" to row.optString("Percentage").ifBlank { "%per%" }, "%grade%" to row.optString("Grade").ifBlank { "%grade%" }, "%school%" to school, "%ReportLink%" to row.optString("report_link"))
        mapOf("{{name}}" to "%StudName%", "{{issue_date}}" to "%date%", "{{academic_year}}" to "%academic_year%", "{{fee_due_amount}}" to "%Amt%", "{{exam_name}}" to "%EXAM%", "{{marks_total}}" to "%total%", "{{grade}}" to "%grade%", "{{school_name}}" to "%school%").forEach { (alias, token) -> values[alias] = values[token]!! }
        values["{{course}}"] = row.optString("Course"); values["{{section}}"] = row.optString("Section")
        return TemplateTokens.pattern.replace(TemplateTokens.canonical(template).replace("{DueDate}", TemplateTokens.dueDate(row))) { values[it.value] ?: it.value }
    }
    fun phone(raw: String, country: String = AppSettings.DEFAULT_COUNTRY_CODE): String {
        val digits = raw.trim().replace(Regex("[\\s()\\-]"), "")
        require(digits.matches(Regex("\\+?[0-9]+"))) { "Missing or invalid mobile number" }
        val international = when {
            digits.startsWith("+") -> digits.drop(1)
            digits.startsWith("00") -> digits.drop(2)
            digits.length == 10 -> country + digits
            else -> digits
        }
        require(international.matches(Regex("[1-9][0-9]{9,14}"))) { "Use a valid international mobile number" }
        return international
    }
    fun validPhone(raw: String, country: String) = runCatching { phone(raw, country) }.isSuccess
    fun flatten(data: JSONArray): List<JSONObject> = (0 until data.length()).flatMap { index ->
        val row = data.getJSONObject(index)
        val contacts = row.optJSONArray("parent_contacts")
        if (contacts == null || contacts.length() == 0) listOf(row) else (0 until contacts.length()).map { contactIndex ->
            val contact = contacts.getJSONObject(contactIndex)
            JSONObject(row.toString()).apply {
                remove("parent_contacts")
                put("MobileNumber", contact.optString("mobile_number"))
                put("recipient_name", contact.optString("recipient_name"))
                put("recipient_role", contact.optString("recipient_role", "parent"))
                put("parent_username", contact.optString("parent_username"))
            }
        }
    }
    fun recipient(row: JSONObject, phone: String, body: String, name: String = row.optString("recipient_name", row.optString("Stud_Name"))): JSONObject =
        JSONObject().put("recipient_name", name).put("mobile_number", phone).put("message_body", body)
            .put("reference_id", row.optString("Stud_ID")).put("stud_name", row.optString("Stud_Name"))
            .put("course", row.optString("Course")).put("section", row.optString("Section"))
            .put("exam_name", row.optString("Exam")).put("parent_username", row.optString("parent_username"))
            .put("recipient_role", row.optString("recipient_role", "parent")).put("faculty_id", row.optString("faculty_id"))
            .put("metadata", JSONObject().put("course", row.optString("Course")).put("section", row.optString("Section")).put("student_id", row.optString("Stud_ID")))

    fun prepare(input: JSONArray, country: String, deduplicate: Boolean = true): JSONArray {
        require(input.length() > 0) { "Select at least one recipient" }
        val result = JSONArray()
        val seen = mutableSetOf<String>()
        for (index in 0 until input.length()) {
            val row = JSONObject(input.getJSONObject(index).toString())
            val body = row.optString("message_body").trim()
            require(body.isNotBlank()) { "Message ${index + 1} is empty" }
            require(body.length <= 6000) { "Message ${index + 1} exceeds 6,000 characters" }
            require(!TemplateTokens.pattern.containsMatchIn(body)) { "Resolve personalization tokens in message ${index + 1}" }
            row.put("mobile_number", "+" + phone(row.optString("mobile_number"), country)).put("message_body", body)
            val fingerprint = row.getString("mobile_number") + "|" + body
            if (!deduplicate || seen.add(fingerprint)) result.put(row)
        }
        return result
    }
    fun chunks(input: JSONArray, size: Int = 100): List<JSONArray> {
        require(size > 0)
        return (0 until input.length()).chunked(size).map { indices -> JSONArray().also { chunk -> indices.forEach { chunk.put(input.getJSONObject(it)) } } }
    }
}
