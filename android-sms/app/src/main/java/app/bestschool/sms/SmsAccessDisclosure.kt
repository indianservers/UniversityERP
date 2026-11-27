package app.bestschool.sms

import android.app.Activity
import android.content.Context
import android.widget.Toast

internal object SmsAccessDisclosure {
    val text = """
        When you use BestSchool as your default messaging app, it reads SMS and MMS content, sender and recipient addresses, and message times to display, search and organize conversations on this device. It receives and stores incoming messages and sends your messages through your mobile carrier.

        Your device conversations, verification codes and personal MMS attachments stay in device storage, with no BestSchool cloud sync. Your carrier handles delivery. BestSchool does not read or collect call logs.

        If you separately enable Live SMS Bridge, your school's ERP sends campaign recipients and message text to this phone. The phone sends the messages through the carrier and reports campaign status to the school's ERP. You can disconnect the bridge at any time.
    """.trimIndent()

    private const val VERSION = 1

    fun granted(context: Context): Boolean =
        context.getSharedPreferences("sms_access_disclosure", Context.MODE_PRIVATE).getInt("consent_version", 0) == VERSION

    fun show(activity: Activity, onDecline: () -> Unit = {}, onAgree: () -> Unit) {
        AppDialog.Builder(activity).setTitle("SMS and MMS access")
            .setMessage(text)
            .setNegativeButton("Not now") { _, _ -> onDecline() }
            .setPositiveButton("I agree, continue") { _, _ ->
                val saved = activity.getSharedPreferences("sms_access_disclosure", Context.MODE_PRIVATE)
                    .edit().putInt("consent_version", VERSION).commit()
                if (saved) onAgree() else {
                    onDecline()
                    Toast.makeText(activity, "Could not save your choice. Try again.", Toast.LENGTH_LONG).show()
                }
            }
            .show().setOnCancelListener { onDecline() }
    }
}
