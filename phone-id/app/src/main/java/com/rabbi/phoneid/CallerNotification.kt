package com.rabbi.phoneid
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
object CallerNotification {
    fun show(c: Context, number: String, name: String) {
        val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = "phone_id_caller_names"
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(
            NotificationChannel(channel, "Caller identification", NotificationManager.IMPORTANCE_HIGH))
        val pending = PendingIntent.getActivity(c, number.hashCode(), Intent(c, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val builder = if (Build.VERSION.SDK_INT >= 26) android.app.Notification.Builder(c, channel)
            else @Suppress("DEPRECATION") android.app.Notification.Builder(c)
        manager.notify(number.hashCode(), builder.setSmallIcon(android.R.drawable.sym_action_call)
            .setContentTitle(name).setContentText(number).setContentIntent(pending).setAutoCancel(true).build())
    }
}
