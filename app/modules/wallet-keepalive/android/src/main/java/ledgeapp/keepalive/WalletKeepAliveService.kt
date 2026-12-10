package ledgeapp.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Held only while a wallet request is open. With Battery saver on, Android cuts network
 * access (loopback included) for background apps, so once the wallet comes to the front
 * the Mobile Wallet Adapter websocket can no longer reach it. A foreground service keeps
 * Timely's process exempt from that firewall for the few seconds the wallet is open.
 */
class WalletKeepAliveService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = buildNotification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
    return START_NOT_STICKY
  }

  override fun onTimeout(startId: Int, fgsType: Int) {
    stopSelf()
  }

  private fun buildNotification(): Notification {
    val builder =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = getSystemService(NotificationManager::class.java)
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
          manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Wallet requests", NotificationManager.IMPORTANCE_LOW).apply {
              description = "Shown while Timely waits for your wallet"
              setShowBadge(false)
            },
          )
        }
        Notification.Builder(this, CHANNEL_ID)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(this)
      }
    return builder
      .setContentTitle("Waiting for your wallet")
      .setContentText("Timely stays connected while you approve")
      .setSmallIcon(applicationInfo.icon)
      .setOngoing(true)
      .build()
  }

  companion object {
    const val CHANNEL_ID = "ledge-wallet"
    const val NOTIFICATION_ID = 4107
  }
}
