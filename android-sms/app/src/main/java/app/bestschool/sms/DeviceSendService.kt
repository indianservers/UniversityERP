package app.bestschool.sms

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.net.Uri
import android.os.*
import android.telephony.*
import org.json.JSONObject

object DeviceSending {
    fun enqueue(c:Context,phone:String,body:String,attachment:String="",mime:String="",id:String=java.util.UUID.randomUUID().toString(),bridgeKey:String="",serverUuid:String="",attempt:Int=0,schoolScope:String="",liveWeb:Boolean=false):String {
        DefaultSmsAccess.require(c)
        val number=DeviceAddresses.recipients(phone).single()
        require(body.isNotBlank()||attachment.isNotBlank()){ "Enter a message or choose an attachment" }
        val op=JSONObject().put("id",id).put("phone",number).put("body",body).put("attachment",attachment).put("mime",mime).put("kind",if(attachment.isBlank())"sms"else"mms")
            .put("state",if(c.getSharedPreferences("settings",0).getBoolean("device_queue_paused",false))"paused"else"queued").put("created",System.currentTimeMillis()).put("sim",selectedSim(c)).put("bridge_key",bridgeKey).put("school_scope",schoolScope).put("uuid",serverUuid.ifBlank{id}).put("attempt",attempt)
            .put("ack",JSONObject().put("status","accepted")).put("live_web",liveWeb)
        val inserted = DeviceMessageStore(c).use { it.enqueue(op) }
        if (inserted) syncBridge(c, op)
        return id
    }
    fun selectedSim(c:Context):Int {val selected=c.getSharedPreferences("settings",0).getInt("sim",-1);return if(selected>=0)selected else SubscriptionManager.getDefaultSmsSubscriptionId()}
    fun simLabel(c: Context): String {
        val subscription = selectedSim(c)
        if (subscription < 0) return "No SMS SIM selected"
        val slot = if (Build.VERSION.SDK_INT >= 29) SubscriptionManager.getSlotIndex(subscription) else -1
        return if (slot >= 0) "SIM ${slot + 1}" else "Selected SMS SIM"
    }
    fun start(c:Context,action:String="RUN") { c.startForegroundService(Intent(c,DeviceSendService::class.java).setAction(action)) }
    fun checkSim(c:Context,sim:Int) {
        check(DefaultSmsAccess.supported(c)){"This device has no SIM messaging support"}
        check(!Build.HARDWARE.contains("ranchu")&&!Build.HARDWARE.contains("goldfish")&&!Build.FINGERPRINT.startsWith("generic")){"SIM sending is disabled on emulators. Use a physical phone with an active SIM."}
        check(sim>=0){"Choose an active SMS SIM in Android settings"}
        if(c.checkSelfPermission(Manifest.permission.READ_PHONE_STATE)==PackageManager.PERMISSION_GRANTED) {
            check(c.getSystemService(SubscriptionManager::class.java).activeSubscriptionInfoList.orEmpty().any{it.subscriptionId==sim}){"Selected SIM was removed or disabled. Select an active SIM and review the queued message."}
        }
    }
    fun syncBridge(c:Context,op:JSONObject) {
        val key=op.optString("bridge_key");if(key.isBlank())return
        val journal=c.getSharedPreferences("sms_journal",0)
        val state=when(op.optString("state")){"queued","paused","sending","unknown"->"accepted";"sent"->"sent";"delivered"->"delivered";"failed"->"failed";"cancelled"->"rejected";else->return}
        val ack=JSONObject().put("type","ack").put("message_uuid",op.getString("uuid")).put("status",state).put("retry_count",op.optInt("attempt"))
        if(state=="failed")ack.put("ack_message",op.optString("error","Phone could not send SMS"))
        if(state=="rejected")ack.put("ack_code","CANCELLED_LOCAL").put("ack_message","Cancelled locally before modem handoff")
        if(op.optString("state")=="unknown")ack.put("ack_message","Modem outcome unknown; check phone before a reviewed resend")
        @Suppress("ApplySharedPref")
        journal.edit().putString(key,JSONObject().put("uuid",op.getString("uuid")).put("attempt",op.optInt("attempt")).put("ack",ack).toString()).commit()
    }
}

