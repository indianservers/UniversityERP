package app.bestschool.sms

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

/** Private app storage, separated by authenticated server, school and account. */
class MobileCache(context: Context) : SQLiteOpenHelper(context, "school-cache.db", null, 1) {
    data class Entry(val payload: JSONObject, val etag: String, val checked: Long)
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE resources (scope TEXT NOT NULL, resource TEXT NOT NULL, etag TEXT NOT NULL, checked INTEGER NOT NULL, PRIMARY KEY(scope,resource))")
        db.execSQL("CREATE TABLE chunks (scope TEXT NOT NULL, resource TEXT NOT NULL, part INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope,resource,part))")
        db.execSQL("CREATE TABLE students (scope TEXT NOT NULL, id TEXT NOT NULL, course TEXT NOT NULL, section TEXT NOT NULL, admission TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope,id))")
        db.execSQL("CREATE INDEX student_class ON students(scope,course,section)")
    }
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    @Synchronized fun read(scope: String, resource: String): Entry? {
        val db = readableDatabase
        val metadata = db.rawQuery("SELECT etag,checked FROM resources WHERE scope=? AND resource=?", arrayOf(scope,resource)).use { cursor ->
            if (!cursor.moveToFirst()) return null
            cursor.getString(0) to cursor.getLong(1)
        }
        if (resource == "students") return Entry(JSONObject(), metadata.first, metadata.second)
        // Chunking keeps large base64 images below Android's CursorWindow row limit.
        val raw = StringBuilder()
        db.rawQuery("SELECT payload FROM chunks WHERE scope=? AND resource=? ORDER BY part", arrayOf(scope,resource)).use { cursor -> while(cursor.moveToNext()) raw.append(cursor.getString(0)) }
        return Entry(JSONObject(raw.toString()), metadata.first, metadata.second)
    }
    @Synchronized fun write(scope: String, resource: String, payload: JSONObject, etag: String, now: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            if (resource == "students") {
                val rows = payload.getJSONArray("data")
                require(payload.getInt("total_count") == rows.length()) { "Incomplete student download; keeping the previous roster" }
                db.delete("students", "scope=?", arrayOf(scope))
                repeat(rows.length()) { i ->
                    val row = rows.getJSONObject(i)
                    require(row.optString("Stud_ID").isNotBlank()) { "Student download contains a missing ID" }
                    val values = ContentValues().apply {
                        put("scope",scope);put("id",row.optString("Stud_ID"));put("course",row.optString("Course"));put("section",row.optString("Section"));put("admission",row.optString("AdmnNo"));put("payload",row.toString())
                    }
                    check(db.insertOrThrow("students", null, values) != -1L)
                }
            } else {
                db.delete("chunks", "scope=? AND resource=?", arrayOf(scope,resource))
                payload.toString().chunked(64 * 1024).forEachIndexed { part, text ->
                    db.insertOrThrow("chunks",null,ContentValues().apply { put("scope",scope);put("resource",resource);put("part",part);put("payload",text) })
                }
            }
            db.insertWithOnConflict("resources",null,ContentValues().apply {put("scope",scope);put("resource",resource);put("etag",etag);put("checked",now)},SQLiteDatabase.CONFLICT_REPLACE)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }
    @Synchronized fun checked(scope: String, resource: String, now: Long) {
        writableDatabase.update("resources", ContentValues().apply { put("checked",now) }, "scope=? AND resource=?",arrayOf(scope,resource))
    }
    @Synchronized fun roster(scope: String, filters: JSONObject): JSONObject {
        val where = mutableListOf("scope=?"); val args = mutableListOf(scope)
        for ((field,column) in mapOf("Course" to "course", "Section" to "section", "Stud_ID" to "id", "AdmnNo" to "admission")) {
            val value = filters.optString(field).trim()
            if (value.isNotBlank()) { where.add("$column=?"); args.add(value) }
        }
        val rows = JSONArray()
        readableDatabase.rawQuery("SELECT payload FROM students WHERE ${where.joinToString(" AND ")} ORDER BY id",args.toTypedArray()).use { cursor -> while(cursor.moveToNext()) rows.put(JSONObject(cursor.getString(0))) }
        require(rows.length() <= 10000) { "Select a class or section with no more than 10,000 students" }
        return JSONObject().put("status","success").put("total_count",rows.length()).put("data",rows)
    }
    @Synchronized fun invalidateLive(scope: String) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("resources","scope=? AND resource LIKE 'live:%'",arrayOf(scope))
            db.delete("chunks","scope=? AND resource LIKE 'live:%'",arrayOf(scope))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }
    fun lastChecked(scope: String): Long = readableDatabase.rawQuery("SELECT MIN(checked),COUNT(*) FROM resources WHERE scope=? AND resource IN ('bootstrap','groups','profile','students')",arrayOf(scope)).use { if(it.moveToFirst() && it.getInt(1) == CachePolicy.resources.size) it.getLong(0) else 0L }
}

object CachePolicy {
    val resources = listOf("bootstrap", "groups", "profile", "students")
    const val intervalMs = 5 * 60 * 1000L
    fun due(last: Long, now: Long) = last == 0L || now < last || now - last >= intervalMs
    fun supportsRoster(filters: JSONObject) = filters.keys().asSequence().all { it in setOf("Course","Section","Stud_ID","AdmnNo") || filters.optString(it).isBlank() }
    fun scope(server: String, school: String, account: String) = JSONArray().put(server).put(school).put(account).toString()
}
