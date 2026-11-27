package app.bestschool.sms

import android.app.Activity
import android.app.Dialog
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.view.*
import android.widget.*
import org.json.JSONObject

/** Native review surfaces; only decorative artwork is sampled from the supplied references. */
class ComposerUi(val activity: Activity) {
    val ui = ReferenceUi(activity)
    fun d(value: Int) = ui.d(value)
    fun column() = ui.column()
    fun row() = ui.row()
    fun text(parent: LinearLayout, value: String, size: Float = 14f, bold: Boolean = false, color: Int = ReferenceUi.INK) = ui.text(parent, value, size, bold, color)
    fun gap(parent: LinearLayout, value: Int = 8) = ui.gap(parent, value)
    fun card(parent: LinearLayout, color: Int = Color.WHITE) = ui.card(parent, color)
    fun button(parent: LinearLayout, value: String, primary: Boolean = true, action: () -> Unit) = ui.button(parent, value, primary, action)
    fun icon(parent: LinearLayout, description: String, resource: Int, action: () -> Unit): ImageButton = ImageButton(activity).apply {
        contentDescription = description; setImageResource(resource); scaleType = ImageView.ScaleType.FIT_CENTER
        setPadding(d(10), d(10), d(10), d(10)); background = ui.shape(0xFFF1F4FA.toInt(), 12, android.graphics.Color.TRANSPARENT)
        imageTintList = android.content.res.ColorStateList.valueOf(ReferenceUi.BLUE)
        parent.addView(this, LinearLayout.LayoutParams(d(48), d(48)).apply { marginStart = d(4) }); setOnClickListener { action() }
    }
    fun input(parent: LinearLayout, hint: String, value: String = "", multiline: Boolean = false) = ui.input(parent, hint, value, multiline).apply { inputType = inputType or android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS }
    fun art(id: Int, rect: IntArray, width: Int, height: Int): ImageView = ImageView(activity).apply {
        val key = "$id/${rect.joinToString()}"
        var bitmap = artwork.get(key)
        if (bitmap == null) {
            bitmap = runCatching { activity.assets.open("review-reference/${id.toString().padStart(2, '0')}.png").use { stream ->
                @Suppress("DEPRECATION") val decoder = BitmapRegionDecoder.newInstance(stream, false) ?: error("Missing image decoder")
                try { decoder.decodeRegion(Rect(rect[0], rect[1], rect[2], rect[3]), BitmapFactory.Options()) } finally { decoder.recycle() }
            } }.getOrNull()
            if (bitmap != null) artwork.put(key, bitmap)
        }
        setImageBitmap(bitmap); scaleType = ImageView.ScaleType.FIT_CENTER
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        layoutParams = LinearLayout.LayoutParams(d(width), d(height))
    }
    fun intro(parent: LinearLayout, title: String, subtitle: String, id: Int, rect: IntArray) {
        val line = row(); val copy = column()
        text(copy, title, 22f, true); gap(copy, 4); text(copy, subtitle, 12f, false, ReferenceUi.MUTED)
        line.addView(copy, LinearLayout.LayoutParams(0, -2, 1f))
        line.addView(art(id, rect, 84, 69)); parent.addView(line); gap(parent, 12)
    }
    fun badge(parent: LinearLayout, title: String, color: Int = ReferenceUi.MINT, foreground: Int = 0xFF08774A.toInt()): TextView =
        text(parent, title, 12f, true, foreground).apply { setPadding(d(10), d(7), d(10), d(7)); background = ui.shape(color, 16, color); layoutParams = LinearLayout.LayoutParams(-2, -2).apply { topMargin = d(4); bottomMargin = d(4) } }
    fun avatar(parent: LinearLayout, name: String, size: Int = 39) {
        parent.addView(ui.avatar(name.trim().split(Regex("\\s+")).take(2).mapNotNull { it.firstOrNull() }.joinToString("").uppercase()), LinearLayout.LayoutParams(d(size), d(size)))
    }
    fun identity(parent: LinearLayout, item: JSONObject, discreet: Boolean = false) {
        val line = row(); val name = item.optString("Stud_Name", item.optString("recipient_name", "Recipient"))
        avatar(line, if (discreet) "?" else name); val copy = column()
        text(copy, if (discreet) "Recipient hidden" else name, 15f, true)
        text(copy, listOf(item.optString("Course"), item.optString("Section"), item.optString("AdmnNo", item.optString("Stud_ID"))).filter { it.isNotBlank() }.joinToString(" · "), 11f, false, ReferenceUi.MUTED)
        line.addView(copy, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = d(10) }); parent.addView(line)
    }
    fun bubble(parent: LinearLayout, body: String, green: Boolean = false): TextView = text(parent, body, 13f).apply {
        setPadding(d(12), d(10), d(12), d(10)); background = ui.shape(if (green) 0xFFE5F8E8.toInt() else 0xFFEAF2FF.toInt(), 15, Color.TRANSPARENT)
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = d(8) }
    }
    fun pair(parent: LinearLayout, left: String, right: String, onLeft: () -> Unit, onRight: () -> Unit) {
        val line = row(); val first = column(); val second = column()
        button(first, left, false, onLeft); button(second, right, true, onRight)
        line.addView(first, LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = d(4) })
        line.addView(second, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = d(4) }); parent.addView(line)
    }
    fun brand(parent: LinearLayout, school: String) {
        val line = row(); line.addView(ui.art(1, 31, 69, 128, 141, 35, 30)); val copy = column()
        text(copy, school, 19f, true); text(copy, "School & College Management", 9f, false, ReferenceUi.MUTED)
        line.addView(copy, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = d(7) }); parent.addView(line); gap(parent, 12)
    }
    fun steps(parent: LinearLayout, selected: Int, change: (Int) -> Unit) {
        val line = row()
        listOf("Recipients", "Message", "Review").forEachIndexed { index, name ->
            val box = column().apply { gravity = Gravity.CENTER; minimumHeight = d(52); isFocusable = true; contentDescription = "${index + 1} $name" + if (index == selected) ", current step" else ""; setOnClickListener { change(index) } }
            val circle = text(box, if (index < selected) "✓" else "${index + 1}", 14f, true, if (index <= selected) Color.WHITE else ReferenceUi.MUTED)
            circle.gravity = Gravity.CENTER; circle.background = ui.shape(if (index < selected) 0xFF159963.toInt() else if (index == selected) ReferenceUi.BLUE else Color.WHITE, 30)
            circle.layoutParams = LinearLayout.LayoutParams(d(27), d(27))
            text(box, name, 11f, index == selected, if (index == selected) ReferenceUi.BLUE else ReferenceUi.MUTED).gravity = Gravity.CENTER
            line.addView(box, LinearLayout.LayoutParams(0, -2, 1f))
            if (index < 2) line.addView(View(activity).apply { setBackgroundColor(if (index < selected) 0xFF159963.toInt() else 0xFFD5D9E1.toInt()) }, LinearLayout.LayoutParams(d(22), d(1)))
        }
        parent.addView(line); gap(parent, 9)
    }
    class Sheet(val dialog: Dialog, val content: LinearLayout, val footer: LinearLayout) { fun close() = dialog.dismiss() }
    fun sheet(title: String, subtitle: String, id: Int, rect: IntArray, height: Float = .86f): Sheet {
        val popup=PopupSurface(activity,height.coerceAtLeast(.75f));popup.heading(title,subtitle,art(id,rect,58,52))
        popup.show();return Sheet(popup.dialog,popup.content,popup.footer)
    }
    companion object {
        fun contactNumber(raw: String): String = raw.trim().ifBlank { "Missing contact" }
        private val artwork = object : android.util.LruCache<String, Bitmap>(8 * 1024 * 1024) { override fun sizeOf(key: String, value: Bitmap) = value.byteCount }
    }
}
