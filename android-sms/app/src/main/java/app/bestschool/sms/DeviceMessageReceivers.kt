package app.bestschool.sms

import android.app.Service
import android.content.*
import android.os.IBinder
import android.provider.Telephony
import java.util.concurrent.Executors

class DeviceSmsReceiver:BroadcastReceiver() {
    override fun onReceive(c:Context,intent:Intent) {
        if(intent.action!=Telephony.Sms.Intents.SMS_DELIVER_ACTION||!DefaultSmsAccess.canReceiveSms(c))return
        val pending=goAsync()
        executor.execute { try {
            DefaultSmsAccess.requireRole(c)
            val parts=Telephony.Sms.Intents.getMessagesFromIntent(intent)
            if(parts.isNullOrEmpty())return@execute
            val address=parts.first().originatingAddress.orEmpty();val body=parts.joinToString(""){it.messageBody.orEmpty()};val time=parts.first().timestampMillis
            val key=DeviceQueueRules.fingerprint(address,body+"/"+time+"/"+intent.getIntExtra("subscription",-1))
            DeviceMessageStore(c).use { store ->
                if(store.received(key))return@use
                // Query before insertion also recovers a crash between provider write and receipt commit.
                val existing=DefaultSmsAccess.canRead(c)&&(DeviceProviderAccess.query(c,Telephony.Sms.Inbox.CONTENT_URI,arrayOf("_id"),"address=? AND body=? AND date=?",arrayOf(address,body,time.toString()),null)?.use{it.moveToFirst()}?:false)
                if(!existing){DefaultSmsAccess.requireRole(c);DeviceProviderAccess.insert(c,Telephony.Sms.Inbox.CONTENT_URI,ContentValues().apply{
                    put("address",address);put("body",body);put("date",time);put("date_sent",time);put("read",0);put("seen",0);put("thread_id",Telephony.Threads.getOrCreateThreadId(c,address));put("sub_id",intent.getIntExtra("subscription",-1));put("protocol",parts.first().protocolIdentifier)
                })?:error("SMS could not be stored")}
                store.receipt(key)
                DeviceNotifications.show(c,Telephony.Threads.getOrCreateThreadId(c,address))
            }
        } catch(_:Exception){DeviceNotifications.show(c,title="Message storage needs attention",detail="Open device messages and check default SMS permissions.")}
        finally{pending.finish()} }
    }
    companion object {private val executor=Executors.newSingleThreadExecutor()}
}

class DeviceRoleReceiver:BroadcastReceiver() {
    override fun onReceive(c:Context,intent:Intent) {
        if(intent.action==Intent.ACTION_BOOT_COMPLETED){
            DeviceMessageStore(c).use{store->store.recover();if(store.operations().any{it.optString("state") in listOf("queued","paused","unknown")})DeviceNotifications.show(c,title="Review the SIM queue",detail="Restart recovery: review uncertain messages before resuming.")};return
        }
        if(!DefaultSmsAccess.allowed(c)) {
            c.stopService(Intent(c,DeviceSendService::class.java));c.stopService(Intent(c,SmsBridgeService::class.java))
            DeviceMessageStore(c).use{it.suspend()}
        }
    }
}

/** Invoked by Android's call-screen quick-response UI, never by an untrusted app. */
class DeviceRespondService:Service() {
    override fun onBind(intent:Intent?):IBinder?=null
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int {
        try {
            DefaultSmsAccess.require(this)
            val raw=intent?.data?.schemeSpecificPart.orEmpty().substringBefore('?')
            val body=intent?.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
            require(raw.isNotBlank()&&body.isNotBlank()){ "No quick reply supplied" }
            DeviceSending.enqueue(this,raw,body)
            runCatching{DeviceSending.start(this)}.onFailure{DeviceNotifications.show(this,title="Quick reply queued",detail="Open messaging to finish sending your reply.")}
        } catch(_:Exception){DeviceNotifications.show(this,title="Quick reply needs attention",detail="Open messaging to select the default app and review the reply.")}
        stopSelf(startId);return START_NOT_STICKY
    }
}
