package app.bestschool.sms

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri

/** Re-check the role at each telephony-provider boundary, not just when a screen opens. */
object DeviceProviderAccess {
    fun query(c:Context,uri:Uri,columns:Array<String>?,where:String?,args:Array<String>?,sort:String?):Cursor? {
        check(DefaultSmsAccess.canRead(c)){"Default SMS role or read permission changed"}
        return c.contentResolver.query(uri,columns,where,args,sort)
    }
    fun insert(c:Context,uri:Uri,values:ContentValues):Uri? {DefaultSmsAccess.requireRole(c);return c.contentResolver.insert(uri,values)}
    fun update(c:Context,uri:Uri,values:ContentValues,where:String?,args:Array<String>?):Int {DefaultSmsAccess.requireRole(c);return c.contentResolver.update(uri,values,where,args)}
    fun delete(c:Context,uri:Uri,where:String?,args:Array<String>?):Int {DefaultSmsAccess.requireRole(c);return c.contentResolver.delete(uri,where,args)}
    fun output(c:Context,uri:Uri):java.io.OutputStream? {DefaultSmsAccess.requireRole(c);return c.contentResolver.openOutputStream(uri)}
}
