package app.bestschool.sms

import android.Manifest
import android.app.Activity
import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Telephony

object DefaultSmsAccess {
    val permissions = arrayOf(Manifest.permission.READ_SMS, Manifest.permission.SEND_SMS,
        Manifest.permission.RECEIVE_SMS, Manifest.permission.RECEIVE_MMS, Manifest.permission.RECEIVE_WAP_PUSH)
    fun held(c: Context) = if(Build.VERSION.SDK_INT>=29)c.getSystemService(RoleManager::class.java).isRoleHeld(RoleManager.ROLE_SMS) else Telephony.Sms.getDefaultSmsPackage(c)==c.packageName
    fun allowed(c: Context) = SmsAccessDisclosure.granted(c) && held(c) && permissions.all { c.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
    fun canRead(c:Context) = SmsAccessDisclosure.granted(c) && held(c) && c.checkSelfPermission(Manifest.permission.READ_SMS)==PackageManager.PERMISSION_GRANTED
    // Android may retain the existing default role across upgrades or grant it in Settings.
    // Preserve incoming carrier messages in the provider while interactive read/send awaits disclosure consent.
    fun canReceiveSms(c:Context) = held(c) && c.checkSelfPermission(Manifest.permission.RECEIVE_SMS)==PackageManager.PERMISSION_GRANTED
    fun canReceiveMms(c:Context) = held(c) && c.checkSelfPermission(Manifest.permission.RECEIVE_MMS)==PackageManager.PERMISSION_GRANTED && c.checkSelfPermission(Manifest.permission.RECEIVE_WAP_PUSH)==PackageManager.PERMISSION_GRANTED
    fun requireRole(c:Context){check(held(c)){"Default SMS role changed"}}
    fun require(c: Context) { check(allowed(c)) { "Review SMS access, select BestSchool as the default SMS app and allow messaging permissions first." } }
    fun supported(c: Context) = c.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY_MESSAGING)
    fun request(a: Activity, requestCode: Int) {
        check(SmsAccessDisclosure.granted(a)) { "Review and agree to SMS access first." }
        check(supported(a)) { "This device does not support SIM messaging." }
        val intent = if (Build.VERSION.SDK_INT >= 29) {
            val roles = a.getSystemService(RoleManager::class.java)
            check(roles.isRoleAvailable(RoleManager.ROLE_SMS)) { "The SMS role is unavailable on this device." }
            roles.createRequestRoleIntent(RoleManager.ROLE_SMS)
        } else Intent(Telephony.Sms.Intents.ACTION_CHANGE_DEFAULT).putExtra(Telephony.Sms.Intents.EXTRA_PACKAGE_NAME, a.packageName)
        @Suppress("DEPRECATION") a.startActivityForResult(intent, requestCode)
    }
}

/** Pure state rules shared by SMS callbacks and restart/role-loss recovery. */
object DeviceQueueRules {
    val terminal = setOf("delivered", "failed", "cancelled")
    fun recover(state: String) = when(state){"sending"->"unknown";"downloading"->"download_required";else->state}
    fun suspend(state: String) = when(state) { "queued" -> "paused"; "sending" -> "unknown"; else -> state }
    fun maySend(state: String, role: Boolean, permission: Boolean, paused: Boolean) = state == "queued" && role && permission && !paused
    fun fingerprint(phone: String, body: String): String = java.security.MessageDigest.getInstance("SHA-256")
        .digest((phone.filter { it.isDigit() } + "\u0000" + body).toByteArray()).joinToString("") { "%02x".format(it) }
}

object DeviceApprovalRules {
    fun matches(savedHash:String,savedScope:String,phone:String,body:String,scope:String) =
        savedScope==scope && savedHash==DeviceQueueRules.fingerprint(phone,body)
}

/** Personal messaging supports carrier short codes and local dialing formats, unlike ERP bulk E.164 validation. */
object DeviceAddresses {
    fun recipients(raw:String):List<String> = raw.split(',', ';').map{it.trim()}.filter{it.isNotEmpty()}.map { value ->
        val clean=value.replace(Regex("[\\s().\\-]"),"")
        require(clean.matches(Regex("\\+?[0-9]{3,15}"))){"Use phone numbers or carrier short codes, separated by commas"}
        clean
    }.distinct().also { require(it.isNotEmpty()){ "Enter a recipient" };require(it.size<=100){"Use institutional campaigns for more than 100 recipients"} }
}
