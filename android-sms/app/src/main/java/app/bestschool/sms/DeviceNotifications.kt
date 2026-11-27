package app.bestschool.sms

import android.app.*
import android.content.*

object DeviceNotifications {
    fun show(c:Context,thread:Long=0,title:String="New message",detail:String="Open device messages",review:Boolean=false) {
        if (thread > 0 && !review && DeviceInbox(c).isMuted(thread)) return
        val manager=c.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("device_messages","Device SMS and MMS",NotificationManager.IMPORTANCE_HIGH))
        val intent=Intent(c,if(review)MainActivity::class.java else DeviceMessagesActivity::class.java).apply{putExtra("thread",thread);if(review)putExtra("review_device_campaigns",true)}
        val open=PendingIntent.getActivity(c,if(review)991 else thread.toInt(),intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        // No OTP/message content or phone numbers on the lock screen.
        val notification=Notification.Builder(c,"device_messages").setSmallIcon(R.drawable.ic_school_sms).setContentTitle(title).setContentText(detail).setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(open).setAutoCancel(true).build()
        runCatching{manager.notify(if(review)991 else thread.toInt(),notification)}
    }
}
