package app.bestschool.sms
import android.app.Activity
import android.content.DialogInterface
import android.graphics.Color
import android.view.View
import android.widget.*

/** Non-dismissible progress keeps the original pause-after-group behavior. */
class PopupProgress(a:Activity) {
    companion object{const val STYLE_HORIZONTAL=1}
    private val popup=PopupSurface(a);private val ui=popup.ui
    private val title:TextView
    private val message:TextView
    private val bar=ProgressBar(a,null,android.R.attr.progressBarStyleHorizontal)
    private val count:TextView
    private val buttons=mutableMapOf<Int,Button>()
    init{
        popup.content.addView(WorkflowUi(a).art(9,intArrayOf(284,449,573,695),74,64).apply{layoutParams=LinearLayout.LayoutParams(-1,ui.d(64))})
        title=ui.text(popup.content,"Preparing messages",21f,true).apply{gravity=android.view.Gravity.CENTER;setPadding(0,ui.d(10),0,ui.d(8))}
        message=ui.text(popup.content,"Keep this phone connected.",13f,false,ReferenceUi.MUTED)
        bar.progressTintList=android.content.res.ColorStateList.valueOf(ReferenceUi.BLUE);popup.content.addView(bar,LinearLayout.LayoutParams(-1,ui.d(12)).apply{topMargin=ui.d(15);bottomMargin=ui.d(9)})
        count=ui.text(popup.content,"0 of 0",13f,true)
    }
    var max:Int get()=bar.max;set(value){bar.max=value;update()}
    var progress:Int get()=bar.progress;set(value){bar.progress=value;update()}
    private fun update(){count.text="${bar.progress} of ${bar.max} processed"}
    fun setTitle(value:String){title.text=value}
    fun setMessage(value:String){message.text=value}
    fun setProgressStyle(@Suppress("UNUSED_PARAMETER") style:Int){}
    fun setCancelable(value:Boolean){popup.dialog.setCancelable(value);popup.dialog.setCanceledOnTouchOutside(value);popup.close.visibility=if(value)View.VISIBLE else View.INVISIBLE}
    fun setButton(which:Int,text:String,listener:DialogInterface.OnClickListener?){buttons[which]=popup.action(text){listener?.onClick(popup.dialog,which)}}
    fun getButton(which:Int)=buttons.getValue(which)
    fun show(){popup.show()}
    fun dismiss(){popup.dialog.dismiss()}
}
