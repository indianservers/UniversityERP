package app.bestschool.sms

import android.app.Activity
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.*
import org.json.JSONObject

/** Native, responsive dashboard. All numbers are provided by the school API. */
class HomeDashboard(private val activity: Activity, private val host: LinearLayout, identity: SchoolBrand, schoolCode: String, year: String, user: String, autoRefresh: Boolean, cacheSummary: String, private val action: (String) -> Unit) {
    companion object {
        const val CREAM = 0xFFFFF9F5.toInt()
        const val BLUE = 0xFF0064F5.toInt()
        const val INK = 0xFF061F49.toInt()
        const val SLATE = 0xFF435570.toInt()
        private var iconAtlas: Bitmap? = null
        private var schoolArtwork: Bitmap? = null
        private fun dp(a: Activity, n: Int) = MobileUi.dp(a, n)
        fun moduleIcon(a:Activity,index:Int,size:Int):View=ImageView(a).apply{
            val atlas=iconAtlas?:a.assets.open("home-icons.png").use{BitmapFactory.decodeStream(it)}.also{iconAtlas=it}
            val w=atlas.width/4;val h=atlas.height/3;val i=index.coerceIn(0,11);setImageBitmap(Bitmap.createBitmap(atlas,(i%4)*w,(i/4)*h,w,h));scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO;layoutParams=LinearLayout.LayoutParams(dp(a,size),dp(a,size))
        }
        fun navigation(a: Activity, active: String, click: (String) -> Unit): View {
            val nav = LinearLayout(a).apply { gravity = Gravity.CENTER; setPadding(dp(a, 8), dp(a, 5), dp(a, 8), dp(a, 5)); background = GradientDrawable().apply { setColor(Color.WHITE); cornerRadii = floatArrayOf(28f,28f,28f,28f,0f,0f,0f,0f) }; elevation = dp(a, 8).toFloat() }
            listOf("Home", "Contacts", "Compose", "History", "More").forEachIndexed { i, key ->
                val selected = key == active || key == "More" && active == "Settings"
                val solid = selected
                val foreground = if (solid) Color.WHITE else if (selected) BLUE else SLATE
                val tile = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; minimumHeight = dp(a, 62); isClickable = true; isFocusable = true; contentDescription = key + if(selected) ", current tab" else ""; setOnClickListener { click(key) }; background = GradientDrawable().apply { setColor(if(solid) BLUE else Color.WHITE); cornerRadius = dp(a, 18).toFloat() } }
                tile.addView(LineIcon(a, i, foreground), LinearLayout.LayoutParams(dp(a, 28), dp(a, 28)))
                tile.addView(TextView(a).apply { text = when(key) { "History" -> "History"; "More" -> "More"; else -> key }; textSize = 10f; gravity = Gravity.CENTER; setTextColor(foreground) }, LinearLayout.LayoutParams(-1, -2))
                nav.addView(tile, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(a, 2); marginEnd = dp(a, 2) })
            }; return nav
        }
    }
    private fun d(n: Int) = dp(activity, n)
    private val atlas by lazy { iconAtlas ?: runCatching { activity.assets.open("home-icons.png").use { BitmapFactory.decodeStream(it) } }.getOrNull()?.also { iconAtlas=it } }
    private fun shape(color: Int, radius: Int = 20, stroke: Int? = null) = GradientDrawable().apply { setColor(color); cornerRadius = d(radius).toFloat(); if(stroke != null) setStroke(d(1), stroke) }
    private fun text(value: String, size: Float = 14f, bold: Boolean = false, color: Int = INK) = TextView(activity).apply { text = value; textSize = size; setTextColor(color); if(bold) typeface = Typeface.create("sans-serif", Typeface.BOLD); includeFontPadding = false }
    private fun vertical() = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
    private fun row() = LinearLayout(activity).apply { gravity = Gravity.CENTER_VERTICAL }
    private fun gap(n: Int) { host.addView(View(activity), LinearLayout.LayoutParams(1,d(n))) }
    private fun icon(index:Int,size:Int):View=moduleIcon(activity,index,size)
    private fun card(parent: LinearLayout, weight: Float = 0f): LinearLayout = vertical().apply {
        setPadding(d(12),d(12),d(12),d(12)); background = shape(Color.WHITE,20,0xFFF0E7E1.toInt()); elevation = d(2).toFloat()
        parent.addView(this, if(weight>0) LinearLayout.LayoutParams(0,-2,weight).apply { marginEnd=d(4); marginStart=d(4) } else LinearLayout.LayoutParams(-1,-2))
    }
    val brandHost = vertical()
    val cacheStatus: TextView
    private val heroNumber: TextView
    private val heroLabel: TextView
    private val heroFooter: TextView
    private val delivered: TextView
    private val pending: TextView
    private val pendingDetail: TextView
    private val status: TextView
    private val attention: TextView
    init {
        host.setPadding(d(10),d(10),d(10),d(20))
        val brand = row(); identity.mount(activity,brandHost); brand.addView(brandHost,LinearLayout.LayoutParams(0,-2,1f))
        brand.addView(LineIcon(activity,5,INK).apply { background=shape(Color.WHITE,28); contentDescription="Messages and notifications"; isClickable=true; isFocusable=true; setOnClickListener { action("messages") } },LinearLayout.LayoutParams(d(48),d(48)))
        brand.addView(text(user.take(1).uppercase(),18f,true).apply { gravity=Gravity.CENTER; background=shape(0xFFE6EEFA.toInt(),28); contentDescription="Account settings"; isClickable=true; isFocusable=true; setOnClickListener { action("settings") } },LinearLayout.LayoutParams(d(48),d(48)).apply { marginStart=d(9) });host.addView(brand);gap(9)
        if (schoolCode.isNotBlank()) host.addView(text("Institute code: $schoolCode", 12f, false, SLATE))
        val hour=java.time.LocalTime.now().hour; host.addView(text("Good ${when(hour) { in 0..11 -> "morning"; in 12..16 -> "afternoon"; else -> "evening" }}, ${user.replaceFirstChar { it.uppercase() }}",15f,false,SLATE))
        val heading=row(); heading.addView(text("Your campus, at a glance.",18f,true),LinearLayout.LayoutParams(0,-2,1f)); heading.addView(text("＋ Message",12f,true,Color.WHITE).apply { setPadding(d(12),d(10),d(12),d(10));minimumHeight=d(44);gravity=Gravity.CENTER;background=shape(BLUE,22);isClickable=true;isFocusable=true;contentDescription="Compose a new message";setOnClickListener { action("compose") } }); host.addView(heading)
        gap(9)
        val hero=FrameLayout(activity).apply { background=GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(0xFF075BB7.toInt(),0xFF00265D.toInt())).apply { cornerRadius=d(22).toFloat() }; clipToOutline=true; elevation=d(4).toFloat() }
        val art=ImageView(activity).apply { scaleType=ImageView.ScaleType.FIT_CENTER; runCatching { val image=schoolArtwork ?: activity.assets.open("home-school.png").use { BitmapFactory.decodeStream(it) }?.also { schoolArtwork=it };setImageBitmap(image) }; importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO }
        hero.addView(art,FrameLayout.LayoutParams(d(164),d(164),Gravity.END or Gravity.BOTTOM).apply { bottomMargin=d(23) })
        val heroContent=vertical().apply { setPadding(d(15),d(14),d(15),d(12)) };heroContent.addView(text("Today’s overview",18f,true,Color.WHITE));heroContent.addView(View(activity).apply { background=shape(0xFF00CEEE.toInt(),3) },LinearLayout.LayoutParams(d(30),d(3)).apply { topMargin=d(6);bottomMargin=d(8) })
        heroNumber=text("—",38f,true,Color.WHITE);heroContent.addView(heroNumber)
        heroLabel=text("Loading reminders…",12f,false,0xFFDAE9FF.toInt());heroContent.addView(heroLabel)
        heroContent.addView(text("Review before sending",10f,true,0xFFCAFFDF.toInt()).apply { setPadding(0,d(4),0,d(8)) })
        heroContent.addView(View(activity).apply { setBackgroundColor(0x5578ADDE) },LinearLayout.LayoutParams(-1,d(1)))
        heroFooter=text("Live school communication overview",11f,false,Color.WHITE).apply { setPadding(0,d(10),0,0) };heroContent.addView(heroFooter);hero.addView(heroContent);host.addView(hero,LinearLayout.LayoutParams(-1,-2));gap(9)
        val stats=row().apply { gravity=Gravity.TOP };val first=card(stats,1f);val firstTop=row();firstTop.addView(icon(11,27));firstTop.addView(text("Delivered SMS",11f,false,SLATE));first.addView(firstTop);delivered=text("—",23f,true);first.addView(delivered);first.addView(text("Carrier confirmed",10f,false,SLATE));first.minimumHeight=d(80);first.setOnClickListener { action("messages") };first.isFocusable=true;first.contentDescription="Delivered SMS. Open message history"
        val second=card(stats,1f);second.addView(text("Pending fees",11f,false,SLATE));pending=text("—",21f,true);second.addView(pending);pendingDetail=text("Loading…",11f,false,SLATE);second.addView(pendingDetail);second.minimumHeight=d(80);second.setOnClickListener { action("fees") };second.isFocusable=true;host.addView(stats);gap(9)
        val quick=row();quick.addView(text("Quick access",20f,true),LinearLayout.LayoutParams(0,-2,1f));quick.addView(text("View all  ›",12f,true,BLUE).apply { minHeight=d(48);gravity=Gravity.CENTER;setOnClickListener { action("all") };isFocusable=true });host.addView(quick)
        val entries=QuickAccess.entries.map{Triple(if(it.key=="exams")"Exams /\nTimetable"else it.title,it.icon,it.key)}
        entries.chunked(4).forEach { items -> val line=LinearLayout(activity);items.forEach { (title,image,key) -> val tile=card(line,1f);tile.setPadding(d(3),d(4),d(3),d(7));tile.gravity=Gravity.CENTER;tile.addView(icon(image,45));tile.addView(text(title,10.5f,true).apply { gravity=Gravity.CENTER;minHeight=d(25) });tile.setOnClickListener { action(key) };tile.isFocusable=true;tile.contentDescription=title.replace('\n',' ') };host.addView(line);gap(7) };gap(6)
        val communication=row().apply { setPadding(d(10),d(10),d(10),d(10));background=GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(0xFFE0F8E4.toInt(),0xFFCDEDD5.toInt())).apply { cornerRadius=d(20).toFloat() };minimumHeight=d(81);isFocusable=true;contentDescription="Communication center. SMS and WhatsApp";setOnClickListener { action("compose") } };communication.addView(icon(9,66));val commText=vertical();commText.addView(text("Communication center",15f,true));commText.addView(text("SMS & WhatsApp, in one place",11f,false,SLATE));status=text("Checking connection…",11f,true,0xFF16823A.toInt()).apply { setPadding(0,d(5),0,0) };commText.addView(status);communication.addView(commText,LinearLayout.LayoutParams(0,-2,1f));communication.addView(text("➜",22f,true,Color.WHITE).apply { gravity=Gravity.CENTER;background=shape(BLUE,24) },LinearLayout.LayoutParams(d(32),d(32)));host.addView(communication);gap(9)
        host.addView(text("Needs your attention",18f,true));gap(7);val needs=row().apply { setPadding(d(10),d(9),d(10),d(9));background=shape(Color.WHITE,16,0xFFF0E7E1.toInt());minimumHeight=d(56);isFocusable=true;setOnClickListener { action("fees") } };needs.addView(icon(10,38));val needsText=vertical();attention=text("Checking fee reminders…",14f,true);needsText.addView(attention);needsText.addView(text("Review and send to parents",11f,false,SLATE));needs.addView(needsText,LinearLayout.LayoutParams(0,-2,1f).apply { marginStart=d(10) });needs.addView(text("›",26f,false,SLATE));host.addView(needs);gap(9)
        val tools=row();listOf("Drafts" to "draft","Batch status" to "recovery","WhatsApp batch" to "whatsapp").forEach { (label,key) -> tools.addView(text(label,10f,true,BLUE).apply { gravity=Gravity.CENTER;minimumHeight=d(48);setOnClickListener { action(key) };isFocusable=true },LinearLayout.LayoutParams(0,-2,1f)) };host.addView(tools)
        cacheStatus=text(cacheSummary,11f,false,SLATE).apply { setPadding(d(4),d(6),d(4),0) };host.addView(cacheStatus)
        val refresh=row(); listOf("Refresh now" to "refresh", (if(autoRefresh) "Auto refresh: On" else "Auto refresh: Off") to "auto").forEach { (label,key) -> refresh.addView(text(label,12f,true,BLUE).apply { gravity=Gravity.CENTER;minimumHeight=d(48);isFocusable=true;isClickable=true;setOnClickListener { action(key) } },LinearLayout.LayoutParams(0,-2,1f)) };host.addView(refresh)
        host.addView(text("Live SMS Bridge",12f,true,BLUE).apply { gravity=Gravity.CENTER;minimumHeight=d(48);setOnClickListener { action("connect") };isFocusable=true })
    }
    fun update(data: JSONObject, connected: Boolean, readiness: String) {
        if (data.optBoolean("unavailable")) {
            heroLabel.text="Overview unavailable";heroFooter.text="Open History to check your messages";pendingDetail.text="Unavailable";status.text="Connection unavailable";attention.text="Open History for delivery follow-up";return
        }
        val count=data.optInt("pending_students");val summary=data.optJSONObject("summary")?:JSONObject()
        heroNumber.text=count.toString();heroLabel.text="Fee reminders ready";heroFooter.text="${summary.optInt("delivered")} SMS delivered  •  ${summary.optInt("failed")} need review"
        delivered.text=summary.optInt("delivered").toString();pending.text=MobileUi.money(data.optDouble("pending_amount"));pendingDetail.text="$count students";attention.text="$count fee reminders ready"
        status.text=if(connected) "● SMS connected" else "● SMS offline · tap to compose";status.setTextColor(if(connected) 0xFF16823A.toInt() else SLATE);status.contentDescription=readiness+if(connected) ", SMS connected" else ", SMS offline"
    }
}

