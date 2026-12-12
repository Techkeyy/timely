package ledgeapp.hodl

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/** Brings the watcher back after a reboot or an app update, if Timely was on. */
class HodlBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    if (!HodlStore.lockEnabled(context)) return
    HodlStore.log(context, "boot_start", action.substringAfterLast('.'))
    try {
      val service = Intent(context, HodlWatcherService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(service) else context.startService(service)
    } catch (e: Throwable) {
      HodlStore.log(context, "boot_fail", "${e.javaClass.simpleName}: ${e.message ?: ""}")
    }
  }
}
