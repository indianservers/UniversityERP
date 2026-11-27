package app.bestschool.sms

import android.app.*
import android.content.*
import android.net.Uri
import android.os.Build
import android.provider.Telephony
import android.telephony.SmsManager
import androidx.core.content.FileProvider
import com.google.android.mms.pdu_alt.*
import org.json.JSONObject
import java.io.File

/** PDU codecs only; all transport uses Android SmsManager and the selected carrier SIM. */
object DeviceMms {
    const val MAX_INCOMING=8*1024*1024
    fun file(c:Context,id:String)=File(c.filesDir,"device-mms/$id.pdu").apply { parentFile!!.mkdirs() }
    fun transfer(c:Context,file:File):Uri=FileProvider.getUriForFile(c,c.packageName+".device-mms",file)
    private fun callback(c:Context,id:String,action:String)=PendingIntent.getBroadcast(c,0,Intent(c,DeviceMmsResult::class.java).setAction(action).setData(Uri.parse("bestschoolmms://$action/$id")).putExtra("id",id),PendingIntent.FLAG_UPDATE_CURRENT or if(Build.VERSION.SDK_INT>=31)PendingIntent.FLAG_MUTABLE else 0)
    @Suppress("DEPRECATION")
    fun send(c:Context,op:JSONObject,store:DeviceMessageStore) {
        DefaultSmsAccess.require(c)
        val manager=SmsManager.getSmsManagerForSubscriptionId(op.getInt("sim"))
        val max=manager.carrierConfigValues?.getInt("maxMessageSize",300*1024)?.coerceIn(30*1024,2*1024*1024)?:300*1024
        val attached=File(op.getString("attachment"));require(attached.canonicalPath.startsWith(File(c.filesDir,"device-mms").canonicalPath+File.separator)){"Attachment is not in private message storage"}
        require(attached.exists()&&attached.length()<=max){"Attachment exceeds the carrier MMS size limit. Choose a smaller file."}
        val body=PduBody()
        fun part(type:String,name:String,data:ByteArray){body.addPart(PduPart().apply {contentType=type.toByteArray();contentLocation=name.toByteArray();contentId=name.toByteArray();charset=106;this.data=data})}
        val mime=op.getString("mime");require(mime.startsWith("image/")||mime.startsWith("audio/")||mime.startsWith("video/")){"This MMS attachment type is unsupported by the app"}
        val tag=if(mime.startsWith("image/"))"img"else if(mime.startsWith("audio/"))"audio"else"video"
        part("application/smil","smil.xml",("<smil><body><par dur=\"10000ms\"><text src=\"text.txt\"/><$tag src=\"attachment\"/></par></body></smil>").toByteArray())
        part("text/plain","text.txt",op.getString("body").toByteArray())
        part(mime,"attachment",attached.readBytes())
        val request=SendReq().apply{to=arrayOf(EncodedStringValue(op.getString("phone")));from=EncodedStringValue("insert-address-token");date=System.currentTimeMillis()/1000;transactionId=op.getString("id").toByteArray();contentType="application/vnd.wap.multipart.related".toByteArray();this.body=body;deliveryReport=128;readReport=129;expiry=7*24*60*60L}
        val bytes=PduComposer(c,request).make()?:error("MMS encoding failed")
        require(bytes.size<=max){"The complete MMS exceeds the carrier size limit"}
        if(op.optString("provider_uri").isBlank()){op.put("provider_uri",persist(c,request,2,op.getInt("sim"),null));store.put(op)}
        val pdu=file(c,op.getString("id"));pdu.writeBytes(bytes)
        DefaultSmsAccess.require(c);manager.sendMultimediaMessage(c,transfer(c,pdu),null,null,callback(c,op.getString("id"),"mms_sent"))
    }
    fun persist(c:Context,pdu:MultimediaMessagePdu,box:Int,sim:Int,existing:Uri?):String {
        DefaultSmsAccess.requireRole(c)
        val from=pdu.from?.string.orEmpty().substringBefore("/TYPE=")
        val targets=if(box==1)setOf(from)else pdu.to.orEmpty().map{it.string.substringBefore("/TYPE=")}.toSet()
        require(targets.any{it.isNotBlank()&&it!="insert-address-token"}){"MMS has no usable sender or destination"}
        val thread=Telephony.Threads.getOrCreateThreadId(c,targets.filter{it.isNotBlank()&&it!="insert-address-token"}.toSet())
        val values=ContentValues().apply{put("thread_id",thread);put("date",if(pdu.date>0)pdu.date else System.currentTimeMillis()/1000);put("msg_box",if(box==1)1 else 4);put("read",if(box==1)0 else 1);put("seen",if(box==1)0 else 1);put("sub_id",sim);put("m_type",pdu.messageType);put("v",pdu.mmsVersion);put("ct_t","application/vnd.wap.multipart.related");pdu.subject?.let{put("sub",it.string);put("sub_cs",106)}}
        val uri=existing?:DeviceProviderAccess.insert(c,Telephony.Mms.CONTENT_URI,values)?:error("Could not store MMS")
        if(existing!=null)DeviceProviderAccess.update(c,uri,values,null,null)
        val id=uri.lastPathSegment!!
        DeviceProviderAccess.delete(c,Uri.parse("content://mms/$id/addr"),null,null)
        fun address(number:String,type:Int){if(number.isNotBlank())DeviceProviderAccess.insert(c,Uri.parse("content://mms/$id/addr"),ContentValues().apply{put("address",number);put("type",type);put("charset",106)})}
        address(from,137);pdu.to.orEmpty().forEach{address(it.string,151)}
        DeviceProviderAccess.delete(c,Uri.parse("content://mms/$id/part"),null,null)
        val body=pdu.body?:PduBody()
        repeat(body.partsNum){i->
            DefaultSmsAccess.requireRole(c)
            val part=body.getPart(i);val mime=part.contentType?.toString(Charsets.UTF_8).orEmpty();val data=part.data?:byteArrayOf()
            require(data.size<=MAX_INCOMING){"MMS part is too large"}
            val partUri=DeviceProviderAccess.insert(c,Uri.parse("content://mms/$id/part"),ContentValues().apply{put("ct",mime);put("seq",i);put("cid",part.contentId?.toString(Charsets.UTF_8));put("cl",part.contentLocation?.toString(Charsets.UTF_8));put("chset",part.charset.takeIf{it>0}?:106);if(mime=="text/plain"||mime=="application/smil")put("text",data.toString(runCatching{java.nio.charset.Charset.forName(CharacterSets.getMimeName(part.charset))}.getOrDefault(Charsets.UTF_8)))})?:error("Could not store MMS attachment")
            if(mime!="text/plain"&&mime!="application/smil")DeviceProviderAccess.output(c,partUri)?.use{it.write(data)}?:error("Cannot save MMS attachment")
        }
        if(box==1)DeviceNotifications.show(c,thread,title="New MMS",detail="Open device messages to view it")
        return uri.toString()
    }
    @Suppress("DEPRECATION")
    fun download(c:Context,id:String) {
        DefaultSmsAccess.require(c)
        DeviceMessageStore(c).use{store->val op=store.get(id)?:error("MMS download not found");val sim=op.getInt("sim");DeviceSending.checkSim(c,sim)
            val location=op.getString("location");require(Uri.parse(location).scheme in listOf("http","https")){"Invalid carrier MMS location"}
            val destination=file(c,id);destination.writeBytes(byteArrayOf())
            store.put(op.put("state","downloading").put("error","").put("owner",DeviceProcess.id))
            SmsManager.getSmsManagerForSubscriptionId(sim).downloadMultimediaMessage(c,location,transfer(c,destination),null,callback(c,id,"mms_download"))
        }
    }
    fun incoming(c:Context,intent:Intent) {
        DefaultSmsAccess.requireRole(c)
        val data=intent.getByteArrayExtra("data")?:error("MMS notification has no data");require(data.size<=MAX_INCOMING)
        val pdu=PduParser(data,true).parse()?:error("Unsupported MMS notification")
        if(pdu is DeliveryInd){
            val mid=pdu.messageId.toString(Charsets.UTF_8)
            DeviceMessageStore(c).use{store->store.operations().filter{it.optString("mms_message_id")==mid}.forEach{op->
                if(pdu.status==129)store.put(op.put("state","delivered"))else if(pdu.status in listOf(128,130,132))store.put(op.put("state","failed").put("error","Carrier MMS delivery failed"))
                DeviceSmsProvider.update(c,op)
            }};return
        }
        require(pdu is NotificationInd){"Unsupported MMS push type; original packet retained locally"}
        val location=pdu.contentLocation.toString(Charsets.ISO_8859_1);val transaction=pdu.transactionId.toString(Charsets.ISO_8859_1)
        val id=DeviceQueueRules.fingerprint(location,transaction)
        val sim=intent.getIntExtra("subscription",android.telephony.SubscriptionManager.getDefaultSmsSubscriptionId())
        DeviceMessageStore(c).use{store->
            if(store.get(id)!=null)return@use
            val address=pdu.from?.string.orEmpty().substringBefore("/TYPE=")
            val existing=if(DefaultSmsAccess.canRead(c))DeviceProviderAccess.query(c,Telephony.Mms.Inbox.CONTENT_URI,arrayOf("_id"),"ct_l=? AND tr_id=?",arrayOf(location,transaction),null)?.use{if(it.moveToFirst())Uri.parse("content://mms/${it.getLong(0)}")else null}else null
            DefaultSmsAccess.requireRole(c)
            val uri=existing?:DeviceProviderAccess.insert(c,Telephony.Mms.Inbox.CONTENT_URI,ContentValues().apply{put("date",System.currentTimeMillis()/1000);put("read",0);put("seen",0);put("sub_id",sim);put("m_type",130);put("ct_l",location);put("tr_id",transaction);put("thread_id",Telephony.Threads.getOrCreateThreadId(c,address.ifBlank{"Unknown MMS sender"}));put("ct_t","application/vnd.wap.multipart.related")})?:error("Cannot save MMS notification")
            DeviceProviderAccess.delete(c,Uri.parse("$uri/addr"),null,null)
            DeviceProviderAccess.insert(c,Uri.parse("$uri/addr"),ContentValues().apply{put("address",address);put("type",137);put("charset",106)})
            store.put(JSONObject().put("id",id).put("state","download_required").put("kind","mms_download").put("created",System.currentTimeMillis()).put("location",location).put("sim",sim).put("provider_uri",uri.toString()).put("phone",address).put("body","MMS attachment"))
            DeviceNotifications.show(c,title="MMS available",detail="Open device messages to download it using carrier data.")
        }
    }
}

