package app.bestschool.sms

import android.app.Activity
import android.app.AlertDialog
import android.app.KeyguardManager
import android.content.Intent
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.provider.Settings
import android.view.WindowManager

class PrivacyGate(private val activity: Activity, private val prefs: android.content.SharedPreferences, private val cover: (Boolean) -> Unit) {
    constructor(activity:Activity,api:Api,cover:(Boolean)->Unit):this(activity,api.prefs,cover)
    private var pending = false
    private var lastUnlock = 0L
    private var stoppedAt = 0L
    private var success: (() -> Unit)? = null
    private var failure: (() -> Unit)? = null
    fun enable(done: (Boolean) -> Unit) { authenticate({ done(false) }) { prefs.edit().putBoolean("app_lock", true).apply(); protect(); done(true) } }
    fun protect() { if (prefs.getBoolean("app_lock", false) || prefs.getBoolean("discreet", false)) activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    fun stopped() { stoppedAt = System.currentTimeMillis(); if (prefs.getBoolean("app_lock", false)) cover(true) }
    fun resumed(authenticated: Boolean) {
        protect()
        if (!authenticated) { cover(false); return }
        if (prefs.getBoolean("app_lock", false) && !pending && (lastUnlock == 0L || stoppedAt > 0 && System.currentTimeMillis() - stoppedAt >= 30000)) authenticate { }
        else if (!pending) cover(false)
    }
    fun unlock() { authenticate { } }
    private fun authenticate(failed: () -> Unit = {}, done: () -> Unit) {
        if (pending) return
        val keyguard = activity.getSystemService(KeyguardManager::class.java)
        if (!keyguard.isDeviceSecure) {
            cover(false); failed(); AppDialog.Builder(activity).setMessage("Set a device PIN, password or biometric screen lock before enabling app protection.").setPositiveButton("Open security settings") { _, _ -> activity.startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS)) }.setNegativeButton("Cancel", null).show(); return
        }
        pending = true; cover(true); success = done; failure = failed
        if (Build.VERSION.SDK_INT >= 30) {
            val prompt = BiometricPrompt.Builder(activity).setTitle("Unlock BestSchool").setSubtitle("Use your fingerprint, face or device screen lock")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL).build()
            prompt.authenticate(CancellationSignal(), activity.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { complete(true) }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) { complete(false) }
            })
        } else {
            @Suppress("DEPRECATION") val intent = keyguard.createConfirmDeviceCredentialIntent("Unlock BestSchool", "Confirm your device screen lock")
            if (intent == null) complete(false) else activity.startActivityForResult(intent, 91)
        }
    }
    fun result(requestCode: Int, resultCode: Int): Boolean { if (requestCode != 91) return false; complete(resultCode == Activity.RESULT_OK); return true }
    private fun complete(granted: Boolean) {
        pending = false
        if (granted) { lastUnlock = System.currentTimeMillis(); stoppedAt = 0; cover(false); success?.invoke() }
        else { cover(prefs.getBoolean("app_lock", false)); failure?.invoke() }
        success = null; failure = null
    }
}
