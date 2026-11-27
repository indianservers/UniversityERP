package app.bestschool.sms
import android.app.Activity
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import android.view.Gravity
import android.widget.*
import org.json.JSONObject

/** Server profile only; never reads local branding overrides. */
data class SchoolBrand(val name: String, val tagline: String, val logo: String) {
    val initials: String get() = name.split(Regex("\\s+")).take(2).mapNotNull { it.firstOrNull()?.uppercaseChar() }.joinToString("")
    fun mount(activity: Activity, parent: LinearLayout) {
        val row = LinearLayout(activity).apply { gravity = Gravity.CENTER_VERTICAL; setPadding(0, MobileUi.dp(activity, 8), 0, MobileUi.dp(activity, 12)) }
        val key = java.security.MessageDigest.getInstance("SHA-256").digest(logo.toByteArray()).joinToString("") { "%02x".format(it) }
        val bitmap = bitmaps.get(key) ?: runCatching {
            val bytes = Base64.decode(logo.substringAfter("base64,", logo), Base64.DEFAULT)
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            val options = BitmapFactory.Options().apply { while (bounds.outWidth / inSampleSize > 256 || bounds.outHeight / inSampleSize > 256) inSampleSize *= 2 }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        }.getOrNull()?.also { bitmaps.put(key,it) }
        val mark = if (bitmap != null) ImageView(activity).apply { setImageBitmap(bitmap); scaleType = ImageView.ScaleType.FIT_CENTER; contentDescription = "$name logo" }
            else TextView(activity).apply { text = initials; textSize = 22f; gravity = Gravity.CENTER; setTextColor(HomeDashboard.BLUE) }
        row.addView(mark, LinearLayout.LayoutParams(MobileUi.dp(activity, 52), MobileUi.dp(activity, 52)))
        val copy = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL; setPadding(MobileUi.dp(activity, 12), 0, 0, 0) }
        MobileUi.text(activity, copy, name, 22f, true)
        if (tagline.isNotBlank()) MobileUi.text(activity, copy, tagline, 13f)
        row.addView(copy, LinearLayout.LayoutParams(0, -2, 1f)); parent.addView(row)
    }
    companion object {
        private val bitmaps by lazy { object : android.util.LruCache<String,Bitmap>(2 * 1024 * 1024) {
            override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount
        } }
        fun from(profile: JSONObject) = SchoolBrand(profile.optString("school_name").trim().ifBlank { "School" }, profile.optString("sub_line").trim(), profile.optString("logo_base64").trim())
    }
}
