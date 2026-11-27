package app.bestschool.sms

/** Dialing preserves local/trunk prefixes; SMS delivery uses separate international validation. */
object ContactDialer {
    fun number(raw:String):String? {
        val cleaned=raw.trim().replace(Regex("[\\s().\\-]"),"")
        return cleaned.takeIf { it.matches(Regex("\\+?[0-9]{7,15}")) }
    }
}
