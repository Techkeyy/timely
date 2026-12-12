package ledgeapp.hodl

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.BroadcastReceiver
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/**
 * Foreground service that checks the bag every 120 s while holding a partial wake lock, plus a
 * fresh check whenever the screen wakes or the phone is unlocked (Doze can freeze the timer).
 * Also runs HodlForeground, which shows the Pause card when a paused app opens.
 */
class HodlWatcherService : Service() {
  private var executor: ScheduledExecutorService? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var lastWakeCheckAt = 0L
  private var foreground: HodlForeground? = null

  // Doze can freeze the 120 s schedule while the screen is off. The moment the user wakes the
  // phone, check again so the data is fresh before they reach a locked app.
  private val wakeReceiver =
    object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        foreground?.wake()
        val now = System.currentTimeMillis()
        if (now - lastWakeCheckAt < 20_000) return
        lastWakeCheckAt = now
        HodlStore.log(this@HodlWatcherService, "wake_check", intent?.action?.substringAfterLast('.') ?: "")
        executor?.execute { runCheck() }
      }
    }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    running = true
    HodlStore.log(this, "watcher_start")
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_ON)
      addAction(Intent.ACTION_USER_PRESENT)
    }
    if (Build.VERSION.SDK_INT >= 33) registerReceiver(wakeReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
    else registerReceiver(wakeReceiver, filter)
    foreground = HodlForeground(this).also { it.start() }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notification = buildNotification()
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    if (wakeLock == null) {
      val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
      wakeLock =
        pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "timely:watcher").apply {
          setReferenceCounted(false)
          acquire(24 * 60 * 60 * 1000L)
        }
    }

    if (executor == null) {
      executor =
        Executors.newSingleThreadScheduledExecutor().also {
          it.scheduleWithFixedDelay({ runCheck() }, 0, INTERVAL_S, TimeUnit.SECONDS)
        }
    } else if (intent?.action == ACTION_CHECK_NOW) {
      executor?.execute { runCheck() }
    }
    return START_STICKY
  }

  private fun runCheck() {
    try {
      HodlChecker.check(this)
    } catch (ignored: Throwable) {
      // Never let the scheduled task die.
    }
    try {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(NOTIFICATION_ID, buildNotification())
    } catch (ignored: Throwable) {
    }
  }

  override fun onDestroy() {
    foreground?.stop()
    foreground = null
    try {
      unregisterReceiver(wakeReceiver)
    } catch (ignored: Throwable) {
    }
    executor?.shutdownNow()
    executor = null
    try {
      if (wakeLock?.isHeld == true) wakeLock?.release()
    } catch (ignored: Throwable) {
    }
    wakeLock = null
    running = false
    HodlStore.log(this, "watcher_stop")
    super.onDestroy()
  }

  private fun buildNotification(): Notification {
    val builder =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = getSystemService(NotificationManager::class.java)
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
          manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "Timely is watching", NotificationManager.IMPORTANCE_LOW).apply {
              setShowBadge(false)
            },
          )
        }
        Notification.Builder(this, CHANNEL_ID)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(this)
      }
    val last = HodlStore.lastCheckAt(this)
    val lastText = if (last > 0) SimpleDateFormat("HH:mm", Locale.US).format(Date(last)) else "never"
    return builder
      .setContentTitle("Timely")
      .setContentText("Timely is watching your bag · last check $lastText")
      .setSmallIcon(applicationInfo.icon)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .build()
  }

  companion object {
    const val CHANNEL_ID = "timely-watcher"
    const val NOTIFICATION_ID = 4108
    const val INTERVAL_S = 120L
    const val ACTION_CHECK_NOW = "ledgeapp.hodl.CHECK_NOW"

    @Volatile var running = false
  }
}
