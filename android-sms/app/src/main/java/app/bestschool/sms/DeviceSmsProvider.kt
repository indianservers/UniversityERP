package app.bestschool.sms

import android.content.*
import android.net.Uri
import android.provider.Telephony

data class DeviceMessage(val uri:String,val thread:Long,val address:String,val body:String,val date:Long,val incoming:Boolean,val unread:Boolean,val status:String,val mms:Boolean=false,val attachments:List<Pair<Uri,String>> = emptyList())

object DeviceSmsProvider {
    fun messages(c:Context,thread:Long=0,limit:Int=200,include:(DeviceMessage)->Boolean={true}):List<DeviceMessage> {
        DefaultSmsAccess.require(c)
        val result=mutableListOf<DeviceMessage>()
        DeviceProviderAccess.query(c,Telephony.Sms.CONTENT_URI,arrayOf("_id","thread_id","address","body","date","type","read","status"),if(thread>0)"thread_id=?"else null,if(thread>0)arrayOf(thread.toString())else null,"date DESC, thread_id DESC, _id DESC")?.use { cur->
            var loaded=0;while(loaded<limit&&cur.moveToNext()){
                val type=cur.getInt(5);val status=cur.getInt(7)
                val message=DeviceMessage("content://sms/${cur.getLong(0)}",cur.getLong(1),cur.getString(2).orEmpty(),cur.getString(3).orEmpty(),cur.getLong(4),type==1,cur.getInt(6)==0,
                    when(type){1->"Received";2->if(status==0)"Delivered"else"Sent · delivery unconfirmed";3->"Draft";5->"Failed";else->"Queued / sending"})
                if(include(message)){result.add(message);loaded++}
            }
        }
        DeviceProviderAccess.query(c,Telephony.Mms.CONTENT_URI,arrayOf("_id","thread_id","date","msg_box","read","m_type","ct_l"),if(thread>0)"thread_id=?"else null,if(thread>0)arrayOf(thread.toString())else null,"date DESC, thread_id DESC, _id DESC")?.use { cur->
            var loaded=0;while(loaded<limit&&cur.moveToNext()){
                val id=cur.getLong(0);val address=DeviceProviderAccess.query(c,Uri.parse("content://mms/$id/addr"),arrayOf("address","type"),null,null,null)?.use{a->var found="";while(a.moveToNext()){val value=a.getString(0).orEmpty();if(value!="insert-address-token"&&(a.getInt(1)==137||found.isBlank()))found=value};found}.orEmpty()
                val texts=mutableListOf<String>();val parts=mutableListOf<Pair<Uri,String>>()
                DeviceProviderAccess.query(c,Uri.parse("content://mms/$id/part"),arrayOf("_id","ct","text"),null,null,null)?.use { p->while(p.moveToNext()){val mime=p.getString(1).orEmpty();if(mime=="text/plain")texts.add(p.getString(2).orEmpty())else if(mime!="application/smil")parts.add(Uri.parse("content://mms/part/${p.getLong(0)}") to mime)} }
                val message=DeviceMessage("content://mms/$id",cur.getLong(1),address,texts.joinToString("\n").ifBlank{if(cur.getInt(5)==130)"MMS awaiting download"else"Multimedia message"},cur.getLong(2)*1000,cur.getInt(3)==1,cur.getInt(4)==0,if(cur.getInt(5)==130)"Download required"else if(cur.getInt(3)==1)"Received"else if(cur.getInt(3)==2)"Sent · delivery unconfirmed"else"Queued / failed",true,parts)
                if(include(message)){result.add(message);loaded++}
            }
        }
        return DeviceInboxRules.newest(result, limit)
    }
    fun conversations(c:Context,query:String="",limit:Int=100,include:(DeviceMessage)->Boolean={true}):List<DeviceMessage> {
        DefaultSmsAccess.require(c)
        val addresses=mutableMapOf<Long,String>()
        DeviceProviderAccess.query(c,Uri.parse("content://mms-sms/canonical-addresses"),arrayOf("_id","address"),null,null,null)?.use{cursor->while(cursor.moveToNext())addresses[cursor.getLong(0)]=cursor.getString(1).orEmpty()}
        val matches=mutableSetOf<Long>()
        if(query.isNotBlank()) {
            DefaultSmsAccess.require(c)
            DeviceProviderAccess.query(c,Telephony.Sms.CONTENT_URI,arrayOf("thread_id"),"body LIKE ? OR address LIKE ?",arrayOf("%$query%","%$query%"),null)?.use{cursor->while(cursor.moveToNext())matches.add(cursor.getLong(0))}
            val mids=mutableSetOf<Long>()
            DeviceProviderAccess.query(c,Uri.parse("content://mms/part"),arrayOf("mid"),"text LIKE ?",arrayOf("%$query%"),null)?.use{cursor->while(cursor.moveToNext())mids.add(cursor.getLong(0))}
            if(mids.isNotEmpty())DeviceProviderAccess.query(c,Telephony.Mms.CONTENT_URI,arrayOf("_id","thread_id"),null,null,null)?.use{cursor->while(cursor.moveToNext())if(cursor.getLong(0) in mids)matches.add(cursor.getLong(1))}
        }
        DefaultSmsAccess.require(c)
        val matching = DeviceProviderAccess.query(c,Telephony.Threads.CONTENT_URI.buildUpon().appendQueryParameter("simple","true").build(),arrayOf("_id","date","recipient_ids","snippet","read","message_count"),null,null,"date DESC")?.use{cursor->
            buildList {while(cursor.moveToNext()){
                if(cursor.getLong(5)==0L)continue
                val id=cursor.getLong(0);val phone=cursor.getString(2).orEmpty().split(' ').mapNotNull{it.toLongOrNull()?.let(addresses::get)}.joinToString(", ")
                val snippet=cursor.getString(3).orEmpty()
                if(query.isNotBlank()&&id !in matches&&!phone.contains(query,true)&&!snippet.contains(query,true))continue
                val row = DeviceMessage("content://mms-sms/conversations/$id",id,phone,snippet,cursor.getLong(1),true,cursor.getInt(4)==0,"Conversation")
                if (include(row)) add(row)
            }}
        }?:emptyList()
        return DeviceInboxRules.newest(matching, limit)
    }
    fun outgoing(c:Context,op:org.json.JSONObject):String {
        DefaultSmsAccess.require(c)
        op.optString("provider_uri").takeIf{it.isNotBlank()}?.let{return it}
        val address=op.getString("phone");val thread=Telephony.Threads.getOrCreateThreadId(c,address)
        return DeviceProviderAccess.insert(c,Telephony.Sms.Outbox.CONTENT_URI,ContentValues().apply{
            put("address",address);put("body",op.getString("body"));put("thread_id",thread);put("date",op.getLong("created"));put("read",1);put("seen",1);put("sub_id",op.getInt("sim"));put("status",32)
        })?.toString() ?: error("Could not save the outgoing message")
    }
    fun update(c:Context,op:org.json.JSONObject) {
        if(!DefaultSmsAccess.allowed(c))return
        val uri=op.optString("provider_uri").takeIf{it.isNotBlank()}?:return
        val state=op.optString("state")
        val values=ContentValues()
        if(op.optString("kind")=="mms") {values.put("msg_box",if(state=="sent"||state=="delivered")2 else 4)}
        else { values.put("type",when(state){"sent","delivered"->2;"failed","cancelled"->5;else->6});values.put("status",when(state){"delivered"->0;"failed"->64;else->32}) }
        DeviceProviderAccess.update(c,Uri.parse(uri),values,null,null)
    }
    fun read(c:Context,thread:Long) { DefaultSmsAccess.require(c);for(uri in listOf(Telephony.Sms.CONTENT_URI,Telephony.Mms.CONTENT_URI))DeviceProviderAccess.update(c,uri,ContentValues().apply{put("read",1);put("seen",1)},"thread_id=?",arrayOf(thread.toString())) }
    fun markUnread(c: Context, thread: Long) {
        val latest = messages(c, thread, 1).firstOrNull() ?: return
        DeviceProviderAccess.update(c, Uri.parse(latest.uri), ContentValues().apply { put("read", 0); put("seen", 1) }, null, null)
    }
    fun delete(c:Context,message:DeviceMessage) {
        DefaultSmsAccess.require(c);DeviceProviderAccess.delete(c,Uri.parse(message.uri),null,null)
        DeviceMessageStore(c).use{store->val operations=store.operations().filter{it.optString("provider_uri")==message.uri};operations.forEach{store.removeOperation(it.getString("id"))}
            val retained=store.operations().map{it.optString("attachment")}.toSet()
            operations.forEach{op->listOf(op.optString("attachment"),DeviceMms.file(c,op.getString("id")).absolutePath).filter{it.isNotBlank()&&it !in retained}.forEach{path->val file=java.io.File(path);if(file.canonicalPath.startsWith(java.io.File(c.filesDir,"device-mms").canonicalPath+java.io.File.separator))file.delete()}}
        }
    }
}
