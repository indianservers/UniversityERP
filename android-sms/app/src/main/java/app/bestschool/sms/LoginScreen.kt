package app.bestschool.sms

import android.app.Activity
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.text.InputType
import android.text.method.PasswordTransformationMethod
import android.view.*
import android.view.inputmethod.EditorInfo
import android.widget.*

/** Reference artwork surrounds actual native, accessible authentication controls. */
class LoginScreen(private val a:Activity,private val api:Api,root:LinearLayout,server:()->Unit,permissions:()->Unit,deviceMessages:()->Unit={}) {
    private val ui=ReferenceUi(a)
    private var schoolCode=api.prefs.getString("last_school_code","").orEmpty()
    private var busy=false
    private var passwordVisible=false
    private val schoolRow=ui.row()
    private val schoolSubtitle:TextView
    val username:EditText
    val password:EditText
    private val error:TextView
    private val submit:Button
    private val secondary=mutableListOf<View>()
    var signIn:((String,String,String)->Unit)?=null
    init {
        root.removeAllViews();root.background=GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,intArrayOf(0xFF15285E.toInt(),0xFF163F8E.toInt(),0xFF957BED.toInt(),0xFF36215F.toInt()))
        if(Build.VERSION.SDK_INT>=30)a.window.insetsController?.setSystemBarsAppearance(0,WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS)
        else{@Suppress("DEPRECATION") a.window.decorView.systemUiVisibility=0}
        val scroll=ScrollView(a).apply{isFillViewport=true;isVerticalScrollBarEnabled=false;clipToPadding=false}
        val page=ui.column();val canvas=FrameLayout(a);canvas.addView(page,FrameLayout.LayoutParams(minOf(a.resources.displayMetrics.widthPixels,ui.d(480)),-2,Gravity.CENTER_HORIZONTAL));scroll.addView(canvas);root.addView(scroll,LinearLayout.LayoutParams(-1,-1))
        canvas.addOnLayoutChangeListener{_,left,_,right,_,oldLeft,_,oldRight,_->if(right-left!=oldRight-oldLeft){page.layoutParams=(page.layoutParams as FrameLayout.LayoutParams).apply{width=minOf(right-left,ui.d(480))}}}
        ui.button(page,"Device SMS / MMS inbox · no ERP login",false,deviceMessages)
        val width=a.resources.displayMetrics.widthPixels
        val hero=art(Rect(0,50,941,706)).apply{contentDescription="Education Communication. Messages, fee reminders, alerts and bulk communication via SMS and WhatsApp.";importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_YES;scaleType=ImageView.ScaleType.FIT_XY}
        page.addView(hero,LinearLayout.LayoutParams(-1,-2))
        val card=ui.column().apply{setPadding(ui.d(14),ui.d(13),ui.d(14),ui.d(13));background=GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(0xFFF3EAFF.toInt(),0xFFE2F2FF.toInt())).apply{cornerRadius=ui.d(22).toFloat();setStroke(ui.d(1),0xFFEAF5FF.toInt())};elevation=ui.d(8).toFloat()}
        page.addView(card,LinearLayout.LayoutParams(-1,-2).apply{marginStart=ui.d(22);marginEnd=ui.d(22);topMargin=ui.d(2)})
        ui.button(card, "Server: ${api.base}", false, server)
            .also { secondary.add(it) }
        if (api.base.startsWith("http://")) {
            ui.text(card, "HTTP is unencrypted. Use HTTPS for real accounts.", 12f, true)
        }
        schoolRow.apply{background=fieldShape();minimumHeight=ui.d(56);setPadding(ui.d(9),ui.d(5),ui.d(9),ui.d(5));isFocusable=true;setOnClickListener{if(!busy)chooseSchool()}}
        schoolRow.addView(art(Rect(117,750,213,830)),LinearLayout.LayoutParams(ui.d(38),ui.d(36)))
        val identity=ui.column();ui.text(identity,"BESTERP",16f,true,INK);schoolSubtitle=ui.text(identity,if(schoolCode.isBlank())"Select school · enter school code"else"Education Management Platform",10.5f,false,INK)
        schoolRow.addView(identity,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(8)});ui.text(schoolRow,"⌄",23f,false,INK);card.addView(schoolRow,LinearLayout.LayoutParams(-1,-2));describeSchool()
        fun field(hint:String,value:String,kind:Int,secret:Boolean=false):Pair<EditText,LinearLayout>{
            val line=ui.row().apply{background=fieldShape();minimumHeight=ui.d(50);setPadding(ui.d(7),0,ui.d(7),0)}
            line.addView(Glyph(a,kind),LinearLayout.LayoutParams(ui.d(32),ui.d(32)))
            val input=EditText(a).apply{this.hint=hint;contentDescription=hint;setText(value);textSize=15f;setTextColor(INK);setHintTextColor(0xFF7783A9.toInt());setSingleLine(true);setPadding(ui.d(7),ui.d(9),ui.d(4),ui.d(9));background=null;inputType=if(secret)InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS;imeOptions=if(secret)EditorInfo.IME_ACTION_DONE else EditorInfo.IME_ACTION_NEXT;if(secret)transformationMethod=PasswordTransformationMethod.getInstance();if(Build.VERSION.SDK_INT>=26)setAutofillHints(if(secret)View.AUTOFILL_HINT_PASSWORD else View.AUTOFILL_HINT_USERNAME)}
            line.addView(input,LinearLayout.LayoutParams(0,-2,1f));card.addView(line,LinearLayout.LayoutParams(-1,-2).apply{topMargin=ui.d(9)});return input to line
        }
        username=field("Username",api.prefs.getString("last_username","").orEmpty(),0).first
        val pass=field("Password","",1,true);password=pass.first
        val eye=Glyph(a,2).apply{contentDescription="Show password";isClickable=true;isFocusable=true;setPadding(ui.d(9),ui.d(9),ui.d(9),ui.d(9));setOnClickListener{passwordVisible=!passwordVisible;password.transformationMethod=if(passwordVisible)null else PasswordTransformationMethod.getInstance();password.setSelection(password.length());this.revealed=passwordVisible;contentDescription=if(passwordVisible)"Hide password"else"Show password";invalidate()}}
        pass.second.addView(eye,LinearLayout.LayoutParams(ui.d(48),ui.d(48)))
        error=ui.text(card,"",12f,true,0xFFA52251.toInt()).apply{visibility=View.GONE;setPadding(0,ui.d(8),0,0);accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE}
        MobileUi.watch(username){error.visibility=View.GONE};MobileUi.watch(password){error.visibility=View.GONE}
        submit=Button(a).apply{text="Sign In    →";contentDescription="Sign in";isAllCaps=false;textSize=16f;setTextColor(Color.WHITE);typeface=Typeface.DEFAULT_BOLD;minHeight=ui.d(52);background=GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,intArrayOf(0xFFCC10F0.toInt(),0xFF3620B8.toInt(),0xFF0649FF.toInt(),0xFF00CFFF.toInt())).apply{cornerRadius=ui.d(25).toFloat();setStroke(ui.d(1),0xFFE0F8FF.toInt())};elevation=ui.d(5).toFloat();setOnClickListener{send()}}
        card.addView(submit,LinearLayout.LayoutParams(-1,-2).apply{topMargin=ui.d(14);bottomMargin=ui.d(9)})
        val tools=ui.row()
        fun option(label:String,rect:Rect,color:Int,action:()->Unit):View {
            val cell=ui.row().apply{minimumHeight=ui.d(52);gravity=Gravity.CENTER;setPadding(ui.d(7),ui.d(5),ui.d(7),ui.d(5));background=GradientDrawable(GradientDrawable.Orientation.TL_BR,intArrayOf(0xFFF6F3FF.toInt(),color)).apply{cornerRadius=ui.d(13).toFloat();setStroke(ui.d(1),0xFFD4DFF5.toInt())};elevation=ui.d(1).toFloat();isFocusable=true;contentDescription=label.replace("\n"," ");setOnClickListener{if(!busy)action()}}
            cell.addView(art(rect),LinearLayout.LayoutParams(ui.d(35),ui.d(35)));ui.text(cell,label,12f,true,INK).apply{setPadding(ui.d(5),0,0,0)};secondary.add(cell);return cell
        }
        tools.addView(option("Check SMS\nPermissions",Rect(527,1200,601,1276),0xFFC9F2F8.toInt(),permissions),LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=ui.d(4)})
        card.addView(tools)
        val footer=art(Rect(0,1320,941,1672)).apply{scaleType=ImageView.ScaleType.FIT_XY}
        page.addView(footer,LinearLayout.LayoutParams(-1,-2).apply{topMargin=ui.d(9)})
        password.setOnEditorActionListener{_,action,_->if(action==EditorInfo.IME_ACTION_DONE){send();true}else false}
        page.isFocusableInTouchMode=true;page.requestFocus()
    }
    private fun describeSchool(){schoolRow.contentDescription="School code, "+schoolCode.ifBlank{"not selected"}+". Change school"}
    private fun chooseSchool(){val popup=PopupSurface(a);popup.heading("School code","Enter the code supplied by your school.",art(Rect(117,750,213,830)).apply{layoutParams=LinearLayout.LayoutParams(ui.d(44),ui.d(40))});val code=ui.input(popup.content,"School code",schoolCode);code.inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS;popup.action("Use school"){val entered=code.text.toString().trim();if(entered.isBlank()){code.error="School code is required"}else{schoolCode=entered;schoolSubtitle.text="Education Management Platform";describeSchool();popup.dialog.dismiss()}};popup.show()}
    private fun send(){if(busy)return;when{schoolCode.isBlank()->{showError("Select your school code to continue.");chooseSchool()};username.text.isBlank()->{username.error="Enter your username";username.requestFocus();showError("Enter your username to continue.")};password.text.isBlank()->{password.error="Enter your password";password.requestFocus();showError("Enter your password to continue.")};else->{(a.getSystemService(android.content.Context.INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager).hideSoftInputFromWindow(password.windowToken,0);signIn?.invoke(schoolCode.trim().uppercase(java.util.Locale.ROOT),username.text.toString().trim(),password.text.toString())}}}
    fun setBusy(value:Boolean){busy=value;submit.isEnabled=!value;submit.text=if(value)"Signing in…"else"Sign In    →";submit.alpha=if(value).65f else 1f;username.isEnabled=!value;password.isEnabled=!value;schoolRow.isEnabled=!value;secondary.forEach{it.isEnabled=!value};if(value)error.visibility=View.GONE}
    fun clearPassword(){password.setText("");passwordVisible=false;password.transformationMethod=PasswordTransformationMethod.getInstance()}
    fun showError(message:String){error.text=message;error.visibility=View.VISIBLE;error.announceForAccessibility(message)}
    private fun fieldShape()=GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,intArrayOf(0xFFFCF8FF.toInt(),0xFFF0F6FF.toInt())).apply{cornerRadius=ui.d(12).toFloat();setStroke(ui.d(1),0xFFD3DDF8.toInt())}
    private fun art(rect:Rect)=object:ImageView(a){override fun onMeasure(w:Int,h:Int){if(layoutParams?.height==ViewGroup.LayoutParams.WRAP_CONTENT&&View.MeasureSpec.getSize(w)>0){val width=View.MeasureSpec.getSize(w);setMeasuredDimension(width,(width*rect.height().toFloat()/rect.width()).toInt())}else super.onMeasure(w,h)}}.apply{val key=rect.toShortString();var bitmap=cache.get(key);if(bitmap==null){bitmap=a.assets.open("login-reference.png").use{@Suppress("DEPRECATION") val decoder=BitmapRegionDecoder.newInstance(it,false)?:error("Login artwork missing");try{decoder.decodeRegion(rect,BitmapFactory.Options())}finally{decoder.recycle()}};cache.put(key,bitmap)};setImageBitmap(bitmap);scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO}
    private class Glyph(a:Activity,private val kind:Int):View(a){var revealed=false;private val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply{color=INK;style=Paint.Style.STROKE;strokeWidth=1.6f;strokeCap=Paint.Cap.ROUND;strokeJoin=Paint.Join.ROUND}
        override fun onDraw(c:Canvas){super.onDraw(c);c.save();val w=width-paddingLeft-paddingRight;val h=height-paddingTop-paddingBottom;val scale=minOf(w,h)/24f;c.translate(paddingLeft+(w-24*scale)/2,paddingTop+(h-24*scale)/2);c.scale(scale,scale)
            when(kind){0->{c.drawCircle(12f,6f,3.5f,paint);c.drawPath(Path().apply{moveTo(4f,22f);lineTo(4f,19f);cubicTo(4f,11f,20f,11f,20f,19f);lineTo(20f,22f);close()},paint)};1->{c.drawRoundRect(RectF(5f,10f,19f,23f),2f,2f,paint);c.drawPath(Path().apply{moveTo(8f,10f);lineTo(8f,6f);cubicTo(8f,0f,16f,0f,16f,6f);lineTo(16f,10f)},paint);c.drawCircle(12f,16f,1.2f,paint);c.drawLine(12f,17f,12f,20f,paint)};else->{c.drawPath(Path().apply{moveTo(2f,12f);quadTo(12f,1f,22f,12f);quadTo(12f,23f,2f,12f);close()},paint);c.drawCircle(12f,12f,3.5f,paint);if(!revealed)c.drawLine(3f,22f,21f,2f,paint)}};c.restore()}
    }
    companion object{private const val INK=0xFF081C58.toInt();private val cache=object:android.util.LruCache<String,Bitmap>(8*1024*1024){override fun sizeOf(key:String,value:Bitmap)=value.byteCount}}
}
