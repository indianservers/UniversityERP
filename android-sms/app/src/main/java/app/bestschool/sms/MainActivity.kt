package app.bestschool.sms

import android.Manifest
import android.app.*
import android.content.Intent
import android.content.pm.PackageManager
import android.os.*
import android.view.View
import android.widget.*
import org.json.*
import java.net.URLEncoder
import java.util.concurrent.Executors
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback

class MainActivity : ComponentActivity() {
    private lateinit var api: Api
    private lateinit var page: LinearLayout
    private val io = Executors.newSingleThreadExecutor()
    private var refreshBrandOnReturn = false
    private var cacheStatusView: TextView? = null
    private var brandingHost: LinearLayout? = null
    private var school = "School"
    private var brand = SchoolBrand.from(org.json.JSONObject())
    private var year = ""
    private var previewVersion = 0
    private var queueing = false
    private var startBridgeAfterPermissions = false
    private var meta = JSONObject()
    private var groups = JSONObject()
    private var authenticated = false
    private var activeTab = "Home"
    private var onHomePage = false
    private lateinit var sticky: LinearLayout
    private lateinit var rootContent: LinearLayout
    private lateinit var coverView: LinearLayout
    private lateinit var privacy: PrivacyGate
    private var activeComposer: RecipientComposer? = null
    private var isCovered = false
    private var pickedFile: ((ByteArray, String) -> Unit)? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state); api = Api(this); privacy = PrivacyGate(this, api, ::cover)
        api.onCacheUpdated = ::applyCachedSchool
        api.onSessionExpired = { runOnUiThread { if (!isDestroyed && api.cacheIdentity.isBlank()) login() } }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (isCovered || activeComposer?.back() == true) return
                if (authenticated && !onHomePage) home() else { isEnabled = false; onBackPressedDispatcher.onBackPressed(); isEnabled = true }
            }
        }); login()
    }

    private fun screen(title: String) {
        onHomePage = false
        previewVersion++; activeComposer = null; brandingHost = null; cacheStatusView = null
        val frame = FrameLayout(this)
        rootContent = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(ReferenceUi.BG) }
        frame.addView(rootContent, FrameLayout.LayoutParams(-1, -1))
        val header = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(MobileUi.dp(this@MainActivity, 20), MobileUi.dp(this@MainActivity, 8), MobileUi.dp(this@MainActivity, 20), 0) }
        if (title.isNotBlank()) { rootContent.addView(header)
            if (authenticated) ReferenceUi(this).header(header, title, when(title) { "Student Messages" -> "Select the student audience to send a message"; "Fee reminders" -> "Send fee payment reminders to selected parents"; "Absence Alerts" -> "Notify parents about student absences"; "Recent Messages" -> "Communication · Recent activity"; "Compose Message" -> "Send a message to a parent or guardian"; else -> "" }, identity = brand) { when(title) { "Settings" -> more(); "Compose a Message", "Contacts", "More", "Quick access", "Calendar", "Transport", "Reports", "Certificates", "Exams & timetable", "Timetable" -> home(); else -> composeMenu() } }
            else MobileUi.text(this, header, title, 23f, true)
        }
        if(authenticated) ReferenceUi(this).academicYear(rootContent,year)
        val scroll = ScrollView(this).apply { isFillViewport = true }
        page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(MobileUi.dp(this@MainActivity, 12), 0, MobileUi.dp(this@MainActivity, 12), MobileUi.dp(this@MainActivity, 12)) }
        scroll.addView(page); rootContent.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        sticky = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(MobileUi.dp(this@MainActivity, 12), 0, MobileUi.dp(this@MainActivity, 12), 0); setBackgroundColor(android.graphics.Color.WHITE) }
        rootContent.addView(sticky)
        if (authenticated) {
            rootContent.addView(HomeDashboard.navigation(this, activeTab) { name ->
                when (name) { "Home" -> home(); "Contacts" -> contacts(); "Compose" -> composeMenu(); "History" -> history(); "More" -> more(); else -> settings(true) }
            })
        }
        coverView = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = android.view.Gravity.CENTER; setPadding(40, 40, 40, 40); setBackgroundColor(ReferenceUi.BG); visibility = View.GONE }
        MobileUi.text(this, coverView, "$school is locked", 25f, true); MobileUi.button(this, coverView, "Unlock securely", true) { privacy.unlock() }
        frame.addView(coverView, FrameLayout.LayoutParams(-1, -1)); setContentView(frame)
        if(Build.VERSION.SDK_INT>=30)window.insetsController?.setSystemBarsAppearance(android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS)
        else{@Suppress("DEPRECATION") window.decorView.systemUiVisibility=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR}


        frame.setOnApplyWindowInsetsListener { _, insets ->
            if (Build.VERSION.SDK_INT >= 30) { val bars = insets.getInsets(android.view.WindowInsets.Type.systemBars() or android.view.WindowInsets.Type.ime()); rootContent.setPadding(0, bars.top, 0, bars.bottom) }
            else { @Suppress("DEPRECATION") rootContent.setPadding(0, insets.systemWindowInsetTop, 0, insets.systemWindowInsetBottom) }; insets
        }
        privacy.protect(); cover(isCovered)
    }
    private fun cover(locked: Boolean) { isCovered = locked; if (::rootContent.isInitialized) { rootContent.visibility = if (locked) View.INVISIBLE else View.VISIBLE; coverView.visibility = if (locked) View.VISIBLE else View.GONE } }
    private fun label(value: String, size: Float = 16f) = MobileUi.text(this, page, value, size)
    private fun field(hint: String, value: String = "", secret: Boolean = false) = MobileUi.input(this, page, hint, value).also { if (secret) it.inputType = 129 }
    private fun button(title: String, action: () -> Unit): Button = MobileUi.button(this, page, title, action = action)
    private fun choice(options: List<String>) = Spinner(this).also { it.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, options); it.minimumHeight = MobileUi.dp(this, 48); page.addView(it) }

    private fun task(work: () -> JSONObject, done: (JSONObject) -> Unit) {
        val version = previewVersion
        io.execute { try { val result = work(); runOnUiThread { if (!isDestroyed && version == previewVersion) done(result) } }
        catch (e: Exception) { runOnUiThread { if (!isDestroyed && version == previewVersion) showError(e.message ?: "Operation failed") } } }
    }

    private fun login() {
        authenticated = false
        api.clear(); api.schoolScope = ""; brand = SchoolBrand.from(JSONObject()); school = brand.name; api.schoolBrand = brand; meta = JSONObject(); groups = JSONObject(); year = ""
        screen("")
        val view=LoginScreen(this,api,rootContent,{editLoginServer()},{requestSmsPermissions(false)},{startActivity(Intent(this,DeviceMessagesActivity::class.java))})
        view.signIn={code,username,password->
            val version=previewVersion;view.setBusy(true)
            io.execute {
                val result=runCatching {
                    val session=api.call("/auth/login",JSONObject().put("username",username).put("password",password).put("school_code",code.uppercase(java.util.Locale.ROOT)))
                    check(session.optString("role")=="admin"){"Administrator access is required for this app."}
                    api.schoolScope=session.optString("school_id");api.startCache(session.optString("username",username))
                    val bootstrap=runCatching {
                        api.call("/mobile/sms/bootstrap").put("groups",api.call("/mobile/sms/groups"))
                            .put("profile",api.call("/admin/school-profile").getJSONObject("data"))
                    }.getOrElse { JSONObject().put("bootstrap_error", it.message.orEmpty()) }
                    bootstrap.put("signed_in_school_code", session.optString("school_code", code))
                        .put("session_username", session.optString("username", username))
                }
                runOnUiThread {
                    if(!isDestroyed&&!isFinishing&&version==previewVersion){
                        view.setBusy(false)
                        result.onSuccess { data->
                            api.prefs.edit().putString("last_school_code",data.getString("signed_in_school_code")).putString("last_username",username).apply();view.clearPassword()
                            val profile=data.optJSONObject("profile")
                            brand=SchoolBrand.from(profile?:JSONObject());school=brand.name;api.schoolBrand=brand;meta=data;groups=data.optJSONObject("groups")?.optJSONObject("sections_by_course")?:JSONObject();year=data.optString("current_academic_year");authenticated=true;home();privacy.resumed(true);api.refreshInBackground()
                            data.optString("bootstrap_error").takeIf { it.isNotBlank() }?.let { showError("Signed in, but school data is temporarily unavailable. Try Refresh shortly. ($it)") }
                        }.onFailure { error->api.clear();api.schoolScope="";val detail=error.message.orEmpty();view.showError(if(detail.contains("401")||detail.contains("403"))"Check your school code, username and password."else detail.ifBlank{"Could not sign in. Please try again."}) }
                    }
                }
            }
        }
    }

    private fun editLoginServer() {
        val popup = PopupSurface(this)
        popup.heading("ERP server", "Enter an ERP domain or IP with an optional port. Add http:// for an unencrypted server. Addresses without a scheme use HTTPS.")
        val address = ReferenceUi(this).input(popup.content, "Domain or IP address", api.base)
        popup.action("Use server") {
            val server = runCatching { Api.validateServer(address.text.toString()) }.getOrElse {
                address.error = "Enter a valid HTTP or HTTPS server address"
                return@action
            }
            if (server != api.base) {
                api.clear()
                api.prefs.edit().putString("server", server)
                    .remove("device_key").remove("pairing_code")
                    .remove("last_school_code").remove("last_username").apply()
            }
            popup.dialog.dismiss()
            login()
        }
        popup.show()
    }

    private fun home() {
        activeTab = "Home"; screen(""); onHomePage = true
        rootContent.setBackgroundColor(HomeDashboard.CREAM)
        task({ api.call("/admin/school-profile") }) { result ->
            brand = SchoolBrand.from(result.getJSONObject("data")); school = brand.name; api.schoolBrand = brand
            brandingHost?.let { host -> host.removeAllViews(); brand.mount(this, host) }
        }
        val dashboard = HomeDashboard(this, page, brand, api.prefs.getString("last_school_code", "").orEmpty(), year, api.prefs.getString("last_username", "Admin") ?: "Admin", api.autoRefresh, cacheSummary()) { action ->
            when (action) {
                "students" -> students(); "fees" -> campaign("fee-reminders"); "attendance" -> campaign("absentees")
                "exams" -> examsHub(); "calendar" -> nativeWorkspace("calendar"); "messages" -> history()
                "reports" -> nativeWorkspace("reports")
                "refresh" -> refreshDownloads(); "auto" -> { api.setAutoRefresh(!api.autoRefresh); home() }; "compose" -> composeMenu(); "all" -> quickAccess(); "contacts" -> contacts(); "scheduled" -> openWeb("MegaCommunication.html"); "settings" -> settings(true); "connect" -> liveSmsBridge()
                "draft" -> resumeDraft(); "recovery" -> resumeBatch(); "whatsapp" -> whatsAppOutbox().show()
                "transport" -> nativeWorkspace("transport")
                "certificates" -> nativeWorkspace("certificates")
            }
        }
        brandingHost = dashboard.brandHost; cacheStatusView = dashboard.cacheStatus
        task({ runCatching { api.call("/mobile/sms/dashboard") }.getOrElse { JSONObject().put("unavailable", true) } }) { data ->
            val connected = SmsBridgeService.connectedScope.isNotBlank()
            dashboard.update(data, connected, phoneReadiness())
        }
    }
    private fun quickAccess() {
        activeTab="Home";screen("Quick access");val ui=ReferenceUi(this)
        QuickAccess.entries.forEach{item->val line=ui.row().apply{background=ui.shape();setPadding(ui.d(10),ui.d(8),ui.d(10),ui.d(8));minimumHeight=ui.d(66);isFocusable=true;contentDescription=item.title;setOnClickListener{openQuick(item.key)}};line.addView(HomeDashboard.moduleIcon(this,item.icon,46));val words=ui.column();ui.text(words,item.title,15f,true);ui.text(words,item.description,11f,false,ReferenceUi.MUTED);line.addView(words,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(10)});ui.text(line,"›",23f,false,ReferenceUi.BLUE);page.addView(line,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=ui.d(8)})}
    }
    private fun openQuick(key:String){when(key){"students"->students();"attendance"->campaign("absentees");"fees"->campaign("fee-reminders");"exams"->examsHub();"calendar","transport","reports","certificates"->nativeWorkspace(key)}}
    private fun examsHub(){activeTab="Home";screen("Exams & timetable");val ui=ReferenceUi(this);val line=ui.row();line.addView(HomeDashboard.moduleIcon(this,4,62));ui.text(line,"Exams & timetable",19f,true);page.addView(line);ui.gap(page);ui.menuCard(page,3,"Exam results","Preview and personalize result messages"){campaign("exam-results")};ui.menuCard(page,2,"Saved timetable","Read saved class and teacher schedules"){nativeWorkspace("timetable")}}
    private fun nativeWorkspace(kind:String){
        activeTab="Home";screen(when(kind){"transport"->"Transport";"reports"->"Reports";"certificates"->"Certificates";"calendar"->"Calendar";else->"Timetable"})
        val workspace=NativeWorkspaces(this,page,year,{path,done->val version=previewVersion;io.execute{val result=runCatching{api.call(path)};runOnUiThread{if(!isDestroyed&&version==previewVersion)done(result)}}},{key->if(key=="messages")history()else openQuick(key)},{kind,date->campaign(kind,date)},::openWeb)
        when(kind){"transport"->workspace.transport();"reports"->workspace.reports();"certificates"->workspace.certificates();"calendar"->workspace.calendar();else->workspace.timetable()}
    }
    private fun openWeb(path: String) { refreshBrandOnReturn = path == "SetUpSchoolDetails.html"; startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(api.base + "/" + path))) }
    private fun contacts() {
        activeTab = "Contacts"; screen("Contacts")
        button("Students and parents") { students(fromContacts = true) }
        button("Faculty and staff") { faculty() }
    }
    private fun more() {
        activeTab = "More"; screen("More")
        button("Settings") { settings(true) }
        button("Scheduled campaigns · web") { openWeb("MegaCommunication.html") }
        button("Exam result messages") { campaign("exam-results") }
        button("Greetings and birthdays") { campaign("greetings") }
        button("Templates and favorites") { templates() }
        button("Batch import") { custom(true) }
        button("Transport") { nativeWorkspace("transport") }
        button("Reports") { nativeWorkspace("reports") }
        button("Certificates") { nativeWorkspace("certificates") }
    }
    private fun cacheSummary(): String {
        val checked = api.lastCacheCheck()
        val time = if (checked == 0L) "First download pending" else "Checked " + java.text.DateFormat.getDateTimeInstance(java.text.DateFormat.SHORT, java.text.DateFormat.SHORT).format(java.util.Date(checked))
        return "$time · " + if (api.lastSyncError.isBlank()) "Local school downloads" else "Offline / sync delayed"
    }
    private fun applyCachedSchool() {
        val scope = api.cacheIdentity
        if (scope.isBlank()) return
        val profile = api.cached("profile")?.optJSONObject("data") ?: return
        val metadata = api.cached("bootstrap") ?: return
        val sections = api.cached("groups")?.optJSONObject("sections_by_course") ?: JSONObject()
        runOnUiThread {
            if (!isDestroyed && authenticated && scope == api.cacheIdentity) {
                brand=SchoolBrand.from(profile);school=brand.name;api.schoolBrand=brand;meta=metadata;year=metadata.optString("current_academic_year");groups=sections
                brandingHost?.let { it.removeAllViews();brand.mount(this,it) }
                cacheStatusView?.text=cacheSummary()
            }
        }
    }
    private fun refreshDownloads() {
        val wasSettings = activeTab == "Settings"
        cacheStatusView?.text="Checking server for updates…"
        task({ api.syncNow() }) { result ->
            if (wasSettings) settings(true) else home()
            Toast.makeText(this, if(result.optInt("changed")==0) "Downloaded data is up to date" else "School downloads updated",Toast.LENGTH_SHORT).show()
        }
    }
    private fun phoneReadiness(): String {
        val permission = DefaultSmsAccess.allowed(this)
        val sim = runCatching { getSystemService(android.telephony.TelephonyManager::class.java).simState == android.telephony.TelephonyManager.SIM_STATE_READY }.getOrDefault(false)
        return "SMS permission: ${if (permission) "Granted" else "Needed"} • SIM: ${if (sim) "Ready" else "Check phone settings"}"
    }
    private fun composeMenu() {
        activeTab = "Compose"; screen("Compose a Message")
        val ui = ReferenceUi(this)
        ui.banner(page, "Communication Hub", "The right message. The right audience.", 2, intArrayOf(603,211,839,385), 0xFFEDEFFF.toInt()).also { ui.compactBanner(it) }
        ui.menuCard(page,5,"Device SMS / MMS","Local conversations, replies and attachments · no ERP login needed") { startActivity(Intent(this,DeviceMessagesActivity::class.java)) }
        ui.menuCard(page,6,"Review server requests","Authorize institutional SIM messages on this phone before sending") { reviewDeviceRequests() }
        ui.menuCard(page,2,"Emergency notice","Write a genuine urgent safety notice; routine fee and absence messages remain separate") {
            api.prefs.edit().putString("starter_template_"+api.draftScope,"Urgent safety notice from %school%: [Describe the emergency and instructions].").apply();students()
        }
        val options = listOf(
            Triple("Student messages", "Send updates, notices, or announcements to selected students.", 0),
            Triple("Fee reminders", "Send polite fee due reminders with amount and date.", 1),
            Triple("Absence alerts", "Notify parents about student absences.", 2),
            Triple("Exam results", "Share exam scores and result updates with parents.", 3),
            Triple("Greetings & birthdays", "Send greetings for festivals and student birthdays.", 4),
            Triple("Single message", "Compose a one-time message for a parent or guardian.", 5),
            Triple("Batch import", "Upload CSV or Excel to review a large list at once.", 6),
            Triple("Templates & favorites", "Use ready-made templates or your saved favorites.", 7),
            Triple("Faculty messages", "Send information and circulars to school staff.", 8))
        options.forEach { (title, detail, index) -> ui.menuCard(page, index, title, detail) {
            when(index) { 0 -> students(); 1 -> campaign("fee-reminders"); 2 -> campaign("absentees"); 3 -> campaign("exam-results"); 4 -> campaign("greetings"); 5 -> custom(); 6 -> custom(true); 7 -> templates(); else -> faculty() }
        } }
        val draft = ui.card(page, ReferenceUi.MINT); ui.text(draft, "Resume Draft", 17f, true)
        ui.text(draft, if (api.prefs.contains("last_composer_" + api.draftScope)) "Continue your saved audience and personalized messages." else "Your single-message draft stays saved on this phone.", 12f, false, ReferenceUi.MUTED)
        ui.button(draft, "Continue →") { if (api.prefs.contains("last_composer_" + api.draftScope)) resumeDraft() else custom() }
        if(api.prefs.contains("wa_outbox_" + api.draftScope)) ui.button(page, "Resume WhatsApp phone batch", false) { whatsAppOutbox().show() }
    }
    private fun faculty() { task({ api.call("/mega-communication/contacts/faculty") }) { result ->
        val data = JSONArray(); val contacts = result.optJSONArray("contacts") ?: JSONArray(); repeat(contacts.length()) { i -> val row = contacts.getJSONObject(i); data.put(JSONObject().put("Stud_ID", row.optString("faculty_id")).put("Stud_Name", row.optString("name")).put("MobileNumber", row.optString("mobile")).put("Course", row.optString("department")).put("faculty_id", row.optString("faculty_id"))) }
        showRecipients(data, "Dear %StudName%, greetings from %school%.", "faculty")
    } }
    private fun courseNames() = (0 until (meta.optJSONArray("courses")?.length() ?: 0)).map { meta.getJSONArray("courses").getString(it) }
    private fun resumeDraft() {
        val key = api.prefs.getString("last_composer_" + api.draftScope, null); val raw = key?.let { api.prefs.getString(it, null) }
        if (raw == null) { AppDialog.Builder(this).setMessage("No saved draft yet. Choose a class or campaign to begin.").setPositiveButton("Choose recipients") { _, _ -> students() }.setNegativeButton("Cancel", null).show(); return }
        val saved = JSONObject(raw)
        fun open() { activeTab = "Compose"; screen("Continue saved draft"); showRecipients(saved.getJSONArray("rows"), saved.optString("template"), saved.optString("kind", "students"), true) }
        if (saved.optString("kind") == "faculty") open() else task({ api.call("/mobile/sms/recipients?include_fees=true", JSONObject()) }) { result ->
            val state = ComposerState.restore(saved); val data = result.getJSONArray("data")
            state.refresh((0 until data.length()).map { data.getJSONObject(it) }, api.prefs.getString("country_code", AppSettings.DEFAULT_COUNTRY_CODE)!!)
            val refreshed = state.json().put("kind", saved.optString("kind", "students")).put("saved_at", System.currentTimeMillis())
            api.prefs.edit().putString(key, refreshed.toString()).apply()
            activeTab = "Compose"; screen("Continue saved draft"); showRecipients(refreshed.getJSONArray("rows"), refreshed.optString("template"), refreshed.optString("kind"), true)
        }
    }
    private fun showError(detail: String) {
        val message = when { detail.contains("401") || detail.contains("authenticated", true) -> "Your session expired. Sign in again to continue."; detail.contains("timeout", true) || detail.contains("Unable to resolve", true) || detail.contains("connect", true) -> "Connection interrupted. Your draft is saved. Check internet and try again. If sending was interrupted, inspect the batch before retrying."; detail.contains("SCHOOL_SETUP_REQUIRED") -> "Complete the school's classes, sections and academic year setup in the web app, then retry."; else -> detail }
        AppDialog.Builder(this).setTitle("Action needed").setMessage(message).setPositiveButton(if (message.contains("Sign in")) "Sign in" else "OK") { _, _ -> if (message.contains("Sign in")) login() }.setNeutralButton("Android app settings") { _, _ -> startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:$packageName"))) }.show()
    }

    private var pendingSmsAction: (() -> Unit)? = null
    private var preparingSms = false

    /** A reviewed send must have a live, authenticated phone bridge before queuing. */
    private fun readyForSms(action: () -> Unit) {
        if (preparingSms || pendingSmsAction != null) return
        preparingSms = true
        val version = previewVersion
        io.execute {
            try {
                val key = api.prefs.getString("device_key", "").orEmpty()
                val devices = api.call("/sms-bridge/overview").optJSONArray("devices") ?: JSONArray()
                val paired = key.isNotBlank() && !api.prefs.getString("pairing_code", "").isNullOrBlank() &&
                    (0 until devices.length()).any { devices.getJSONObject(it).optString("device_key") == key }
                val provisioned = if (!paired) api.call("/sms-bridge/devices/provision", JSONObject().put("device_name", Build.MODEL).put("platform", "android").put("app_version", BuildConfig.VERSION_NAME)).getJSONObject("device") else null
                runOnUiThread {
                    preparingSms = false
                    if (!isDestroyed && version == previewVersion) {
                        if (provisioned != null) {
                            stopService(Intent(this, SmsBridgeService::class.java))
                            if (!api.prefs.edit().putString("device_key", provisioned.getString("device_key")).putString("pairing_code", provisioned.getString("pairing_code")).commit()) { showError("Could not save phone pairing. Retry before sending."); return@runOnUiThread }
                        }
                        pendingSmsAction = action; requestSmsPermissions(true)
                    }
                }
            } catch (error: Exception) { runOnUiThread { preparingSms = false; if (!isDestroyed && version == previewVersion) showError(error.message ?: "Unable to prepare SMS phone") } }
        }
    }

    private fun awaitSmsConnection() {
        preparingSms = true
        val popup = PopupProgress(this).apply { setTitle("Connecting SMS phone"); setMessage("Checking the phone connection before submitting messages…"); setCancelable(false); show() }
        val handler = android.os.Handler(android.os.Looper.getMainLooper())
        val deadline = android.os.SystemClock.elapsedRealtime() + 20000
        fun checkConnection() {
            if (isDestroyed) { preparingSms = false; pendingSmsAction = null; popup.dismiss(); return }
            val scope = api.base + "/" + api.prefs.getString("device_key", "") + "/"
            if (SmsBridgeService.connectedScope == scope) {
                preparingSms = false; popup.dismiss()
                val action = pendingSmsAction; pendingSmsAction = null; runCatching { DeviceSending.start(this) }.onFailure { showError(it.message.orEmpty()) }; action?.invoke()
            } else if (android.os.SystemClock.elapsedRealtime() >= deadline) {
                preparingSms = false; popup.dismiss()
                val action = pendingSmsAction; pendingSmsAction = null
                AppDialog.Builder(this).setTitle("SMS phone is not connected")
                    .setMessage("No new messages were submitted. Check internet and phone pairing, then retry. Existing queued messages remain in History.")
                    .setPositiveButton("Retry connection") { _, _ -> action?.let { readyForSms(it) } }
                    .setNeutralButton("Phone pairing") { _, _ -> devices() }.setNegativeButton("Close", null).show()
            } else handler.postDelayed({ checkConnection() }, 250)
        }
        checkConnection()
    }

    private fun requestSmsPermissions(startBridge: Boolean) {
        startBridgeAfterPermissions = startBridge
        if (DefaultSmsAccess.held(this) && startBridge && liveBridgeDevice.isBlank() && api.prefs.getString("device_key", "").isNullOrBlank()) {
            Toast.makeText(this, "Pair this phone first", Toast.LENGTH_LONG).show(); return
        }
        if (!DefaultSmsAccess.allowed(this)) {
            SmsAccessDisclosure.show(this, onDecline = ::cancelSmsSetup) {
                if (!DefaultSmsAccess.held(this)) {
                    runCatching { DefaultSmsAccess.request(this, 620) }.onFailure {
                        cancelSmsSetup()
                        showError(it.message.orEmpty())
                    }
                } else {
                    val missing = DefaultSmsAccess.permissions.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
                    if (missing.isEmpty()) requestNotificationPermission() else requestPermissions(missing.toTypedArray(), 1)
                }
            }
        } else requestNotificationPermission()
    }

    private fun cancelSmsSetup() {
        pendingSmsAction = null
        startBridgeAfterPermissions = false
        liveBridgeDevice = ""
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 2)
        } else finishPermissions()
    }

    private fun finishPermissions() {
        if(!DefaultSmsAccess.allowed(this)){pendingSmsAction=null;showError("Default SMS role or messaging permissions changed. Open device messages to recover.");return}
        if (startBridgeAfterPermissions) {
            startBridgeAfterPermissions = false
            val configured = api.prefs.getInt("sim", -1)
            if (configured < 0 && android.telephony.SubscriptionManager.getDefaultSmsSubscriptionId() < 0) {
                val retryAction = pendingSmsAction; pendingSmsAction = null
                AppDialog.Builder(this).setTitle("Choose an SMS SIM")
                    .setMessage("Set an active default SMS SIM in Android settings before sending. No new messages were submitted.")
                    .setPositiveButton("Android SIM settings") { _, _ -> startActivity(Intent(android.provider.Settings.ACTION_WIRELESS_SETTINGS)) }
                    .setNeutralButton("Retry") { _, _ -> if (retryAction != null) readyForSms(retryAction) else requestSmsPermissions(true) }.setNegativeButton("Close", null).show()
                return
            }
            val bridge = Intent(this, SmsBridgeService::class.java)
            if (liveBridgeDevice.isNotBlank()) {
                val cookie = api.bridgeSessionCookie()
                if (cookie.isBlank()) { liveBridgeDevice = ""; showError("Sign in to ERP again to connect the live bridge."); return }
                bridge.setAction("LIVE").putExtra("device", liveBridgeDevice).putExtra("cookie", cookie)
                liveBridgeDevice = ""
            } else if (pendingSmsAction != null) {
                bridge.action = "REVIEW_MODE"
                bridge.putExtra("cookie", api.bridgeSessionCookie())
            }
            try {
                if (bridge.action == "LIVE") DeviceSending.start(this)
                startForegroundService(bridge)
            }
            catch (error: Exception) { pendingSmsAction = null; showError("Unable to start SMS phone: ${error.message}"); return }
            if (pendingSmsAction != null) { awaitSmsConnection(); return }
            Toast.makeText(this, "Bridge started; see persistent notification", Toast.LENGTH_LONG).show()
        } else Toast.makeText(this, "SMS permission granted. No SMS has been sent.", Toast.LENGTH_LONG).show()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 1) {
            if (DefaultSmsAccess.allowed(this)) requestNotificationPermission()
            else {
                startBridgeAfterPermissions = false
                val retryAction = pendingSmsAction; pendingSmsAction = null
                AppDialog.Builder(this).setTitle("SMS permission is required")
                    .setMessage("SMS sending stays stopped. You can allow SMS in Android Settings → Apps → BestSchool SMS → Permissions, then try again.")
                    .setPositiveButton("Retry permission") { _, _ -> if (retryAction != null) readyForSms(retryAction) else requestSmsPermissions(false) }.setNeutralButton("Android settings") { _, _ -> startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:$packageName"))) }.setNegativeButton("Close", null).show()
            }
        } else if (requestCode == 2) finishPermissions()
    }

    private fun settings(signedIn: Boolean) {
        activeTab = "Settings"
        screen("Settings")
        button("Device SMS / MMS inbox") { startActivity(Intent(this,DeviceMessagesActivity::class.java)) }
        if(signedIn)button("Review messages requested by the server") { reviewDeviceRequests() }
        val host = field("HTTP or HTTPS server", api.base)
        if (signedIn) {
            label("School identity · from server settings", 18f)
            brand.mount(this, page)
            label("Edit the school name, tagline and logo in the server school settings. Preview changes there before saving.")
            button("Edit school branding on server") { openWeb("SetUpSchoolDetails.html") }
            cacheStatusView = label(cacheSummary(), 12f)
            val auto = CheckBox(this).apply { text="Automatic refresh · every 5 minutes"; isChecked=api.autoRefresh; minHeight=MobileUi.dp(this@MainActivity,48);page.addView(this) }
            auto.setOnCheckedChangeListener { _, enabled -> api.setAutoRefresh(enabled) }
            button("Refresh downloaded data now") { refreshDownloads() }
        }
        val sim = field("SIM subscription ID (-1 = default SMS SIM)", api.prefs.getInt("sim", -1).toString())
        val country = field("Default country calling code", api.prefs.getString("country_code", AppSettings.DEFAULT_COUNTRY_CODE)!!)
        sim.inputType = 4098
        label("Set your phone’s default SMS SIM in Android settings. A subscription ID can explicitly choose a SIM. Changing the server clears pairing and requires sign-in again.")
        button("Save") {
            try {
                val server = Api.validateServer(host.text.toString())
                require(country.text.toString().matches(Regex("[1-9][0-9]{0,3}"))) { "Enter a country calling code without +" }
                val changed = server != api.base
                stopService(Intent(this, SmsBridgeService::class.java))
                val edit = api.prefs.edit().putString("server", server).putString("country_code", country.text.toString()).putInt("sim", sim.text.toString().toInt())
                if (changed) { edit.remove("device_key").remove("pairing_code"); api.clear() }
                edit.remove("school").apply()
                if (changed || !signedIn) login() else home()
            } catch (e: Exception) { Toast.makeText(this, e.message, Toast.LENGTH_LONG).show() }
        }
        if (signedIn) {
            val lock = CheckBox(this).apply { text = "Biometric / device-lock protection"; isChecked = api.prefs.getBoolean("app_lock", false); minHeight = MobileUi.dp(this@MainActivity, 48); page.addView(this) }
            lock.setOnCheckedChangeListener { _, value -> if (value) privacy.enable { enabled -> lock.isChecked = enabled } else { api.prefs.edit().putBoolean("app_lock", false).apply(); privacy.protect() } }
            val discreet = CheckBox(this).apply { text = "Discreet previews and screenshot protection"; isChecked = api.prefs.getBoolean("discreet", false); minHeight = MobileUi.dp(this@MainActivity, 48); page.addView(this) }
            discreet.setOnCheckedChangeListener { _, value -> api.prefs.edit().putBoolean("discreet", value).apply(); privacy.protect() }
            label("App lock uses your phone's fingerprint, face or screen lock. It locks after 30 seconds away. Discreet mode hides messages and contacts on dashboard/history cards.")
            button("Live SMS Bridge") { liveSmsBridge() }
            button("Manage paired devices") { devices() }; button("Check SMS permissions") { requestSmsPermissions(false) }
            button("Switch school / sign out") { stopService(Intent(this, SmsBridgeService::class.java)); io.execute { try { api.call("/auth/logout", JSONObject()) } catch (_: Exception) {} finally { api.clear(); runOnUiThread { if (!isDestroyed) login() } } } }
        }
        button("Back") { if (signedIn) home() else login() }
    }

    private fun groupPickers(): Pair<Spinner, Spinner> {
        val groupRow=LinearLayout(this);val classBox=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};val sectionBox=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};MobileUi.text(this,classBox,"Class",11f);MobileUi.text(this,sectionBox,"Section",11f)
        val courseNames = listOf("All classes") + (0 until (meta.optJSONArray("courses")?.length() ?: 0)).map { meta.getJSONArray("courses").getString(it) }
        val course = choice(courseNames).apply { setSelection(courseNames.indexOf(api.prefs.getString("filter_course", "All classes")).coerceAtLeast(0)) }
        val section = choice(listOf("All sections"))
        page.removeView(course);page.removeView(section);classBox.addView(course);sectionBox.addView(section);groupRow.addView(classBox,LinearLayout.LayoutParams(0,-2,1f));groupRow.addView(sectionBox,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=MobileUi.dp(this@MainActivity,8)});page.addView(groupRow)
        course.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onNothingSelected(parent: android.widget.AdapterView<*>?) {}
            override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                val values = if (position == 0) emptyList() else groups.optJSONArray(courseNames[position])?.let { items -> (0 until items.length()).map { items.getString(it) } } ?: emptyList()
                val options = listOf("All sections") + values
                section.adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, options)
                section.setSelection(options.indexOf(api.prefs.getString("filter_section", "All sections")).coerceAtLeast(0))
                api.prefs.edit().putString("filter_course", courseNames[position]).apply()
            }
        }
        section.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onNothingSelected(parent: AdapterView<*>?) {}
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, position: Int, id: Long) { api.prefs.edit().putString("filter_section", section.selectedItem.toString()).apply() }
        }
        button("Search classes") { searchChoice("Choose class", courseNames) { course.setSelection(courseNames.indexOf(it)) } }
        return course to section
    }

    private fun selectedGroup(spinner: Spinner): String = if (spinner.selectedItemPosition <= 0) "" else spinner.selectedItem.toString()

    private fun students(fromContacts: Boolean = false) {
        activeTab = if (fromContacts) "Contacts" else "Compose"
        screen(if (fromContacts) "Student & parent contacts" else "Student Messages")
        StudentAudienceScreen(this, api, page, sticky, courseNames(), groups, year,
            { filters, done -> task({ api.call("/mobile/sms/recipients", filters) }, done) },
            { data -> showRecipients(data, "Dear Parent, %StudName% of %class%. - %school%", "students", preselect = true) },
            { row -> openStudentQuickView(row, fromContacts) })
    }

    private fun enc(value: String) = URLEncoder.encode(value, "UTF-8")

    private fun campaign(kind: String, onDate:String?=null) {
        activeTab = "Compose"; screen(when(kind) { "fee-reminders" -> "Fee reminders"; "absentees" -> "Absence Alerts"; "exam-results" -> "Exam Results"; else -> "Greetings & Birthdays" })
        CampaignScreen(this, api, page, sticky, kind, courseNames(), groups, year,
            { path, done -> task({ api.call(path) }, done) },
            { rows, template, channel -> showRecipients(rows, template, kind, initialChannel = channel) },initialDate=onDate)
    }

    private fun render(template: String, row: JSONObject): String = MessageTools.render(template, row, year, school, java.time.LocalDate.now().toString())

    private fun showRecipients(data: JSONArray, template: String, kind: String = "custom", restore: Boolean = false, initialChannel: Int = 0, preselect: Boolean = false) {
        activeTab = "Compose"; screen("")
        val starter = api.prefs.getString("starter_template_" + api.draftScope, null)
        if (starter != null) api.prefs.edit().remove("starter_template_" + api.draftScope).apply()
        val composer = RecipientComposer(this, api, data, starter ?: template, kind, ::render,
            { done -> task({ api.call("/admin/templates/messages") }, done) },
            ::saveComposerTemplate,
            ::updateRecipientContact,
            { channel, recipients -> review(recipients, channel, true) }, ::home, initialChannel, preselect, loadFees = { done ->
                val courses = (0 until data.length()).map { data.getJSONObject(it).optString("Course") }.distinct()
                val sections = (0 until data.length()).map { data.getJSONObject(it).optString("Section") }.distinct()
                val filters = JSONObject().put("Course", courses.singleOrNull().orEmpty()).put("Section", sections.singleOrNull().orEmpty())
                task({ api.call("/mobile/sms/recipients?include_fees=true", filters) }, done)
            }, identityHeader = { parent -> brand.mount(this, parent) })
        activeComposer = composer; composer.mount(page, sticky, restore)
        task({ api.call("/sms-bridge/overview?limit=1").put("channels", api.call("/mobile/sms/channels")) }) { result -> composer.readiness(phoneReadiness() + "\nBridge connections: " + result.getJSONObject("summary").optInt("connected_devices"), result.getJSONObject("channels").optBoolean("whatsapp_business_configured")) }
    }

    private fun recipient(row: JSONObject, phone: String, message: String) = MessageTools.recipient(row, phone, message)

    private fun whatsAppOutbox() = WhatsAppOutbox(this, api, { title -> screen(title); page }, ::home)

    private fun review(input: JSONArray, channel: Int = 0, alreadyPrepared: Boolean = false) {
        val recipients = try { MessageTools.prepare(input, api.prefs.getString("country_code", AppSettings.DEFAULT_COUNTRY_CODE)!!, !alreadyPrepared) }
        catch (error: Exception) { AppDialog.Builder(this).setMessage(error.message).setPositiveButton("OK", null).show(); return }
        SendConfirmation(this, recipients, channel) { confirmed ->
            if (channel == 1) whatsAppOutbox().start(confirmed) else sendBatch(confirmed, channel)
        }.show()
    }

    @Suppress("DEPRECATION")
    private fun sendBatch(recipients: JSONArray, channel: Int, previous: JSONObject? = null, phoneReady: Boolean = false) {
        if (channel == 0 && !phoneReady) { readyForSms { sendBatch(recipients, channel, previous, true) }; return }
        if (queueing) return
        val job = previous ?: JSONObject().put("id", java.util.UUID.randomUUID().toString()).put("recipients", recipients).put("channel", channel).put("offset", 0).put("submitted_at", java.time.Instant.now().toString())
        try { if(channel==0) {
            val scope=api.base+"/"+api.prefs.getString("device_key","")+"/|"+api.cacheIdentity
            DeviceMessageStore(this).use { approvals ->
                repeat(recipients.length()) { index ->
                    val recipient=recipients.getJSONObject(index)
                    val metadata=recipient.optJSONObject("metadata")?:JSONObject().also{recipient.put("metadata",it)}
                    val token=metadata.optString("device_approval").ifBlank{java.util.UUID.randomUUID().toString().also{metadata.put("device_approval",it)}}
                    approvals.authorize(token,recipient.getString("mobile_number"),recipient.getString("message_body"),scope)
                }
            }
        }
        } catch(error:Exception){showError(error.message.orEmpty());return}
        queueing=true
        val key = "batch_" + api.draftScope
        fun saveJob() { api.prefs.edit().putString(key, job.toString()).commit() }
        job.put("status", "sending"); saveJob()
        var pause = false
        val progress = PopupProgress(this).apply { setTitle(if (channel == 0) "Queuing SMS" else "Sending WhatsApp batch"); setProgressStyle(PopupProgress.STYLE_HORIZONTAL); max = recipients.length(); setCancelable(false); setButton(android.content.DialogInterface.BUTTON_NEGATIVE, "Pause after this group") { _, _ -> }; show() }
        progress.getButton(android.content.DialogInterface.BUTTON_NEGATIVE).setOnClickListener { pause = true; progress.setMessage("Pausing safely after the current group…") }
        io.execute {
            var completed = job.optInt("offset")
            val batchLabel = "Android " + job.getString("id").take(8)
            val size = if (channel == 0) 100 else 10
            try {
                if (channel == 2) check(api.call("/mobile/sms/channels").optBoolean("whatsapp_business_configured")) { "Set up the school's WhatsApp Business API in web Settings, or choose Phone WhatsApp." }
                while (completed < recipients.length()) {
                    if (pause) { job.put("status", "paused"); saveJob(); break }
                    val chunk = JSONArray(); for (i in completed until minOf(completed + size, recipients.length())) chunk.put(recipients.getJSONObject(i))
                    job.put("unknown", true).put("offset", completed); saveJob()
                    if (channel == 0) {
                        val result = api.call("/sms-bridge/messages/queue", JSONObject().put("device_key", api.prefs.getString("device_key", "")).put("batch_label", batchLabel).put("client_request_id", job.getString("id") + "/" + completed).put("recipients", chunk))
                        check(result.optInt("queued_count") == chunk.length()) { "The server did not confirm the complete group. Resume this same batch to reconcile it." }
                    } else {
                        val targets = JSONArray(); val faculty = chunk.getJSONObject(0).optString("faculty_id").isNotBlank()
                        repeat(chunk.length()) { i -> val row = chunk.getJSONObject(i); targets.put(JSONObject(row.toString()).put("stud_id", if (faculty) "" else row.optString("reference_id")).put("message", row.getString("message_body"))) }
                        val created = api.call("/mega-communication/queue", JSONObject().put("confirmed", true).put("academic_year", year).put("campaign_type", if (faculty) "greetings" else "mobile_custom").put("audience", if (faculty) "faculty" else "parent").put("channel", "whatsapp").put("delivery_channels", JSONArray().put("whatsapp")).put("message", "Android personalized messages").put("source_type", "android_messaging").put("source_ref", batchLabel + "/" + completed).put("recipients", targets))
                        job.put("queue_ids", created.getJSONArray("queue_ids")); saveJob()
                        val processed = api.call("/mega-communication/queue/process", JSONObject().put("queue_ids", created.getJSONArray("queue_ids")))
                        check(processed.optInt("failed_count") == 0) { "${processed.optInt("failed_count")} provider failures. Review this group's history before retrying; later groups were stopped." }
                    }
                    completed += chunk.length(); job.put("offset", completed).put("unknown", false); saveJob()
                    runOnUiThread { if (!isDestroyed) { progress.progress = completed; progress.setMessage("$completed queued/accepted • ${recipients.length() - completed} remaining. Delivery is tracked separately in History.") } }
                }
                if (completed == recipients.length()) { job.put("status", "complete"); saveJob() }
                runOnUiThread { if (!isDestroyed) BatchReceipt.show(this, job, { history() }) }
            } catch (error: Exception) {
                job.put("status", "interrupted").put("last_error", error.message ?: "Connection interrupted"); saveJob()
                runOnUiThread { if (!isDestroyed) AppDialog.Builder(this).setTitle("Batch saved for recovery").setMessage("$completed confirmed queued/accepted • ${recipients.length() - completed} remaining.\n${error.message}\nSMS resumes with the original request identifiers. WhatsApp groups with uncertain provider results require history review.").setPositiveButton("Inspect recovery") { _, _ -> resumeBatch() }.setNegativeButton("Later", null).show() }
            } finally { runOnUiThread { if (!isDestroyed) progress.dismiss(); queueing = false } }
        }
    }
    private fun resumeBatch() {
        val raw = api.prefs.getString("batch_" + api.draftScope, null)
        if (raw == null) { AppDialog.Builder(this).setMessage("No interrupted batch. Start a reviewed message batch to see progress here.").setPositiveButton("Compose") { _, _ -> composeMenu() }.setNegativeButton("Close", null).show(); return }
        val job = JSONObject(raw); val recipients = job.getJSONArray("recipients"); val offset = job.optInt("offset"); val channel = job.getInt("channel")
        val remaining = recipients.length() - offset
        if (remaining == 0) { BatchReceipt.show(this, job, { history() }); return }
        val uncertainCloud = channel == 2 && job.optBoolean("unknown")
        AppDialog.Builder(this).setTitle("$remaining remaining • $offset confirmed").setMessage(job.optString("last_error") + if (uncertainCloud) "\nThis WhatsApp group's acceptance is uncertain. Review provider history before creating another group." else "\nResume only the remaining groups. The same SMS request identifiers prevent duplicate queuing after a timeout.")
            .setPositiveButton(if (uncertainCloud) "Review history" else "Resume remaining") { _, _ -> if (uncertainCloud) history() else sendBatch(recipients, channel, job) }.setNegativeButton("Close", null).show()
    }

    private fun custom(batch: Boolean = false) {
        activeTab = "Compose"; screen(if(batch) "Batch import" else "Compose Message")
        DirectMessageScreen(this, api, page, sticky, batch,
            { done -> pickedFile = done; @Suppress("DEPRECATION") startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type = "*/*"; addCategory(Intent.CATEGORY_OPENABLE); putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("text/csv", "text/comma-separated-values", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel")) }, 107) },
            { @Suppress("DEPRECATION") startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply { type = "text/csv"; addCategory(Intent.CATEGORY_OPENABLE); putExtra(Intent.EXTRA_TITLE, "BestSchool-message-template.csv") }, 108) },
            { done -> task({ api.call("/mobile/sms/recipients", JSONObject()) }) { result ->
                val rows = MessageTools.flatten(result.optJSONArray("data") ?: JSONArray()).filter { it.optString("MobileNumber").isNotBlank() }
                val labels = rows.map { it.optString("Stud_Name") + " · " + it.optString("Stud_ID") }
                searchChoice("Choose student contact", labels) { label -> done(rows[labels.indexOf(label)]) }
            } },
            { done -> task({ api.call("/admin/templates/messages") }, done) },
            { rows, channel -> review(rows, channel) })
    }

    private fun whatsAppHistory() { task({ api.call("/mega-communication/queue?limit=500") }) { response ->
        screen("WhatsApp Business API history")
        label("Sent means the provider accepted the request; it does not confirm delivery. Phone WhatsApp batches are tracked separately.")
        val items = response.optJSONArray("rows") ?: JSONArray()
        for (i in 0 until items.length()) { val row = items.getJSONObject(i)
            if (row.optString("channel") == "whatsapp" || row.optJSONArray("delivery_channels")?.toString()?.contains("whatsapp") == true)
                label("${row.optString("recipient_name")} • ${row.optString("mobile_number")}\n${row.optString("status")}\n${row.optString("rendered_message")}\n${row.optString("error_message")}")
        }
        button("Refresh") { whatsAppHistory() }; button("Back") { home() }
    } }

    private fun history(status: String = "") {
        activeTab = "History"; screen("")
        val loading = label("Loading message history…")
        task({ api.call("/sms-bridge/history?limit=500").put("business", api.call("/mega-communication/queue?limit=500")) }) { result ->
            page.removeView(loading)
            val records = mutableListOf<JSONObject>(); val sms = result.optJSONArray("messages") ?: JSONArray()
            repeat(sms.length()) { i -> val row = sms.getJSONObject(i); val metadata = row.optJSONObject("metadata") ?: JSONObject(); row.put("history_channel", "SMS").put("course", metadata.optString("course")).put("section", metadata.optString("section")); records.add(row) }
            val business = result.getJSONObject("business").optJSONArray("rows") ?: JSONArray()
            repeat(business.length()) { i -> val row = business.getJSONObject(i); if (row.optString("channel") == "whatsapp") records.add(row.put("history_channel", "Business WhatsApp").put("batch_label", row.optString("source_ref", row.optString("batch_id"))).put("message_body", row.optString("rendered_message"))) }
            val phone = JSONArray(api.prefs.getString("wa_history_" + api.draftScope, "[]"))
            repeat(phone.length()) { records.add(phone.getJSONObject(it)) }
            val updateHistory = MessageHistory(this, api, { parent -> brand.mount(this, parent) }).mount(page, records.sortedByDescending { HistoryDates.local(it.optString("queued_at", it.optString("created_at")), it.optString("history_channel") == "Phone WhatsApp")?.toInstant()?.toEpochMilli() ?: 0 }, { history() }, { failures ->
                val rows = JSONArray()
                failures.forEach { row -> rows.put(JSONObject().put("recipient_name", row.optString("recipient_name")).put("mobile_number", row.optString("mobile_number")).put("message_body", row.optString("message_body")).put("metadata", JSONObject().put("resend_of", row.optString("message_uuid")))) }
                AppDialog.Builder(this).setTitle("Review SMS resend")
                    .setMessage("This creates a new sending attempt and keeps the original history. Previously sent or pending messages may reach the recipient twice. Carrier charges apply.")
                    .setNegativeButton("Cancel", null).setPositiveButton("Review message") { _, _ -> review(rows) }.show()
            }, ::resumeBatch, status, { readyForSms { history() } })
            val historyPage = page
            val handler = Handler(Looper.getMainLooper())
            fun pollHistory() {
                handler.postDelayed({
                    if (isDestroyed || page !== historyPage) return@postDelayed
                    if (!lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) { pollHistory(); return@postDelayed }
                    io.execute {
                        val latest = runCatching { api.call("/sms-bridge/history?limit=500").optJSONArray("messages") ?: JSONArray() }.getOrNull()
                        runOnUiThread {
                            if (!isDestroyed && page === historyPage) {
                                if (latest != null) {
                                    val refreshed = records.filter { it.optString("history_channel") != "SMS" }.toMutableList()
                                    repeat(latest.length()) { i -> refreshed.add(latest.getJSONObject(i).put("history_channel", "SMS")) }
                                    updateHistory(refreshed.sortedByDescending { it.optString("queued_at", it.optString("created_at")) })
                                }
                                pollHistory()
                            }
                        }
                    }
                }, 5000)
            }
            pollHistory()
        }
    }

    private fun reviewDeviceRequests() {
        task({ api.call("/sms-bridge/history?limit=500") }) { result ->
            val current=result.optJSONArray("messages")?:JSONArray()
            val visible=(0 until current.length()).map{current.getJSONObject(it)}.associateBy{it.optString("message_uuid")}
            val scope=api.base+"/"+api.prefs.getString("device_key","")+"/"
            val pending=DeviceMessageStore(this).use{it.pending()}.filter{item->
                val stored=visible[item.optString("message_uuid")]
                item.optString("bridge_key").startsWith(scope)&&stored!=null&&stored.optString("device_key")==api.prefs.getString("device_key","")&&
                    DeviceQueueRules.fingerprint(stored.optString("mobile_number"),stored.optString("message_body"))==DeviceQueueRules.fingerprint(item.optString("mobile_number"),item.optString("message_body"))
            }
            if(pending.isEmpty()){AppDialog.Builder(this).setMessage("No server requests awaiting review for this signed-in school and phone.").setPositiveButton("OK",null).show();return@task}
            SendConfirmation(this,JSONArray(pending.map{JSONObject().put("recipient_name",it.optString("recipient_name")).put("mobile_number",it.getString("mobile_number")).put("message_body",it.getString("message_body"))}),0) {
                readyForSms {
                    DeviceMessageStore(this).use { store->pending.forEach{item->
                        val token=java.util.UUID.randomUUID().toString()
                        store.authorize(token,item.getString("mobile_number"),item.getString("message_body"),scope+"|"+api.cacheIdentity)
                        val metadata=item.optJSONObject("metadata")?:JSONObject().also{item.put("metadata",it)};metadata.put("device_approval",token)
                        getSharedPreferences("sms_inbox",MODE_PRIVATE).edit().putString(item.getString("bridge_key"),item.toString()).commit()
                    }}
                    startForegroundService(Intent(this,SmsBridgeService::class.java).setAction("REVIEW_APPROVED"))
                    AppDialog.Builder(this).setMessage("Reviewed requests are authorized locally. Check Device SMS / MMS queue and server History for sending and delivery states.").setPositiveButton("View local queue"){_,_->startActivity(Intent(this,DeviceMessagesActivity::class.java).putExtra("queue",true))}.show()
                }
            }.show()
        }
    }

    private var liveBridgeDevice = ""

    private fun liveSmsBridge() {
        screen("Live SMS Bridge")
        val code = api.prefs.getString("last_school_code", "").orEmpty()
        label(listOf(school, code).filter { it.isNotBlank() }.joinToString(" · "))
        label("School server: ${api.base}")
        label("${Build.MODEL} · ${DeviceSending.simLabel(this)}")
        val status = label(SmsBridgeService.connectionStatus)
        fun refreshStatus() {
            status.text = SmsBridgeService.connectionStatus
            status.postDelayed({ if (status.isAttachedToWindow && !isDestroyed) refreshStatus() }, 1000)
        }
        refreshStatus()
        label("When connected, your school’s ERP sends campaign recipients and message text to this phone. The phone sends those messages through its carrier and reports sending and delivery status to the ERP. The connection can stay active in the background. Device conversations and verification codes stay on the phone. Carrier charges apply.", 14f)
        button("Connect and allow web sending") {
            val preference = "live_bridge_device:" + api.cacheIdentity
            val key = api.prefs.getString(preference, "").orEmpty()
            task({
                val devices = api.call("/sms-bridge/overview").optJSONArray("devices") ?: JSONArray()
                val paired = key.isNotBlank() &&
                    (0 until devices.length()).any { devices.getJSONObject(it).optString("device_key") == key }
                if (paired) JSONObject() else api.call("/sms-bridge/devices/provision",
                    JSONObject().put("device_name", Build.MODEL).put("platform", "android")
                        .put("app_version", BuildConfig.VERSION_NAME).put("session_only", true))
            }) { response ->
                response.optJSONObject("device")?.let { device ->
                    if (!api.prefs.edit().putString(preference, device.getString("device_key")).commit()) {
                        showError("Could not save the phone connection.")
                        return@task
                    }
                }
                liveBridgeDevice = api.prefs.getString(preference, "").orEmpty()
                requestSmsPermissions(true)
            }
        }
        button("Disconnect") { stopService(Intent(this, SmsBridgeService::class.java)) }
        button("Back") { home() }
    }

    private fun devices() { task({ api.call("/sms-bridge/overview") }) { result ->
        screen("Devices / phone pairing")
        label(result.optJSONObject("summary")?.toString() ?: "")
        val name = field("Phone name", Build.MODEL)
        button("Provision and pair this phone") { task({ api.call("/sms-bridge/devices/provision", JSONObject().put("device_name", name.text.toString()).put("platform", "android").put("app_version", BuildConfig.VERSION_NAME)) }) { response ->
            val d = response.getJSONObject("device"); stopService(Intent(this, SmsBridgeService::class.java)); api.prefs.edit().putString("device_key", d.getString("device_key")).putString("pairing_code", d.getString("pairing_code")).apply(); home()
        } }
        val key = field("Existing device key", api.prefs.getString("device_key", "")!!)
        val code = field("Pairing code", secret = true)
        button("Save existing pairing") { stopService(Intent(this, SmsBridgeService::class.java)); api.prefs.edit().putString("device_key", key.text.toString().trim()).putString("pairing_code", code.text.toString().trim()).apply(); home() }
        val devices = result.optJSONArray("devices") ?: JSONArray()
        for (i in 0 until devices.length()) { val d = devices.getJSONObject(i)
            label("${d.optString("device_name")} • ${d.optString("connection_status")}\n${d.optString("device_key")}")
            button("Delete ${d.optString("device_name")}") { AppDialog.Builder(this).setMessage("Remove this device?").setNegativeButton("Cancel", null).setPositiveButton("Delete") { _, _ -> task({ api.call("/sms-bridge/devices/${d.optString("device_key")}", JSONObject(), "DELETE") }) { devices() } }.show() }
        }
        button("Back") { home() }
    } }

    private fun templates() { activeTab = "Compose"; screen("Templates & favorites"); task({ api.call("/admin/templates/messages") }) { response ->
        val items = response.optJSONArray("data") ?: JSONArray()
        TemplateGallery(this, api).mount(page, (0 until items.length()).map { items.getJSONObject(it) }, { item -> api.prefs.edit().putString("starter_template_" + api.draftScope, item.optString("body_text")).apply(); students() }, ::editTemplate) { editTemplate(JSONObject()) }
    } }

    private fun openStudentQuickView(row: JSONObject, fromContacts: Boolean = false) {
        fun open(value: JSONObject) { StudentQuickView(this, api.prefs.getBoolean("discreet", false), year).show(value) { done ->
            val state = ComposerState(mutableListOf(value), "")
            RecipientSheets(this, api, state, api.prefs.getString("country_code", AppSettings.DEFAULT_COUNTRY_CODE)!!, ::render, {}, ::updateRecipientContact).contact(value) { done(); students(fromContacts) }
        } }
        if(row.optJSONObject("fee_balances") != null) open(row) else task({ api.call("/mobile/sms/recipients?include_fees=true", JSONObject().put("Course", row.optString("Course")).put("Section", row.optString("Section"))) }) { result ->
            val rows = result.optJSONArray("data") ?: JSONArray(); val fresh = (0 until rows.length()).map { rows.getJSONObject(it) }.firstOrNull { it.optString("Stud_ID") == row.optString("Stud_ID") }
            if(fresh != null) fresh.keys().forEach { row.put(it, fresh.get(it)) }; open(row)
        }
    }
    private fun saveComposerTemplate(payload: JSONObject, done: (Result<JSONObject>) -> Unit) {
        val version = previewVersion
        io.execute { val result = runCatching { api.call("/admin/templates/messages", payload) }; runOnUiThread { if(!isDestroyed && version == previewVersion) done(result) } }
    }
    private fun updateRecipientContact(row: JSONObject, phone: String, done: (Result<String>) -> Unit) {
        val version = previewVersion
        io.execute {
            val result = runCatching { api.call("/mobile/sms/students/${enc(row.getString("Stud_ID"))}/contact", JSONObject().put("mobile_number", phone).put("expected_mobile", row.optString("MobileNumber")), "PATCH").getString("mobile_number") }
            runOnUiThread { if (!isDestroyed && version == previewVersion) done(result) }
        }
    }
    private fun editTemplate(item: JSONObject) {
        screen("")
        val version = previewVersion
        TemplateEditor(this, school, { parent -> brand.mount(this, parent) }).mount(page, sticky, item, { payload, done ->
            io.execute {
                val result = runCatching { api.call("/admin/templates/messages" + if(item.has("id")) "/${item.getInt("id")}" else "", payload, if(item.has("id")) "PUT" else "POST"); Unit }
                runOnUiThread { if (!isDestroyed && version == previewVersion) { done(result); if(result.isSuccess) templates() } }
            }
        }, ::templates, if(item.has("id")) ({ AppDialog.Builder(this).setMessage("Delete this template?").setNegativeButton("Cancel", null).setPositiveButton("Delete") { _, _ -> task({ api.call("/admin/templates/messages/${item.getInt("id")}", JSONObject(), "DELETE") }) { templates() } }.show(); Unit }) else null)
    }

    private fun searchChoice(title: String, values: List<String>, chosen: (String) -> Unit) {
        ReferenceUi(this).choice(title,values,done=chosen)
    }
    override fun onResume() {
        super.onResume(); if (::privacy.isInitialized) privacy.resumed(authenticated)
        if (refreshBrandOnReturn && authenticated) {
            refreshBrandOnReturn = false
            refreshDownloads()
        }
    }
    override fun onStop() { if (::privacy.isInitialized) privacy.stopped(); super.onStop() }
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if(requestCode==620){
            if(DefaultSmsAccess.held(this))requestSmsPermissions(startBridgeAfterPermissions)
            else cancelSmsSetup()
            return
        }
        if (::privacy.isInitialized) privacy.result(requestCode, resultCode)
        if (resultCode != RESULT_OK || data?.data == null) return
        val uri = data.data!!
        if (requestCode == 107) { val callback = pickedFile; pickedFile = null; val version = previewVersion
            io.execute { try {
                var filename = "import.csv"
                contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) filename = it.getString(0) }
                val bytes = contentResolver.openInputStream(uri)?.use { stream -> val out = java.io.ByteArrayOutputStream(); val buffer = ByteArray(8192); while(true) { val n = stream.read(buffer); if(n < 0) break; require(out.size() + n <= 5 * 1024 * 1024) { "Choose a file below 5 MB" }; out.write(buffer, 0, n) }; out.toByteArray() } ?: error("Could not open file")
                runOnUiThread { if (!isDestroyed && version == previewVersion) callback?.invoke(bytes, filename) }
            } catch (e: Exception) { runOnUiThread { if (!isDestroyed) showError(e.message ?: "Could not read file") } } }
        } else if (requestCode == 108) io.execute { try { contentResolver.openOutputStream(uri)?.use { it.write(BatchImport.TEMPLATE.toByteArray()) } ?: error("Could not create file"); runOnUiThread { Toast.makeText(this, "CSV template saved", Toast.LENGTH_LONG).show() } } catch (e: Exception) { runOnUiThread { showError(e.message ?: "Could not save template") } } }
    }
    override fun onDestroy() { api.close(); io.shutdown(); super.onDestroy() }
}
