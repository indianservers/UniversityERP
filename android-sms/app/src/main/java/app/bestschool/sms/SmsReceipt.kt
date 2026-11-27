package app.bestschool.sms
import org.json.JSONObject

/** Idempotent multipart modem callbacks. Delivery and failures cannot regress. */
object SmsReceipt {
    fun update(state: JSONObject, action: String, part: Int, code: Int): Boolean {
        if (action !in listOf("sent", "delivered") || part !in 0 until state.optInt("parts")) return false
        val previous = state.optJSONObject("ack")?.optString("status")
        if (previous == "failed" || previous == "delivered") return false
        if (code != -1) {
            state.put("ack", JSONObject().put("type", "ack").put("message_uuid", state.getString("uuid")).put("status", "failed").put("ack_code", code.toString()).put("ack_message", SmsFailure.describe(code)))
        } else {
            val seen = state.optJSONObject(action) ?: JSONObject()
            seen.put(part.toString(), true); state.put(action, seen)
            if (seen.length() == state.optInt("parts")) state.put("ack", JSONObject().put("type", "ack").put("message_uuid", state.getString("uuid")).put("status", action))
        }
        return true
    }
}
