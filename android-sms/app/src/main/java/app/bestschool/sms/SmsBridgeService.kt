package app.bestschool.sms

import android.Manifest
import android.annotation.SuppressLint
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.net.Uri
import android.os.*
import android.telephony.SmsManager
import okhttp3.*
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** User-started gateway. Journal before handing a message to the modem to avoid auto-resends. */
@SuppressLint("ApplySharedPref") // Persist journal entries before invoking the modem.
class SmsBridgeService : Service() {
    companion object {
        @Volatile var connectedScope = ""; private set
        @Volatile var liveSchool = ""; private set
        @Volatile var connectionStatus = "Disconnected"; private set
    }
    private val scheduled = mutableSetOf<String>()
    private val journalListener = android.content.SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> handler.post { if (running) flush() } }
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var api: Api
    private lateinit var client: OkHttpClient
    private var socket: WebSocket? = null
    private var running = false
    private var liveDevice = ""
    private var liveCookie = ""
    private var generation = 0
    private var nextSendAt = 0L
    private val lastAcks = mutableMapOf<String, String>()
    override fun onBind(intent: Intent?) = null
    override fun onCreate() {
        super.onCreate(); api = Api(this)
        client = OkHttpClient.Builder().followRedirects(false).pingInterval(25, TimeUnit.SECONDS).build()
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("bridge", "SMS bridge", NotificationManager.IMPORTANCE_LOW))
        journal().registerOnSharedPreferenceChangeListener(journalListener)
        notifyState("Connecting to school server…")
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "STOP") { liveSchool = ""; running = false; stopSelf(); return START_NOT_STICKY }
        if (!DefaultSmsAccess.allowed(this)) { stopSelf(); return START_NOT_STICKY }
        if (intent?.action == "LIVE" || intent?.action == "REVIEW_MODE" &&
                (liveSchool.isNotBlank() || liveCookie != intent.getStringExtra("cookie").orEmpty())) {
            liveSchool = if (intent.action == "LIVE") InstitutionMessaging.sessionScope else ""
            liveDevice = intent.getStringExtra("device").orEmpty()
            liveCookie = intent.getStringExtra("cookie").orEmpty()
            connectedScope = ""
            generation++
            scheduled.clear()
            nextSendAt = 0
            socket?.cancel()
            running = false
        }
        if (!running) { running = true; connect() }
        if(intent?.action=="REVIEW_APPROVED")inbox().all.filterKeys{it.startsWith(scope())}.values.forEach{runCatching{enqueue(JSONObject(it as String))}}
        return START_NOT_STICKY
    }
    private fun notifyState(text: String) {
        connectionStatus = text
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, SmsBridgeService::class.java).setAction("STOP"), PendingIntent.FLAG_IMMUTABLE)
        // Tap the notification to open the explicit Stop bridge control.
        startForeground(1, Notification.Builder(this, "bridge").setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle("BestSchool SMS bridge").setContentText(text).setContentIntent(open).addAction(Notification.Action.Builder(null, "Stop", stop).build()).setOngoing(true).build())
    }
    private fun connect() {
        if (!running) return
        val key = deviceKey()
        val code = api.prefs.getString("pairing_code", "")!!
        val isLive = liveSchool.isNotBlank() && liveSchool == InstitutionMessaging.sessionScope
        if (key.isBlank() || (if (isLive) liveCookie else code).isBlank()) { stopSelf(); return }
        notifyState("Connecting to school server…")
        val live = if (isLive) "&live_send=1" else ""
        val url = api.base.replaceFirst("https://", "wss://").replaceFirst("http://", "ws://") + "/api/sms-bridge/ws/mobile?device_key=${Uri.encode(key)}&device_name=${Uri.encode(Build.MODEL)}&platform=android&app_version=${BuildConfig.VERSION_NAME}$live"
        val current = ++generation
        val request = Request.Builder().url(url)
        if (liveCookie.isNotBlank()) request.header("Cookie", liveCookie)
        if (!isLive) request.header("x-sms-pairing-code", code)
        socket = client.newWebSocket(request.build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) { handler.post {
                if (current != generation || !running) { webSocket.close(1000, "Stopped"); return@post }
                lastAcks.clear()
                inbox().all.filterKeys { it.startsWith(scope()) }.values.forEach { runCatching { enqueue(JSONObject(it as String)) } }
                flush(); heartbeat(current)
            } }
            override fun onMessage(webSocket: WebSocket, text: String) { handler.post {
                if (current != generation || !running) return@post
                try {
                    val message = JSONObject(text)
                    if (message.optString("type") == "mobile_connected") {
                        connectedScope = scope()
                        notifyState(if (live.isNotEmpty()) "Connected • live web sending enabled" else "Connected • phone review enabled")
                        if (isLive) pollPending(current)
                    }
                    if (message.optString("type") == "send_sms") {
                        if (inbox().edit().putString(messageKey(message), message.toString()).commit()) enqueue(message)
                    }
                } catch (_: Exception) { notifyState("Invalid server message; check console") }
            } }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                retry(current, if (response?.code in listOf(401, 403)) 4401 else 0)
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) { retry(current, code) }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { webSocket.close(code, reason) }
        })
    }
    private fun retry(current: Int, code: Int = 0) { handler.post {
        if (current != generation || !running) return@post
        if (code in listOf(4401, 4004, 4002)) { notifyState("Pairing rejected or replaced. Re-pair in app."); running = false; stopSelf(); return@post }
        connectedScope = ""
        generation++
        scheduled.clear()
        nextSendAt = 0
        notifyState("Disconnected • reconnecting in 10 seconds")
        handler.postDelayed({ connect() }, 10000)
    } }
    private fun heartbeat(current: Int) {
        if (!running || current != generation) return
        if(!DefaultSmsAccess.allowed(this)){connectedScope="";stopSelf();return}
        if (liveSchool.isNotBlank() && liveSchool != InstitutionMessaging.sessionScope) { stopSelf(); return }
        flush()
        socket?.send(JSONObject().put("type", "heartbeat").put("device_name", Build.MODEL)
            .put("platform", "android").put("app_version", BuildConfig.VERSION_NAME)
            .put("capabilities", JSONObject().put("sim_label", DeviceSending.simLabel(this))).toString())
        if (liveSchool.isBlank()) socket?.send("{\"type\":\"request_pending\"}")
        handler.postDelayed({ heartbeat(current) }, 30000)
    }
    private fun pollPending(current: Int) {
        if (!running || current != generation || liveSchool != InstitutionMessaging.sessionScope) return
        socket?.send("{\"type\":\"request_pending\"}")
        handler.postDelayed({ pollPending(current) }, 2000)
    }
    private fun journal() = getSharedPreferences("sms_journal", MODE_PRIVATE)
    private fun inbox() = getSharedPreferences("sms_inbox", MODE_PRIVATE)
    private fun deviceKey() = liveDevice.ifBlank { api.prefs.getString("device_key", "").orEmpty() }
    private fun scope() = api.base + "/" + deviceKey() + "/"
    private fun messageKey(message: JSONObject) = scope() + message.getString("message_uuid") + "/" + message.optInt("retry_count")
    private fun enqueue(message: JSONObject) {
        val key = messageKey(message)
        if (!scheduled.add(key)) return
        val connection = generation
        val now = SystemClock.uptimeMillis(); nextSendAt = maxOf(now, nextSendAt) + 1500
        handler.postAtTime({
            if (running && generation == connection) {
                scheduled.remove(key)
                sendSms(message)
            }
        }, nextSendAt)
    }
    private fun flush() {
        journal().all.filterKeys { it.startsWith(scope()) }.forEach { (key, value) ->
            val item = runCatching { JSONObject(value as String) }.getOrNull() ?: return@forEach
            if (item.has("ack")) {
                val ack = item.getJSONObject("ack").put("retry_count", item.optInt("attempt")).toString()
                if (lastAcks[key] != ack && socket?.send(ack) == true) lastAcks[key] = ack
            }
        }
    }
    private fun sendSms(message: JSONObject) {
        if(!DefaultSmsAccess.allowed(this)){stopSelf();return}
        val journalKey=messageKey(message)
        if(journal().contains(journalKey)){inbox().edit().remove(journalKey).commit();flush();return}
        val uuid=message.getString("message_uuid");val attempt=message.optInt("retry_count")
        if (message.optJSONObject("metadata")?.optBoolean("live_web_send") == true) {
            val school = liveSchool
            if (school.isBlank() || school != InstitutionMessaging.sessionScope || connectedScope != scope()) return
            DeviceSending.enqueue(this, message.getString("mobile_number"), message.getString("message_body"),
                id = "web-$uuid-$attempt", bridgeKey = journalKey, serverUuid = uuid, attempt = attempt,
                schoolScope = school, liveWeb = true)
            inbox().edit().remove(journalKey).commit()
            return
        }
        DeviceMessageStore(this).use { store ->
            val token=message.optJSONObject("metadata")?.optString("device_approval").orEmpty()
            val approvalScope=store.authorizationScope(token).orEmpty()
            if(!approvalScope.startsWith(scope()+"|")||!store.authorized(token,message.getString("mobile_number"),message.getString("message_body"),approvalScope)||(store.binding(token)?.let{it!=journalKey}==true)) {
                val already=store.pending().any{it.optString("bridge_key")==journalKey}
                store.stage(journalKey,JSONObject(message.toString()).put("bridge_key",journalKey))
                if(!already)DeviceNotifications.show(this,title="Institution messages need local review",detail="Sign in to ERP on this phone, then review and authorize the pending campaign.",review=true)
                return
            }
            val school=approvalScope.substringAfter('|')
            if(InstitutionMessaging.sessionScope!=school){notifyState("Sign in to the original school to resume reviewed SMS");return}
            check(store.bind(token,journalKey)){"A reviewed approval cannot authorize a different sending attempt"}
            DeviceSending.enqueue(this,message.getString("mobile_number"),message.getString("message_body"),id=token,bridgeKey=journalKey,serverUuid=uuid,attempt=attempt,schoolScope=school)
            store.unstage(journalKey);inbox().edit().remove(journalKey).commit()
            runCatching{DeviceSending.start(this)}.onFailure{DeviceNotifications.show(this,title="Reviewed messages are queued",detail="Open device messaging and resume the approved queue.")}
        }
    }
    override fun onDestroy() { connectedScope = ""; liveSchool = ""; connectionStatus = "Disconnected"; journal().unregisterOnSharedPreferenceChangeListener(journalListener); running = false; generation++; handler.removeCallbacksAndMessages(null); socket?.close(1000, "Stopped by user"); client.dispatcher.executorService.shutdown(); super.onDestroy() }
}

@SuppressLint("ApplySharedPref") // Receiver completion must not lose modem acknowledgements.
class SmsResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val key = intent.getStringExtra("key") ?: return
        val journal = context.getSharedPreferences("sms_journal", Context.MODE_PRIVATE)
        val raw = journal.getString(key, null) ?: return
        val state = runCatching { JSONObject(raw) }.getOrNull() ?: return
        var callbackCode = resultCode
        if (intent.action == "delivered" && callbackCode == Activity.RESULT_OK) {
            val pdu = intent.getByteArrayExtra("pdu")
            if (pdu != null) {
                @Suppress("DEPRECATION")
                val report = runCatching { intent.getStringExtra("format")?.let { android.telephony.SmsMessage.createFromPdu(pdu, it) } ?: android.telephony.SmsMessage.createFromPdu(pdu) }.getOrNull() ?: return
                // A temporary carrier status report is not a delivery confirmation.
                if (report.status in 32..63) return
                if (report.status >= 64) callbackCode = SmsManager.RESULT_ERROR_GENERIC_FAILURE
            }
        }
        if (SmsReceipt.update(state, intent.action.orEmpty(), intent.getIntExtra("part", -1), callbackCode))
            journal.edit().putString(key, state.toString()).commit()
    }
}
