package app.bestschool.sms

import android.app.Activity
import android.app.Dialog
import android.graphics.Color
import android.view.*
import android.widget.*

/** Shared centered card. Intrinsic content wraps; long content scrolls above fixed actions. */
class PopupSurface(private val activity:Activity, private val fraction:Float=.88f) {
    val ui=ReferenceUi(activity)
    val dialog=Dialog(activity)
    val content=ui.column()
    val footer=ui.column().apply{setPadding(0,ui.d(5),0,0)}
    private val scroll=object:ScrollView(activity){
        var limit=activity.resources.displayMetrics.heightPixels
        override fun onMeasure(w:Int,h:Int){val size=View.MeasureSpec.getSize(h);val cap=if(View.MeasureSpec.getMode(h)==View.MeasureSpec.UNSPECIFIED)limit else minOf(size,limit);super.onMeasure(w,View.MeasureSpec.makeMeasureSpec(cap.coerceAtLeast(0),View.MeasureSpec.AT_MOST))}
    }.apply{isFillViewport=false;isVerticalScrollBarEnabled=false;clipToPadding=false;addView(content)}
    private val closeBar=ui.row().apply{gravity=Gravity.END}
    val headerActions=ui.row()
    val close=ImageButton(activity).apply{
        setImageResource(R.drawable.popup_close);imageTintList=android.content.res.ColorStateList.valueOf(ReferenceUi.MUTED)
        background=android.graphics.drawable.InsetDrawable(ui.shape(0xFFF0F2F6.toInt(),24,Color.TRANSPARENT),ui.d(7));setPadding(ui.d(14),ui.d(14),ui.d(14),ui.d(14));contentDescription="Close dialog";setOnClickListener{dialog.cancel()}
    }
    private val root=object:LinearLayout(activity){
        init{orientation=VERTICAL;setPadding(ui.d(16),ui.d(8),ui.d(16),ui.d(14));background=ui.shape(Color.WHITE,24,0xFFF0F2F7.toInt());elevation=ui.d(12).toFloat()}
        override fun onMeasure(w:Int,h:Int){
            val full=View.MeasureSpec.getSize(w).coerceAtLeast(ui.d(160));val childWidth=View.MeasureSpec.makeMeasureSpec((full-paddingLeft-paddingRight).coerceAtLeast(0),View.MeasureSpec.EXACTLY)
            val free=View.MeasureSpec.makeMeasureSpec(0,View.MeasureSpec.UNSPECIFIED);closeBar.measure(childWidth,free);footer.measure(childWidth,free)
            val screen=activity.resources.displayMetrics.heightPixels;val windowLimit=if(View.MeasureSpec.getMode(h)==View.MeasureSpec.UNSPECIFIED)screen else View.MeasureSpec.getSize(h)
            val cap=minOf((screen*fraction).toInt(),windowLimit,screen-ui.d(48));scroll.limit=(cap-paddingTop-paddingBottom-closeBar.measuredHeight-footer.measuredHeight).coerceAtLeast(0)
            super.onMeasure(w,View.MeasureSpec.makeMeasureSpec(cap,View.MeasureSpec.AT_MOST))
        }
    }
    init {
        closeBar.addView(headerActions,LinearLayout.LayoutParams(0,-2,1f));closeBar.addView(close,LinearLayout.LayoutParams(ui.d(48),ui.d(48)));root.addView(closeBar,LinearLayout.LayoutParams(-1,ui.d(48)))
        root.addView(scroll,LinearLayout.LayoutParams(-1,-2));root.addView(footer,LinearLayout.LayoutParams(-1,-2))
        dialog.setContentView(root);dialog.setCanceledOnTouchOutside(true)
        dialog.setOnShowListener{
            dialog.window?.apply{
                if(activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0)addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                setBackgroundDrawableResource(android.R.color.transparent);addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);setDimAmount(.56f);setGravity(Gravity.CENTER)
                @Suppress("DEPRECATION") setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
                val width=minOf(activity.resources.displayMetrics.widthPixels-ui.d(40),ui.d(420));setLayout(width,-2)
            }
        }
    }
    fun heading(title:String,subtitle:String="",art:View?=null,centered:Boolean=false):LinearLayout {
        val copy=ui.column()
        if(centered){(scroll.layoutParams as LinearLayout.LayoutParams).topMargin=-ui.d(16);copy.gravity=Gravity.CENTER;if(art!=null)copy.addView(art);ui.text(copy,title,22f,true).apply{gravity=Gravity.CENTER;layoutParams=LinearLayout.LayoutParams(-1,-2).apply{topMargin=ui.d(9)}};if(subtitle.isNotBlank())ui.text(copy,subtitle,13f,false,ReferenceUi.MUTED).apply{gravity=Gravity.CENTER;layoutParams=LinearLayout.LayoutParams(-1,-2).apply{topMargin=ui.d(7)}};content.addView(copy)}
        else{val line=ui.row();if(art!=null)line.addView(art);ui.text(copy,title,19f,true);if(subtitle.isNotBlank())ui.text(copy,subtitle,12f,false,ReferenceUi.MUTED).apply{setPadding(0,ui.d(5),0,0)};line.addView(copy,LinearLayout.LayoutParams(0,-2,1f).apply{marginStart=if(art==null)0 else ui.d(10)});content.addView(line)}
        ui.gap(content,14);return copy
    }
    fun action(label:String,primary:Boolean=true,click:()->Unit)=ui.button(footer,label,primary,click).apply{minHeight=ui.d(48);textSize=14f;elevation=if(primary)ui.d(2).toFloat()else 0f;stateListAnimator=null;if(!primary)background=ui.shape(Color.TRANSPARENT,12,Color.TRANSPARENT)}
    fun show():PopupSurface{dialog.show();return this}
}
