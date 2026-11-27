package app.bestschool.sms

import android.content.Context

internal enum class InboxView(val label: String) {
    INBOX("Inbox"), UNREAD("Unread"), CODES("Codes"), PAYMENTS("Payments"),
    FAVORITES("Favorites"), STARRED("Starred"), ARCHIVED("Archived")
}

internal object DeviceInboxRules {
    private const val CODE_LABEL = "(?:otp|one[- ]time (?:password|code|passcode)|verification code|security code|login code|sign[- ]in code|authentication code)"
    private const val CODE = "([0-9]{4,8})(?![\\w/%+\\-]|[.,][0-9])"
    private val codeAfter = Regex("\\b$CODE_LABEL(?:\\s*(?:is\\b|[:=–-])\\s*|\\s+)$CODE", RegexOption.IGNORE_CASE)
    private val codeBefore = Regex("(?<![\\w/.%+\\-])$CODE\\s+(?:is\\s+)?(?:(?:your|the)\\s+)?$CODE_LABEL\\b", RegexOption.IGNORE_CASE)
    private val paymentEvent = Regex("\\b(credited|debited|payment|transaction|refund|withdrawal|deposit|balance)\\b", RegexOption.IGNORE_CASE)
    private val paymentContext = Regex("(?:₹|\\b(?:rs\\.?|inr|usd|account|bank|card|upi|wallet)\\b)", RegexOption.IGNORE_CASE)

    fun codeMatch(body: String): MatchGroup? =
        (codeAfter.find(body) ?: codeBefore.find(body))?.groups?.get(1)

    fun isPayment(body: String): Boolean = paymentEvent.containsMatchIn(body) && paymentContext.containsMatchIn(body)

    fun isArchived(latestDate: Long, archivedDate: Long?): Boolean =
        archivedDate != null && latestDate <= archivedDate

    fun newest(messages: List<DeviceMessage>, limit: Int): List<DeviceMessage> =
        messages.sortedWith(
            compareByDescending<DeviceMessage> { it.date }
                .thenByDescending { it.thread }
                .thenByDescending { it.uri.substringAfterLast('/').toLongOrNull() }
                .thenByDescending { it.uri }
        ).take(limit)
}

internal class DeviceInbox(context: Context) {
    private val preferences = context.getSharedPreferences("device_inbox", Context.MODE_PRIVATE)

    var groupBySender: Boolean
        get() = preferences.getBoolean("group_by_sender", true)
        set(value) { preferences.edit().putBoolean("group_by_sender", value).apply() }

    fun isStarred(message: DeviceMessage) = preferences.getBoolean("star/${message.uri}/${message.date}", false)
    fun setStarred(message: DeviceMessage, value: Boolean) {
        val key = "star/${message.uri}/${message.date}"
        val edit = preferences.edit()
        if (value) edit.putBoolean(key, true) else edit.remove(key)
        edit.apply()
    }

    fun isFavorite(thread: Long) = preferences.getBoolean("favorite/$thread", false)
    fun setFavorite(thread: Long, value: Boolean) = preferences.edit().putBoolean("favorite/$thread", value).apply()

    fun isMuted(thread: Long) = preferences.getBoolean("muted/$thread", false)
    fun setMuted(thread: Long, value: Boolean) = preferences.edit().putBoolean("muted/$thread", value).apply()

    fun isArchived(message: DeviceMessage): Boolean {
        val key = "archive/${message.thread}"
        return DeviceInboxRules.isArchived(message.date, preferences.getLong(key, -1L).takeIf { it >= 0L })
    }

    fun setArchived(message: DeviceMessage, value: Boolean) {
        val key = "archive/${message.thread}"
        val edit = preferences.edit()
        if (value) edit.putLong(key, message.date) else edit.remove(key)
        edit.apply()
    }

    fun includes(view: InboxView, message: DeviceMessage, archived: Boolean = isArchived(message)): Boolean {
        return when (view) {
            InboxView.INBOX -> !archived
            InboxView.UNREAD -> !archived && message.unread
            InboxView.CODES -> !archived && message.incoming && DeviceInboxRules.codeMatch(message.body) != null
            InboxView.PAYMENTS -> !archived && DeviceInboxRules.isPayment(message.body)
            InboxView.FAVORITES -> !archived && isFavorite(message.thread)
            InboxView.STARRED -> isStarred(message)
            InboxView.ARCHIVED -> archived
        }
    }
}
