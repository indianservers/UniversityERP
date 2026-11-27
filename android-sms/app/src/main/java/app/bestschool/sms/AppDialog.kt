package app.bestschool.sms

import android.app.Activity
import android.content.DialogInterface
import android.graphics.Color
import android.view.*
import android.widget.*

/** Native callbacks retained while every app alert/option uses the same accessible card. */
object AppDialog {
    class Builder(private val activity:Activity) {
        private var title:CharSequence="Please review"
        private var message:CharSequence?=null
        private var view:View?=null
        private var positive:Pair<CharSequence,DialogInterface.OnClickListener?>?=null
        private var negative:Pair<CharSequence,DialogInterface.OnClickListener?>?=null
        private var neutral:Pair<CharSequence,DialogInterface.OnClickListener?>?=null
        private var cancel:DialogInterface.OnCancelListener?=null
        private var items:List<CharSequence>?=null
        private var selected=-1
        private var listener:DialogInterface.OnClickListener?=null
        fun setTitle(value:CharSequence)=apply{title=value}
        fun setMessage(value:CharSequence?)=apply{message=value}
        fun setView(value:View)=apply{view=value}
        fun setPositiveButton(text:CharSequence,listener:DialogInterface.OnClickListener?)=apply{positive=text to listener}
        fun setNegativeButton(text:CharSequence,listener:DialogInterface.OnClickListener?)=apply{negative=text to listener}
        fun setNeutralButton(text:CharSequence,listener:DialogInterface.OnClickListener?)=apply{neutral=text to listener}
        fun setOnCancelListener(listener:DialogInterface.OnCancelListener)=apply{cancel=listener}
        fun setSingleChoiceItems(values:Array<out CharSequence>,checked:Int,listener:DialogInterface.OnClickListener)=apply{items=values.toList();selected=checked;this.listener=listener}
        fun setItems(values:Array<out CharSequence>,listener:DialogInterface.OnClickListener)=apply{items=values.toList();this.listener=listener}
        fun create():android.app.Dialog {
            val popup=PopupSurface(activity);val ui=popup.ui;val dialog=popup.dialog
            val options=items
            popup.heading(title.toString(),if(options!=null)"Choose an option"else"",ComposerUi(activity).art(6,intArrayOf(646,155,844,323),if(options!=null)44 else 58,if(options!=null)44 else 58),options==null&&view==null)
            message?.takeIf{it.isNotBlank()}?.let{ui.text(popup.content,it.toString(),14f,false,ReferenceUi.MUTED).apply{setLineSpacing(ui.d(3).toFloat(),1f);setPadding(0,0,0,ui.d(12))}}
            view?.let{(it.parent as? ViewGroup)?.removeView(it);popup.content.addView(it)}
            if(options!=null){
                val search=if(options.size>6)ui.input(popup.content,"Search options")else null
                val list=ui.column();popup.content.addView(list)
                fun draw(query:String){list.removeAllViews();var count=0;options.forEachIndexed{index,label->if(!label.toString().contains(query,true))return@forEachIndexed;count++
                    val row=ui.row().apply{minimumHeight=ui.d(52);setPadding(ui.d(12),ui.d(9),ui.d(12),ui.d(9));background=ui.shape(if(index==selected)0xFFEAF1FF.toInt()else Color.WHITE,12,if(index==selected)0xFFABC7FF.toInt()else 0xFFEDF0F5.toInt());isFocusable=true;contentDescription=label.toString()+if(index==selected)", selected"else"";setOnClickListener{listener?.onClick(dialog,index);dialog.dismiss()}}
                    ui.text(row,label.toString(),14f,index==selected).layoutParams=LinearLayout.LayoutParams(0,-2,1f);ui.text(row,if(index==selected)"✓"else"›",20f,true,if(index==selected)ReferenceUi.BLUE else ReferenceUi.MUTED)
                    list.addView(row,LinearLayout.LayoutParams(-1,-2).apply{bottomMargin=ui.d(7)})
                };if(count==0)ui.text(list,"No matching options",13f,false,ReferenceUi.MUTED)}
                if(search!=null)MobileUi.watch(search,::draw);draw("")
            }
            fun action(value:Pair<CharSequence,DialogInterface.OnClickListener?>?,which:Int,primary:Boolean){value?.let{popup.action(it.first.toString(),primary){it.second?.onClick(dialog,which);dialog.dismiss()}}}
            action(positive,DialogInterface.BUTTON_POSITIVE,true);action(neutral,DialogInterface.BUTTON_NEUTRAL,false);action(negative,DialogInterface.BUTTON_NEGATIVE,false)
            if(positive==null&&negative==null&&neutral==null)popup.action("Close",false){dialog.dismiss()}
            cancel?.let{dialog.setOnCancelListener(it)}
            return dialog
        }
        fun show()=create().apply{show()}
    }
}
