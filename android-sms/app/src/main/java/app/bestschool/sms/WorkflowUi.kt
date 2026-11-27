package app.bestschool.sms

import android.app.Activity
import android.app.Dialog
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.view.*
import android.widget.*

/** Artwork comes from the supplied workflow references; all content and controls remain native. */
class WorkflowUi(val activity: Activity) {
    val c = ComposerUi(activity); val u = c.ui
    fun d(n:Int)=u.d(n)
    fun column()=u.column()
    fun row()=u.row()
    fun text(p:LinearLayout,s:String,size:Float=13f,bold:Boolean=false,color:Int=ReferenceUi.INK)=u.text(p,s,size,bold,color)
    fun gap(p:LinearLayout,n:Int=8)=u.gap(p,n)
    fun card(p:LinearLayout,color:Int=Color.WHITE)=u.card(p,color).apply { elevation=d(1).toFloat() }
    fun art(id:Int,rect:IntArray,w:Int,h:Int)=ImageView(activity).apply {
        val key="$id/${rect.joinToString()}"; var bitmap=cache.get(key)
        if(bitmap==null) { bitmap=runCatching { activity.assets.open("workflow-reference/${id.toString().padStart(2,'0')}.png").use { stream ->
            @Suppress("DEPRECATION") val decoder=BitmapRegionDecoder.newInstance(stream,false) ?: error("Artwork unavailable")
            try { decoder.decodeRegion(Rect(rect[0],rect[1],rect[2],rect[3]),BitmapFactory.Options()) } finally { decoder.recycle() }
        } }.getOrNull(); if(bitmap!=null)cache.put(key,bitmap) }
        setImageBitmap(bitmap);scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO;layoutParams=LinearLayout.LayoutParams(d(w),d(h))
    }
    fun button(p:LinearLayout,label:String,primary:Boolean=true,action:()->Unit)=Button(activity).apply {
        text=label;isAllCaps=false;textSize=13f;setTypeface(null,Typeface.BOLD);minimumHeight=d(44);minHeight=d(44);setPadding(d(9),d(6),d(9),d(6));elevation=0f;stateListAnimator=null
        setTextColor(if(primary)Color.WHITE else ReferenceUi.BLUE)
        background=if(primary) GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(0xFF216BFF.toInt(),0xFF003FDC.toInt())).apply{cornerRadius=d(12).toFloat()} else u.shape(Color.WHITE,12,0xFFBEC9DD.toInt())
        p.addView(this,LinearLayout.LayoutParams(-1,-2).apply{topMargin=d(4);bottomMargin=d(4)});setOnClickListener{action()}
    }
    fun pair(p:LinearLayout,left:String,right:String,a:()->Unit,b:()->Unit) { val r=row();val first=column();val second=column();button(first,left,false,a);button(second,right,true,b);r.addView(first,LinearLayout.LayoutParams(0,-2,1f).apply{marginEnd=d(4)});r.addView(second,LinearLayout.LayoutParams(0,-2,1.35f).apply{marginStart=d(4)});p.addView(r) }
    fun chips(parent:LinearLayout,values:List<String>,selected:Set<String> = emptySet(),action:(String)->Unit) {
        val scroll=HorizontalScrollView(activity).apply{isHorizontalScrollBarEnabled=false};val line=row();scroll.addView(line);parent.addView(scroll)
        values.forEach{value->val chip=TextView(activity).apply{text=value;textSize=11.5f;gravity=Gravity.CENTER;minimumHeight=d(33);setPadding(d(12),d(5),d(12),d(5));setTextColor(if(value in selected)Color.WHITE else ReferenceUi.INK);background=u.shape(if(value in selected)ReferenceUi.BLUE else Color.WHITE,20,0xFFDDE2EC.toInt());isFocusable=true;contentDescription=value+if(value in selected)", selected"else"";setOnClickListener{action(value)}};line.addView(chip,LinearLayout.LayoutParams(-2,-2).apply{marginEnd=d(5);topMargin=d(4);bottomMargin=d(4)})}
    }
    fun input(p:LinearLayout,hint:String,value:String="",multi:Boolean=false)=c.input(p,hint,value,multi).apply{textSize=13f;minimumHeight=d(40);minHeight=d(40)}
    fun pill(p:LinearLayout,label:String,color:Int=ReferenceUi.MINT,ink:Int=0xFF08784B.toInt())=c.badge(p,label,color,ink).apply{textSize=11f;setPadding(d(9),d(5),d(9),d(5))}
    fun title(p:LinearLayout,title:String,subtitle:String,id:Int,rect:IntArray) { val r=row();val copy=column();text(copy,title,20f,true);gap(copy,4);text(copy,subtitle,11.5f,false,ReferenceUi.MUTED);r.addView(copy,LinearLayout.LayoutParams(0,-2,1f));r.addView(art(id,rect,94,72));p.addView(r);gap(p) }
    fun divider(p:LinearLayout) { p.addView(View(activity).apply{setBackgroundColor(0xFFE3E3EC.toInt())},LinearLayout.LayoutParams(-1,d(1)).apply{topMargin=d(5);bottomMargin=d(5)}) }
    fun keyValue(p:LinearLayout,key:String,value:String,bold:Boolean=true) { val r=row();text(r,key,12f,false,ReferenceUi.MUTED).layoutParams=LinearLayout.LayoutParams(0,-2,1f);text(r,value,13f,bold).layoutParams=LinearLayout.LayoutParams(0,-2,1.4f);p.addView(r);divider(p) }
    fun field(p:LinearLayout,label:String,value:String,action:()->Unit):TextView { text(p,label,13f,true);val r=row().apply{background=u.shape(Color.WHITE,10,0xFFBEC6D8.toInt());setPadding(d(12),d(7),d(12),d(7));minimumHeight=d(40);isFocusable=true;contentDescription="$label, $value";setOnClickListener{action()}};val result=text(r,value,13f,true).apply{layoutParams=LinearLayout.LayoutParams(0,-2,1f)};text(r,"⌄",17f,false,ReferenceUi.MUTED);p.addView(r,LinearLayout.LayoutParams(-1,-2).apply{topMargin=d(4);bottomMargin=d(9)});return result }
    class Sheet(val dialog:Dialog,val content:LinearLayout,val footer:LinearLayout,val headerActions:LinearLayout){fun close()=dialog.dismiss()}
    fun sheet(title:String,subtitle:String,id:Int,rect:IntArray,height:Float=.79f):Sheet {
        val popup=PopupSurface(activity,height.coerceAtLeast(.75f));val actions=popup.headerActions
        val header=popup.heading(title,subtitle,if(id==7)null else art(id,rect,if(id==8)38 else 58,if(id==8)38 else 52))
        popup.show();return Sheet(popup.dialog,popup.content,popup.footer,actions)
    }
    companion object { private val cache=object:android.util.LruCache<String,Bitmap>(12*1024*1024){override fun sizeOf(k:String,v:Bitmap)=v.byteCount} }
}
