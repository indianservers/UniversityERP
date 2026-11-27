package app.bestschool.sms

import android.app.*
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.content.res.ColorStateList
import android.view.*
import android.widget.*
import java.time.LocalDate

/** Shared native design system; original artwork is sampled without rasterizing UI. */
class ReferenceUi(val a: Activity) {
    companion object { const val BG=0xFFFFF9F5.toInt();const val INK=0xFF09133F.toInt();const val BLUE=0xFF0755F4.toInt();const val MUTED=0xFF536078.toInt();const val MINT=0xFFE1F5EB.toInt() }
    fun d(n:Int)=MobileUi.dp(a,n)
    fun shape(color:Int=android.graphics.Color.WHITE,radius:Int=17,border:Int=0xFFE3DED9.toInt())=GradientDrawable().apply { setColor(color);cornerRadius=d(radius).toFloat();setStroke(d(1),border) }
    fun column()=LinearLayout(a).apply { orientation=LinearLayout.VERTICAL }
    fun row()=LinearLayout(a).apply { gravity=Gravity.CENTER_VERTICAL }
    fun text(parent:LinearLayout,value:String,size:Float=14f,bold:Boolean=false,color:Int=INK)=TextView(a).apply { text=value;textSize=size;setTextColor(color);includeFontPadding=false;if(bold) typeface=Typeface.create("sans-serif",Typeface.BOLD);parent.addView(this) }
    fun gap(parent:LinearLayout,n:Int=10){ parent.addView(View(a),LinearLayout.LayoutParams(1,d(n))) }
    fun card(parent:LinearLayout,color:Int=android.graphics.Color.WHITE)=column().apply { setPadding(d(10),d(10),d(10),d(10));background=shape(color);elevation=d(2).toFloat();parent.addView(this,LinearLayout.LayoutParams(-1,-2).apply { bottomMargin=d(9) }) }
    fun art(id:Int,x:Int,y:Int,x2:Int,y2:Int,w:Int,h:Int)=ImageView(a).apply {
        val key="$id/$x/$y/$x2/$y2"
        var bitmap=cache.get(key)
        if(bitmap==null) { bitmap=runCatching { a.assets.open("reference/${id.toString().padStart(2,'0')}.png").use { stream -> @Suppress("DEPRECATION") val decoder=(BitmapRegionDecoder.newInstance(stream,false) ?: error("Artwork decoder unavailable"));val result=decoder.decodeRegion(Rect(x,y,x2,y2),BitmapFactory.Options());decoder.recycle();result } }.getOrNull();if(bitmap!=null)cache.put(key,bitmap) }
        setImageBitmap(bitmap);scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO;layoutParams=LinearLayout.LayoutParams(d(w),d(h));clipToOutline=true;background=shape(BG,10,BG)
    }
    fun avatar(value:String) = TextView(a).apply { text=value; textSize=18f; setTextColor(INK); typeface=Typeface.DEFAULT_BOLD; gravity=Gravity.CENTER; background=shape(0xFFE7EDFF.toInt(),30) }
    fun detachedInput(hint:String,value:String="") = input(column(),hint,value).also { (it.parent as? android.view.ViewGroup)?.removeView(it) }
    fun hubIcon(index:Int,size:Int=47):View { val ranges=listOf(400 to 506,533 to 630,654 to 750,782 to 877,905 to 996,1028 to 1124,1151 to 1245,1278 to 1365,1391 to 1485);val range=ranges[index.coerceIn(0,8)];return art(2,44,range.first,174,range.second,size,size) }
    fun button(parent:LinearLayout,label:String,primary:Boolean=true,click:()->Unit)=Button(a).apply {
        text=label;isAllCaps=false;textSize=15f;setTypeface(null,Typeface.BOLD);minHeight=d(49);setPadding(d(12),d(6),d(12),d(6));setTextColor(if(primary)android.graphics.Color.WHITE else BLUE)
        background=if(primary)GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(0xFF286BFF.toInt(),0xFF003DD3.toInt())).apply { cornerRadius=d(15).toFloat() }else shape(android.graphics.Color.WHITE,15,0xFFAAC5FF.toInt())
        parent.addView(this,LinearLayout.LayoutParams(-1,-2).apply { topMargin=d(5);bottomMargin=d(5) });setOnClickListener { click() }
    }
    fun input(parent:LinearLayout,hint:String,value:String="",multi:Boolean=false)=EditText(a).apply { this.hint=hint;contentDescription=hint;setText(value);textSize=14f;setTextColor(INK);setHintTextColor(MUTED);minHeight=d(46);setPadding(d(12),d(9),d(12),d(9));background=shape(0xFFFFFCFA.toInt(),12,0xFFD2CCD4.toInt());if(multi){ minLines=4;gravity=Gravity.TOP;inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE };parent.addView(this,LinearLayout.LayoutParams(-1,-2).apply { topMargin=d(5);bottomMargin=d(7) }) }
    fun field(parent:LinearLayout,label:String,value:String,icon:Int=0,click:()->Unit):TextView {
        val line=row().apply { background=shape();setPadding(d(10),d(5),d(10),d(5));minimumHeight=d(46);elevation=d(1).toFloat();isFocusable=true;contentDescription="$label, $value";setOnClickListener { click() } }
        line.addView(hubIcon(icon,28));val content=column();text(content,label,10f,false,MUTED);val current=text(content,value,13f,true);line.addView(content,LinearLayout.LayoutParams(0,-2,1f).apply { marginStart=d(12) });text(line,"⌄",21f,false,MUTED);parent.addView(line,LinearLayout.LayoutParams(-1,-2).apply { bottomMargin=d(8) });return current
    }
    fun checkbox(label:String,checked:Boolean,enabled:Boolean=true)=CheckBox(a).apply {
        contentDescription=label;isChecked=checked;isEnabled=enabled;minWidth=d(48);minimumWidth=d(48);minHeight=d(48);minimumHeight=d(48)
        buttonTintList=ColorStateList(arrayOf(intArrayOf(-android.R.attr.state_enabled),intArrayOf(android.R.attr.state_checked),intArrayOf()),intArrayOf(0xFFBCC2CD.toInt(),BLUE,MUTED))
    }
    fun groupFields(parent:LinearLayout,course:String,section:String,chooseClass:()->Unit,chooseSection:()->Unit):Pair<TextView,TextView> {
        val line=row();parent.addView(line,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=d(8)})
        fun selector(label:String,value:String,action:()->Unit):TextView {
            val box=column().apply{background=shape();setPadding(d(10),d(8),d(10),d(8));minimumHeight=d(52);isFocusable=true;contentDescription="$label, $value";setOnClickListener{action()}}
            text(box,label,10f,false,MUTED);val valueRow=row();val current=text(valueRow,value,13f,true).apply{maxLines=2;ellipsize=android.text.TextUtils.TruncateAt.END};current.layoutParams=LinearLayout.LayoutParams(0,-2,1f);text(valueRow,"⌄",18f,false,MUTED);box.addView(valueRow)
            current.setOnClickListener { action() };valueRow.setOnClickListener { action() }
            current.addTextChangedListener(object:android.text.TextWatcher {
                override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int)=Unit
                override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){box.contentDescription="$label, $s"}
                override fun afterTextChanged(s:android.text.Editable?)=Unit
            })
            line.addView(box,LinearLayout.LayoutParams(0,-2,1f).apply{if(line.childCount>0)marginStart=d(8)});return current
        }
        return selector("Class",course,chooseClass) to selector("Section",section,chooseSection)
    }
    fun academicYear(parent:LinearLayout,value:String) {
        if(value.isBlank())return
        text(parent,"AY $value",10f,false,MUTED).apply{gravity=Gravity.END;contentDescription="Academic year $value";setPadding(d(12),d(2),d(12),d(5));layoutParams=LinearLayout.LayoutParams(-1,-2)}
    }
    fun header(parent:LinearLayout,title:String,subtitle:String="",identity:SchoolBrand?=null,back:()->Unit) {
        identity?.mount(a,parent)
        val heading=row();button(heading,"‹",false,back).apply { layoutParams=LinearLayout.LayoutParams(d(36),d(40));textSize=29f;background=shape(BG,12,BG) };val titles=column();text(titles,title,18f,true);if(subtitle.isNotBlank())text(titles,subtitle,11.5f,false,MUTED);heading.addView(titles,LinearLayout.LayoutParams(0,-2,1f).apply { marginStart=d(6) });parent.addView(heading);gap(parent,8)
    }
    fun menuCard(parent:LinearLayout,index:Int,title:String,detail:String,click:()->Unit) {
        val line=row().apply { background=shape();setPadding(d(7),d(5),d(9),d(5));elevation=d(1).toFloat();minimumHeight=d(53);isFocusable=true;contentDescription="$title. $detail";setOnClickListener { click() } };line.addView(hubIcon(index,41));val words=column();text(words,title,14f,true);text(words,detail,10.5f,false,MUTED);line.addView(words,LinearLayout.LayoutParams(0,-2,1f).apply { marginStart=d(10) });text(line,"›",25f,false,BLUE);parent.addView(line,LinearLayout.LayoutParams(-1,-2).apply { bottomMargin=d(6) })
    }
    fun banner(parent:LinearLayout,title:String,subtitle:String,id:Int,rect:IntArray,color:Int=MINT,dark:Boolean=false):TextView {
        val line=row().apply { background=shape(color,19,color);setPadding(d(14),d(9),d(8),d(9));minimumHeight=d(109) };val words=column();val heading=text(words,title,20f,true,if(dark)android.graphics.Color.WHITE else INK);gap(words,5);text(words,subtitle,12f,false,if(dark)0xFFD5E8FF.toInt() else MUTED);line.addView(words,LinearLayout.LayoutParams(0,-2,1f));line.addView(art(id,rect[0],rect[1],rect[2],rect[3],96,84).apply { background=null });parent.addView(line,LinearLayout.LayoutParams(-1,-2).apply { bottomMargin=d(13) });return heading
    }
    fun compactBanner(heading:TextView) {
        val words=heading.parent as LinearLayout;val line=words.parent as LinearLayout
        heading.textSize=16f;line.minimumHeight=d(66);line.setPadding(d(12),d(6),d(8),d(6))
        (line.getChildAt(1) as? ImageView)?.layoutParams=LinearLayout.LayoutParams(d(70),d(62))
        (words.getChildAt(words.childCount-1) as? TextView)?.textSize=10.5f
    }
    fun choice(title:String,items:List<String>,selected:String="",done:(String)->Unit) { AppDialog.Builder(a).setTitle(title).setSingleChoiceItems(items.toTypedArray(),items.indexOf(selected)) { dialog,i->dialog.dismiss();done(items[i]) }.setNegativeButton("Cancel",null).show() }
    fun date(current:String,done:(String)->Unit){val date=runCatching{LocalDate.parse(current)}.getOrDefault(LocalDate.now());val picker=DatePicker(android.view.ContextThemeWrapper(a,R.style.PopupDatePickerTheme)).apply{init(date.year,date.monthValue-1,date.dayOfMonth,null)};AppDialog.Builder(a).setTitle("Choose date").setView(picker).setPositiveButton("Apply"){_,_->picker.clearFocus();done(LocalDate.of(picker.year,picker.month+1,picker.dayOfMonth).toString())}.setNegativeButton("Cancel",null).show()}
    fun channels(parent:LinearLayout,initial:Int=0,done:(Int)->Unit) { val line=row();var selected=initial;fun draw(){line.removeAllViews();listOf("SMS","WhatsApp").forEachIndexed { index,label ->val target=column();val b=button(target,if(index==selected)"◉  $label" else "○  $label",false){selected=index;draw();done(index)};b.background=shape(if(index==selected)0xFFE6EEFF.toInt() else android.graphics.Color.WHITE,13,if(index==selected)BLUE else 0xFFDDD7DB.toInt());line.addView(target,LinearLayout.LayoutParams(0,-2,1f).apply { marginEnd=d(3);marginStart=d(3) }) }};draw();parent.addView(line) }
    private object cache:android.util.LruCache<String,Bitmap>(10*1024*1024){ override fun sizeOf(key:String,value:Bitmap)=value.byteCount }
}