class DeviceMmsReceiver:BroadcastReceiver() {
    override fun onReceive(c:Context,intent:Intent) {
        if(!DefaultSmsAccess.canReceiveMms(c))return
        val pending=goAsync()
        Thread {try{DeviceMms.incoming(c,intent)}catch(_:Exception){
            intent.getByteArrayExtra("data")?.takeIf{it.size<=DeviceMms.MAX_INCOMING}?.let{runCatching{DeviceMms.file(c,"unparsed-"+java.util.UUID.randomUUID()).writeBytes(it)}}
            DeviceNotifications.show(c,title="MMS needs attention",detail="The carrier packet was retained locally. Open messaging to review carrier support.")
        }finally{pending.finish()}}.start()
    }
}

class DeviceMmsResult:BroadcastReceiver() {
    override fun onReceive(c:Context,intent:Intent) {
        val id=intent.getStringExtra("id")?:return
        val code=resultCode;val pending=goAsync()
        Thread {try{DeviceMessageStore(c).use{store->val op=store.get(id)?:return@use
            if(!DefaultSmsAccess.allowed(c)){store.put(op.put("state","unknown").put("error","Default role changed during MMS transfer. Review before retrying."));return@use}
            if(code!=Activity.RESULT_OK){store.put(op.put("state","failed").put("error","Carrier MMS transfer failed (code $code). Check mobile data, MMS/APN support and SIM balance."));DeviceSmsProvider.update(c,op);return@use}
            if(intent.action=="mms_download"){
                val file=DeviceMms.file(c,id);require(file.length() in 1..DeviceMms.MAX_INCOMING.toLong()){"Carrier MMS response is empty or too large"}
                val pdu=PduParser(file.readBytes(),true).parse();require(pdu is RetrieveConf&&pdu.retrieveStatus==128){"Carrier did not return a complete MMS"}
                DeviceMms.persist(c,pdu,1,op.getInt("sim"),Uri.parse(op.getString("provider_uri")));store.put(op.put("state","received"))
            }else {
                intent.getByteArrayExtra(SmsManager.EXTRA_MMS_DATA)?.let{bytes->val conf=PduParser(bytes,true).parse();if(conf is SendConf){require(conf.responseStatus==128){"Carrier rejected the MMS"};op.put("mms_message_id",conf.messageId?.toString(Charsets.UTF_8).orEmpty());DeviceProviderAccess.update(c,Uri.parse(op.getString("provider_uri")),ContentValues().apply{put("m_id",op.optString("mms_message_id"))},null,null)}}
                store.put(op.put("state","sent"));DeviceSmsProvider.update(c,op)
            }
        }}catch(_:Exception){DeviceMessageStore(c).use{store->store.get(id)?.let{store.put(it.put("state","failed").put("error","MMS response could not be processed. Original PDU retained locally; review before retrying."))}};DeviceNotifications.show(c,title="MMS needs attention",detail="Open the message queue for recovery options.")}
        finally{pending.finish()}}.start()
    }
}
