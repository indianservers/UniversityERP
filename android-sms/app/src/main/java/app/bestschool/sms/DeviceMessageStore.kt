package app.bestschool.sms

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteOpenHelper
import android.database.sqlite.SQLiteDatabase
import org.json.JSONObject

/** Credential-encrypted private storage. Device conversations never enter ERP APIs. */
class DeviceMessageStore(c: Context) : SQLiteOpenHelper(c.applicationContext,"device-messages.db",null,2) {
    private val events=c.applicationContext.getSharedPreferences("device_queue_events",0)
    private fun changed(){events.edit().putLong("changed",System.nanoTime()).apply()}
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE operations (id TEXT PRIMARY KEY, payload TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL)")
        db.execSQL("CREATE INDEX operation_state ON operations(state,created)")
        db.execSQL("CREATE TABLE authorizations (id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, scope TEXT NOT NULL)")
        db.execSQL("CREATE TABLE pending_bridge (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
        db.execSQL("CREATE TABLE receipts (id TEXT PRIMARY KEY)")
        db.execSQL("CREATE TABLE bindings (id TEXT PRIMARY KEY, bridge_key TEXT NOT NULL)")
    }
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {if(oldVersion<2){db.execSQL("CREATE TABLE bindings (id TEXT PRIMARY KEY, bridge_key TEXT NOT NULL)");db.rawQuery("SELECT id,payload FROM operations",null).use{cursor->while(cursor.moveToNext()){val op=JSONObject(cursor.getString(1));if(op.optString("bridge_key").isNotBlank())db.insertWithOnConflict("bindings",null,ContentValues().apply{put("id",cursor.getString(0));put("bridge_key",op.getString("bridge_key"))},SQLiteDatabase.CONFLICT_IGNORE)}}}}
    @Synchronized fun bind(id:String,key:String):Boolean {writableDatabase.insertWithOnConflict("bindings",null,ContentValues().apply{put("id",id);put("bridge_key",key)},SQLiteDatabase.CONFLICT_IGNORE);return readableDatabase.rawQuery("SELECT bridge_key FROM bindings WHERE id=?",arrayOf(id)).use{it.moveToFirst()&&it.getString(0)==key}}
    @Synchronized fun binding(id:String):String?=readableDatabase.rawQuery("SELECT bridge_key FROM bindings WHERE id=?",arrayOf(id)).use{if(it.moveToFirst())it.getString(0)else null}
    @Synchronized fun removeOperation(id:String){writableDatabase.delete("operations","id=?",arrayOf(id));changed()}
    @Synchronized fun get(id:String):JSONObject? = readableDatabase.rawQuery("SELECT payload FROM operations WHERE id=?",arrayOf(id)).use { if(it.moveToFirst())JSONObject(it.getString(0))else null }
    @Synchronized fun operations():List<JSONObject> = readableDatabase.rawQuery("SELECT payload FROM operations ORDER BY created DESC",null).use { c -> buildList { while(c.moveToNext())add(JSONObject(c.getString(0))) } }
    @Synchronized fun inStates(vararg states:String):List<JSONObject> {
        require(states.isNotEmpty())
        return readableDatabase.rawQuery("SELECT payload FROM operations WHERE state IN ("+states.joinToString(","){"?"}+") ORDER BY created ASC",states).use{c->buildList{while(c.moveToNext())add(JSONObject(c.getString(0)))}}
    }
    @Synchronized fun nextQueued():JSONObject? = readableDatabase.rawQuery("SELECT payload FROM operations WHERE state='queued' ORDER BY created ASC LIMIT 1",null).use{if(it.moveToFirst())JSONObject(it.getString(0))else null}
    @Synchronized fun page(offset:Int,limit:Int=50):List<JSONObject> = readableDatabase.rawQuery("SELECT payload FROM operations ORDER BY created DESC LIMIT ? OFFSET ?",arrayOf(limit.toString(),offset.coerceAtLeast(0).toString())).use{c->buildList{while(c.moveToNext())add(JSONObject(c.getString(0)))}}
    @Synchronized fun put(op:JSONObject) {
        writableDatabase.insertWithOnConflict("operations",null,ContentValues().apply {put("id",op.getString("id"));put("payload",op.toString());put("state",op.getString("state"));put("created",op.getLong("created"))},SQLiteDatabase.CONFLICT_REPLACE)
        changed()
    }
    @Synchronized fun enqueue(op:JSONObject):Boolean {
        val inserted=writableDatabase.insertWithOnConflict("operations",null,ContentValues().apply {put("id",op.getString("id"));put("payload",op.toString());put("state",op.getString("state"));put("created",op.getLong("created"))},SQLiteDatabase.CONFLICT_IGNORE)!=-1L
        if(inserted)changed();return inserted
    }
    @Synchronized fun authorize(id:String,phone:String,body:String,scope:String) {
        val fingerprint=DeviceQueueRules.fingerprint(phone,body)
        readableDatabase.rawQuery("SELECT fingerprint,scope FROM authorizations WHERE id=?",arrayOf(id)).use { if(it.moveToFirst()){check(it.getString(0)==fingerprint&&it.getString(1)==scope){"The reviewed message changed; review it again."};return} }
        writableDatabase.insertOrThrow("authorizations",null,ContentValues().apply{put("id",id);put("fingerprint",fingerprint);put("scope",scope)})
    }
    @Synchronized fun authorized(id:String,phone:String,body:String,scope:String):Boolean = readableDatabase.rawQuery("SELECT fingerprint,scope FROM authorizations WHERE id=?",arrayOf(id)).use { it.moveToFirst()&&DeviceApprovalRules.matches(it.getString(0),it.getString(1),phone,body,scope) }
    @Synchronized fun authorizationScope(id:String):String? = readableDatabase.rawQuery("SELECT scope FROM authorizations WHERE id=?",arrayOf(id)).use { if(it.moveToFirst())it.getString(0)else null }
    @Synchronized fun suspendInstitution(){inStates("queued","sending").filter{it.optString("bridge_key").isNotBlank()}.forEach{val next=DeviceQueueRules.suspend(it.optString("state"));if(next!=it.optString("state"))put(it.put("state",next).put("error","Sign in to the original institution and review before resuming."))}}
    @Synchronized fun stage(id:String,message:JSONObject){writableDatabase.insertWithOnConflict("pending_bridge",null,ContentValues().apply{put("id",id);put("payload",message.toString())},SQLiteDatabase.CONFLICT_REPLACE)}
    @Synchronized fun pending():List<JSONObject> = readableDatabase.rawQuery("SELECT payload FROM pending_bridge",null).use { c->buildList{while(c.moveToNext())add(JSONObject(c.getString(0)))} }
    @Synchronized fun unstage(id:String){writableDatabase.delete("pending_bridge","id=?",arrayOf(id))}
    @Synchronized fun received(id:String)=readableDatabase.rawQuery("SELECT id FROM receipts WHERE id=?",arrayOf(id)).use{it.moveToFirst()}
    @Synchronized fun receipt(id:String){writableDatabase.insertWithOnConflict("receipts",null,ContentValues().apply{put("id",id)},SQLiteDatabase.CONFLICT_IGNORE)}
    @Synchronized fun recover() { inStates("sending","downloading").filter{it.optString("owner")!=DeviceProcess.id}.forEach{val next=DeviceQueueRules.recover(it.optString("state"));put(it.put("state",next).put("error","Transfer was interrupted. Check the conversation before a manual retry; an outgoing message may already have been sent."))} }
    @Synchronized fun suspend() { inStates("queued","sending").forEach { val state=DeviceQueueRules.suspend(it.optString("state"));if(state!=it.optString("state"))put(it.put("state",state).put("error","Default SMS role or permission was removed. Review before resuming.")) } }
}
