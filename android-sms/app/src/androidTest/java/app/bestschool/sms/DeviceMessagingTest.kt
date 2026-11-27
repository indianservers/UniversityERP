package app.bestschool.sms

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import android.os.Build
import android.net.Uri
import com.google.android.mms.pdu_alt.*
import org.json.JSONObject
import org.junit.*
import org.junit.Assert.*
import org.junit.runner.RunWith

/** No network, carrier sending or real contacts. Run only on the isolated emulator. */
@RunWith(AndroidJUnit4::class)
class DeviceMessagingTest {
    private val context get()=InstrumentationRegistry.getInstrumentation().targetContext
    @Before fun emulatorOnly(){Assume.assumeTrue(Build.HARDWARE.contains("ranchu")||Build.HARDWARE.contains("goldfish"));Assume.assumeTrue(DefaultSmsAccess.allowed(context))}
    private fun id()="test-"+java.util.UUID.randomUUID()
    private fun operation(id:String,state:String="queued")=JSONObject().put("id",id).put("created",System.currentTimeMillis()).put("state",state).put("phone","+15555550123").put("body","BestSchool instrumentation test").put("owner","previous-process")
    @Test fun stableOperationSurvivesDatabaseReopenWithoutDuplicates(){
        val id=id()
        try {DeviceMessageStore(context).use{assertTrue(it.enqueue(operation(id)));assertFalse(it.enqueue(operation(id)))}
            DeviceMessageStore(context).use{assertEquals("queued",it.get(id)!!.getString("state"));assertEquals(1,it.operations().count{x->x.getString("id")==id})}
        }finally{DeviceMessageStore(context).use{it.removeOperation(id)}}
    }
    @Test fun restartMarksOnlyInterruptedHandoffsUnknown(){val id=id();try{DeviceMessageStore(context).use{it.enqueue(operation(id,"sending"));it.recover();assertEquals("unknown",it.get(id)!!.getString("state"));it.recover();assertEquals("unknown",it.get(id)!!.getString("state"))}}finally{DeviceMessageStore(context).use{it.removeOperation(id)}}}
    @Test fun approvalCannotBeReplayedAfterMessageDeletion(){
        val id=id();val scope="test-school/test-phone";val phone="+15555550123"
        try {DeviceMessageStore(context).use{store->store.authorize(id,phone,"Reviewed",scope);assertTrue(store.authorized(id,phone,"Reviewed",scope));assertFalse(store.authorized(id,phone,"Altered",scope));assertFalse(store.authorized(id,phone,"Reviewed","other-school"));assertTrue(store.bind(id,"original-attempt"));assertFalse(store.bind(id,"new-server-attempt"));store.enqueue(operation(id));store.removeOperation(id);assertFalse(store.bind(id,"new-server-attempt"));assertTrue(store.bind(id,"original-attempt"))}}
        finally{DeviceMessageStore(context).use{store->store.removeOperation(id);store.writableDatabase.delete("authorizations","id=?",arrayOf(id));store.writableDatabase.delete("bindings","id=?",arrayOf(id))}}
    }
    @Test fun mmsCodecPreservesTeluguAndBinaryAttachment(){
        val text="BestSchool పరీక్ష సందేశం";val binary=byteArrayOf(1,2,3,4,5)
        val body=PduBody().apply{addPart(PduPart().apply{contentType="text/plain".toByteArray();charset=106;contentLocation="text.txt".toByteArray();data=text.toByteArray()});addPart(PduPart().apply{contentType="image/png".toByteArray();contentLocation="image.png".toByteArray();data=binary})}
        val req=SendReq().apply{to=arrayOf(EncodedStringValue("+15555550123"));from=EncodedStringValue("insert-address-token");date=System.currentTimeMillis()/1000;this.body=body}
        val encoded=PduComposer(context,req).make();assertNotNull(encoded)
        val decoded=PduParser(encoded,true).parse() as SendReq
        assertEquals(2,decoded.body.partsNum);assertEquals(text,decoded.body.getPart(0).data.toString(Charsets.UTF_8));assertArrayEquals(binary,decoded.body.getPart(1).data)
    }
    @Test fun receivedMmsPersistsInProviderWithReadableAttachment(){
        val text="BestSchool local MMS provider test";val binary=byteArrayOf(11,22,33)
        val pdu=RetrieveConf().apply{from=EncodedStringValue("+15555550123");addTo(EncodedStringValue("+15555550124"));mmsVersion=18;date=System.currentTimeMillis()/1000;retrieveStatus=128;body=PduBody().apply{addPart(PduPart().apply{contentType="text/plain".toByteArray();charset=106;data=text.toByteArray()});addPart(PduPart().apply{contentType="image/png".toByteArray();data=binary})}}
        var uri:String?=null
        try {uri=DeviceMms.persist(context,pdu,1,1,null);val found=DeviceSmsProvider.messages(context).single{it.uri==uri};assertEquals(text,found.body);assertTrue(found.incoming);assertEquals(1,found.attachments.size);assertArrayEquals(binary,context.contentResolver.openInputStream(found.attachments.single().first)!!.use{it.readBytes()})}
        finally{uri?.let{context.contentResolver.delete(Uri.parse(it),null,null)}}
    }
    @Test fun outgoingProviderRowIsWrittenOnceAndUpdatedInPlace(){
        val id=id();val op=operation(id).put("sim",1).put("kind","sms")
        var uri:String?=null
        try {uri=DeviceSmsProvider.outgoing(context,op);op.put("provider_uri",uri);assertEquals(uri,DeviceSmsProvider.outgoing(context,op));DeviceSmsProvider.update(context,op.put("state","failed"));assertEquals(1,DeviceSmsProvider.messages(context).count{it.uri==uri});assertEquals("Failed",DeviceSmsProvider.messages(context).single{it.uri==uri}.status)}
        finally{uri?.let{context.contentResolver.delete(Uri.parse(it),null,null)}}
    }
}