/** Crisp code-native line icons for navigation and notification actions. */
internal class LineIcon(a: Activity,private val kind: Int,private val color: Int): View(a) {
    override fun onDraw(canvas: Canvas) { super.onDraw(canvas);val c=canvas; c.save();c.translate(width*.18f,height*.18f);c.scale(width*.64f/24,height*.64f/24);val p=Paint(3).apply { this.color=this@LineIcon.color;style=Paint.Style.STROKE;strokeWidth=1.8f;strokeCap=Paint.Cap.ROUND;strokeJoin=Paint.Join.ROUND }
        fun line(vararg points: Float) { val path=Path();path.moveTo(points[0],points[1]);for(i in 2 until points.size step 2)path.lineTo(points[i],points[i+1]);c.drawPath(path,p) }
        when(kind) {
            0 -> { line(1f,10f,12f,1f,23f,10f);line(4f,8f,4f,22f,20f,22f,20f,8f);line(9f,22f,9f,14f,15f,14f,15f,22f) }
            1 -> { c.drawCircle(9f,6f,3.5f,p);c.drawCircle(18f,7f,2.5f,p);c.drawArc(1f,12f,17f,27f,180f,180f,false,p);c.drawArc(13f,13f,25f,26f,190f,170f,false,p) }
            2 -> { line(12f,3f,12f,21f);line(3f,12f,21f,12f) }
            3 -> { c.drawArc(2f,2f,22f,22f,215f,310f,false,p);line(2f,2f,2f,9f,9f,9f);line(12f,6f,12f,12f,17f,15f) }
            4 -> { val gear=Path();for(i in 0 until 24){val angle=i*Math.PI/12;val radius=if(i%3==0)11f else 9f;val x=12f+(kotlin.math.cos(angle)*radius).toFloat();val y=12f+(kotlin.math.sin(angle)*radius).toFloat();if(i==0)gear.moveTo(x,y)else gear.lineTo(x,y)};gear.close();c.drawPath(gear,p);c.drawCircle(12f,12f,4f,p) }
            else -> { line(4f,17f,6f,14f,6f,9f);c.drawArc(6f,3f,18f,15f,180f,180f,false,p);line(18f,9f,18f,14f,20f,17f,4f,17f);c.drawArc(9f,17f,15f,23f,0f,180f,false,p) }
        };c.restore()
    }
}
