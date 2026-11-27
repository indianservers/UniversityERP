package app.bestschool.sms

/** Android SmsManager result codes; never treat modem rejection as submission success. */
object SmsFailure {
    fun describe(code: Int): String = when (code) {
        2 -> "Mobile radio is off. Turn off airplane mode and retry."
        3 -> "The modem rejected the SMS data. Check the message and retry."
        4 -> "No mobile service. Check SIM signal and retry."
        5 -> "Android SMS sending limit reached. Allow the system prompt or wait before retrying."
        6 -> "SIM fixed-dialing restrictions blocked the number. Check SIM settings."
        7, 8 -> "The carrier blocked this short-code destination."
        9 -> "Mobile radio is unavailable. Check airplane mode and SIM signal."
        10, 17 -> "Carrier network error. Check mobile signal and retry."
        11 -> "Invalid SMS arguments. Check the destination and message."
        12, 16 -> "The modem is not ready. Check SIM settings, wait and retry."
        13, 22 -> "The modem has insufficient resources. Wait and retry."
        14 -> "Invalid SMS format. Edit the message and retry."
        18 -> "SMS encoding failed. Edit the message and retry."
        19 -> "Invalid SMS service centre address. Contact your mobile carrier."
        20 -> "SMS operation denied. Check SIM restrictions and the carrier plan."
        32 -> "No default SMS app or SIM is available. Check Android SMS settings."
        else -> "Phone could not send SMS (code $code). Check SMS SIM, carrier balance and signal, then retry."
    }
}