class DeviceSendService:Service() {
    private val handler=Handler(Looper.getMainLooper())
    private lateinit var store:DeviceMessageStore
    private var stopped=false;private var idleUntil=0L
    override fun onBind(intent:Intent?)=null
    override fun onCreate(){super.onCreate();store=DeviceMessageStore(this);store.recover();getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("device_queue","SIM sending queue",NotificationManager.IMPORTANCE_LOW));notice("Preparing approved messages")}
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int {
        when(intent?.action){
            "PAUSE"->{getSharedPreferences("settings",0).edit().putBoolean("device_queue_paused",true).apply();store.inStates("queued").forEach{store.put(it.put("state","paused"))}}
            "RESUME"->{if(DefaultSmsAccess.allowed(this)){getSharedPreferences("settings",0).edit().putBoolean("device_queue_paused",false).apply();store.inStates("paused").forEach{store.put(it.put("state","queued"))}}}
            "CANCEL"->{store.inStates("queued","paused").forEach{store.put(it.put("state","cancelled"));DeviceSmsProvider.update(this,it);DeviceSending.syncBridge(this,it)}}
        }
        idleUntil=SystemClock.elapsedRealtime()+20000
        handler.removeCallbacksAndMessages(null);tick();return START_STICKY
    }
    private fun notice(text:String) {
        val open=PendingIntent.getActivity(this,50,Intent(this,DeviceMessagesActivity::class.java).putExtra("queue",true),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val pause=PendingIntent.getService(this,51,Intent(this,DeviceSendService::class.java).setAction("PAUSE"),PendingIntent.FLAG_IMMUTABLE)
        startForeground(23,Notification.Builder(this,"device_queue").setSmallIcon(R.drawable.ic_school_sms).setContentTitle("BestSchool SIM queue").setContentText(text).setContentIntent(open).addAction(Notification.Action.Builder(null,"Pause",pause).build()).setOngoing(true).build())
    }
    @Suppress("DEPRECATION")
    private fun tick() {
        if(stopped)return
        if(!DefaultSmsAccess.allowed(this)){store.suspend();DeviceNotifications.show(this,title="SMS queue paused",detail="Default SMS role or permissions changed. Open messaging to recover.");stopSelf();return}
        if(getSharedPreferences("settings",0).getBoolean("device_queue_paused",false)){notice("Paused by you");stopSelf();return}
        val all=store.inStates("sending")
        all.filter{it.optString("state")=="sending"&&System.currentTimeMillis()-it.optLong("started")>120000}.forEach{store.put(it.put("state","unknown").put("error","No modem callback received. Check the conversation before sending again."));DeviceSending.syncBridge(this,it)}
        val canSend=DefaultSmsAccess.allowed(this)
        val op=store.nextQueued()?.takeIf { DeviceQueueRules.maySend(it.optString("state"),DefaultSmsAccess.held(this),canSend,getSharedPreferences("settings",0).getBoolean("device_queue_paused",false)) }
        if (op == null) {
            if (SmsBridgeService.liveSchool.isNotBlank()) {
                notice("Live SMS Bridge · waiting for web messages")
            } else if (all.none { it.optString("state") == "sending" } && SystemClock.elapsedRealtime() >= idleUntil) {
                stopSelf()
                return
            }
            handler.postDelayed({ tick() }, 3000)
            return
        }
        if(op.optString("bridge_key").isNotBlank()&&(InstitutionMessaging.sessionScope.isBlank()||InstitutionMessaging.sessionScope!=op.optString("school_scope"))){store.put(op.put("state","paused").put("error","Institution session expired or changed. Sign in to the original school before resuming."));handler.postDelayed({tick()},1000);return}
        if (op.optBoolean("live_web") && (SmsBridgeService.liveSchool != op.optString("school_scope") ||
                !op.optString("bridge_key").startsWith(SmsBridgeService.connectedScope) || SmsBridgeService.connectedScope.isBlank())) {
            store.put(op.put("state", "paused").put("error", "Live SMS Bridge disconnected. Reconnect and resume the queue."))
            handler.postDelayed({ tick() }, 1000)
            return
        }
        try {
            DeviceSending.checkSim(this,op.getInt("sim"))
            check(op.getInt("sim")==DeviceSending.selectedSim(this)){"SMS SIM changed. Select this message and review sending again on the new SIM."}
            DefaultSmsAccess.require(this)
            store.put(op.put("state","sending").put("started",System.currentTimeMillis()).put("owner",DeviceProcess.id)) // durable before modem handoff
            if(op.optString("kind")=="mms") DeviceMms.send(this,op,store)
            else {
                val manager=SmsManager.getSmsManagerForSubscriptionId(op.getInt("sim"));val parts=manager.divideMessage(op.getString("body"))
                op.put("parts",parts.size).put("provider_uri",DeviceSmsProvider.outgoing(this,op));store.put(op)
                fun callbacks(kind:String)=ArrayList(parts.indices.map{part->
                    val intent=Intent(this,DeviceSendResult::class.java).setAction(kind).setData(Uri.parse("bestschooldevice://result/${op.getString("id")}/$kind/$part")).putExtra("id",op.getString("id")).putExtra("part",part)
                    PendingIntent.getBroadcast(this,0,intent,PendingIntent.FLAG_UPDATE_CURRENT or if(Build.VERSION.SDK_INT>=31)PendingIntent.FLAG_MUTABLE else 0)
                })
                DefaultSmsAccess.require(this);manager.sendMultipartTextMessage(op.getString("phone"),null,parts,callbacks("sent"),callbacks("delivered"))
            }
            DeviceSending.syncBridge(this,op)
            notice(if (op.optBoolean("live_web")) "Sending web SMS · carrier limits apply" else "Sending reviewed messages · carrier limits apply")
        } catch(_:SecurityException){store.put(op.put("state","paused").put("error","Messaging role or permission was removed. Review and resume."));store.suspend();stopSelf();return}
        catch(error:Exception){store.put(op.put("state","failed").put("error",error.message?:"SIM sending failed"));DeviceSmsProvider.update(this,op);DeviceSending.syncBridge(this,op);DeviceNotifications.show(this,title="Message needs attention",detail="Open the queue to inspect the failure and review a retry.")}
        val pace=getSharedPreferences("settings",0).getInt("sms_pace_seconds",4).coerceIn(3,30)
        handler.postDelayed({tick()},pace*1000L)
    }
    override fun onDestroy(){stopped=true;handler.removeCallbacksAndMessages(null);store.close();super.onDestroy()}
}

class DeviceSendResult:BroadcastReceiver() {
    override fun onReceive(c:Context,intent:Intent) {
        val id=intent.getStringExtra("id")?:return
        DeviceMessageStore(c).use { store->
            val op=store.get(id)?:return
            var code=resultCode
            if(intent.action=="delivered"&&code==Activity.RESULT_OK){intent.getByteArrayExtra("pdu")?.let{pdu->
                @Suppress("DEPRECATION") val report=runCatching{intent.getStringExtra("format")?.let{SmsMessage.createFromPdu(pdu,it)}?:SmsMessage.createFromPdu(pdu)}.getOrNull()?:return
                if(report.status in 32..63)return
                if(report.status>=64)code=SmsManager.RESULT_ERROR_GENERIC_FAILURE
            }}
            if(SmsReceipt.update(op,intent.action.orEmpty(),intent.getIntExtra("part",-1),code)){
                val ack=op.getJSONObject("ack");op.put("state",ack.optString("status").let{if(it=="accepted")"sending"else it});if(ack.has("ack_message"))op.put("error",ack.getString("ack_message"));store.put(op)
                runCatching{DeviceSmsProvider.update(c,op)};DeviceSending.syncBridge(c,op)
            }
        }
    }
}
