package app.bestschool.sms

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.widget.*

object MobileUi {
    const val NAVY = 0xFF09133F.toInt()
    const val GREEN = 0xFF0755F4.toInt()
    const val MUTED = 0xFF526274.toInt()
    fun dp(activity: Activity, value: Int) = (value * activity.resources.displayMetrics.density).toInt()
    fun panel(activity: Activity, parent: LinearLayout): LinearLayout = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL; setPadding(dp(activity, 16), dp(activity, 12), dp(activity, 16), dp(activity, 12))
        background = GradientDrawable().apply { setColor(Color.WHITE); cornerRadius = dp(activity, 18).toFloat(); setStroke(dp(activity, 1), 0xFFE8E0DC.toInt()) }
        parent.addView(this, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(activity, 12) })
    }
    fun text(activity: Activity, parent: LinearLayout, value: String, size: Float = 16f, bold: Boolean = false): TextView = TextView(activity).also {
        it.text = value; it.textSize = size; it.setTextColor(if (bold) NAVY else MUTED); it.setPadding(0, dp(activity, 6), 0, dp(activity, 6))
        if (bold) it.setTypeface(null, Typeface.BOLD)
        parent.addView(it)
    }
    fun button(activity: Activity, parent: LinearLayout, title: String, primary: Boolean = false, action: () -> Unit): Button = Button(activity).also {
        it.text = title; it.isAllCaps = false; it.textSize = 15f; it.minHeight = dp(activity, 48); it.contentDescription = title
        it.setTextColor(if (primary) Color.WHITE else NAVY)
        it.backgroundTintList = null
        it.background = GradientDrawable().apply { setColor(if (primary) GREEN else Color.WHITE); cornerRadius = dp(activity, 14).toFloat(); setStroke(dp(activity, 1), if (primary) GREEN else 0xFFD9DCE5.toInt()) }
        it.elevation = 0f
        parent.addView(it, LinearLayout.LayoutParams(-1, -2)); it.setOnClickListener { action() }
    }
    fun input(activity: Activity, parent: LinearLayout, hint: String, value: String = ""): EditText = EditText(activity).also {
        it.hint = hint; it.contentDescription = hint; it.textSize = 16f; it.minHeight = dp(activity, 52); it.setText(value); parent.addView(it)
    }
    fun watch(field: EditText, action: (String) -> Unit) { field.addTextChangedListener(object : TextWatcher {
        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
        override fun afterTextChanged(s: Editable?) { action(s.toString()) }
        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
    }) }
    fun chips(activity: Activity, parent: LinearLayout, values: List<String>, selected: Set<String> = emptySet(), action: (String) -> Unit) {
        val horizontal = HorizontalScrollView(activity).apply { isHorizontalScrollBarEnabled = false }
        val row = LinearLayout(activity); horizontal.addView(row); parent.addView(horizontal)
        values.forEach { value -> Button(activity).also { chip ->
            chip.text = value; chip.isAllCaps = false; chip.minHeight = dp(activity, 48); chip.textSize = 14f
            chip.setTextColor(if (value in selected) Color.WHITE else NAVY)
            chip.backgroundTintList = null
            chip.background = GradientDrawable().apply { setColor(if (value in selected) GREEN else Color.WHITE); cornerRadius = dp(activity, 24).toFloat(); setStroke(dp(activity, 1), if (value in selected) GREEN else 0xFFDED9DF.toInt()) }
            chip.elevation = 0f; chip.setPadding(dp(activity, 15), dp(activity, 5), dp(activity, 15), dp(activity, 5))
            chip.contentDescription = value + if (value in selected) ", selected" else ""
            row.addView(chip, LinearLayout.LayoutParams(-2, -2).apply { marginEnd = dp(activity, 5) }); chip.setOnClickListener { action(value) }
        } }
    }
    fun money(value: Double): String = "₹" + java.text.NumberFormat.getNumberInstance(java.util.Locale.forLanguageTag("en-IN")).apply { maximumFractionDigits = 2 }.format(value)
    fun empty(activity: Activity, parent: LinearLayout, title: String, detail: String, actionTitle: String, action: () -> Unit) {
        val card = panel(activity, parent); text(activity, card, title, 19f, true); text(activity, card, detail); button(activity, card, actionTitle, action = action)
    }
    fun status(raw: String): String = when (raw) {
        "waiting_device" -> "Waiting for phone"
        "dispatched" -> "Preparing on phone"
        "accepted" -> "Accepted by phone"
        "sent" -> "Sent • delivery not confirmed"
        "delivered" -> "Delivered"
        "no_device" -> "Phone not paired"
        "no_mobile_number" -> "Missing mobile number"
        "invalid_number" -> "Invalid mobile number"
        else -> raw.replace('_', ' ').replaceFirstChar { it.uppercase() }
    }
}
