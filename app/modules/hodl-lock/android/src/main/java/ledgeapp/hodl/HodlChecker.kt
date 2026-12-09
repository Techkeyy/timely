package ledgeapp.hodl

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/** One price check: fetch SOL/USD, record it, and lift the lock if the bag moved past the threshold. */
object HodlChecker {
  private const val PRICE_URL = "https://ledge-proxy.vercel.app/api/price?src=hodl&t="
  const val ALERT_CHANNEL_ID = "ledge-hodl-alerts"
  private const val ALERT_NOTIFICATION_ID = 4109

  @Synchronized
  fun check(context: Context, timeoutMs: Int = 8_000): Boolean {
    val c = context.applicationContext
    var conn: HttpURLConnection? = null
    return try {
      conn = URL(PRICE_URL + System.currentTimeMillis()).openConnection() as HttpURLConnection
      conn.connectTimeout = timeoutMs
      conn.readTimeout = timeoutMs
      conn.requestMethod = "GET"
      conn.useCaches = false
      val code = conn.responseCode
      if (code !in 200..299) throw IllegalStateException("HTTP $code")
      val body = conn.inputStream.bufferedReader().use { it.readText() }
      val price = JSONObject(body).getDouble("solUsd")
      if (price.isNaN() || price <= 0.0) throw IllegalStateException("bad price $price")

      val now = System.currentTimeMillis()
      HodlStore.setLastUsd(c, price)
      if (HodlStore.baselineUsd(c) <= 0.0) HodlStore.setBaselineUsd(c, price)
      HodlStore.setLastCheckAt(c, now)
      HodlStore.setLastError(c, null)
      HodlStore.log(c, "check_ok", String.format(java.util.Locale.US, "%.4f", price))

      val move = HodlStore.movePct(c)
      val threshold = HodlStore.thresholdPct(c)
      if (move != null && Math.abs(move) >= threshold && now > HodlStore.unlockedUntil(c)) {
        HodlStore.setUnlockedUntil(c, now + HodlStore.UNLOCK_MS)
        val pct = String.format(java.util.Locale.US, "%+.2f", move)
        HodlStore.log(c, "unlock", "move=$pct% threshold=$threshold%")
        notifyUnlock(c, pct)
      }
      true
    } catch (e: Exception) {
      val msg = "${e.javaClass.simpleName}: ${e.message ?: ""}"
      HodlStore.setLastError(c, msg)
      HodlStore.log(c, "check_fail", msg)
      false
    } finally {
      conn?.disconnect()
    }
  }

  private fun notifyUnlock(c: Context, pct: String) {
    try {
      val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val builder =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          if (manager.getNotificationChannel(ALERT_CHANNEL_ID) == null) {
            manager.createNotificationChannel(
              NotificationChannel(ALERT_CHANNEL_ID, "Hodl Mode unlocks", NotificationManager.IMPORTANCE_DEFAULT),
            )
          }
          android.app.Notification.Builder(c, ALERT_CHANNEL_ID)
        } else {
          @Suppress("DEPRECATION")
          android.app.Notification.Builder(c)
        }
      val n =
        builder
          .setContentTitle("Hodl Mode")
          .setContentText("Your bag moved $pct% — apps unlocked for 10 min")
          .setSmallIcon(c.applicationInfo.icon)
          .setAutoCancel(true)
          .build()
      manager.notify(ALERT_NOTIFICATION_ID, n)
    } catch (ignored: Exception) {
      // POST_NOTIFICATIONS may not be granted; the unlock itself already happened.
    }
  }
}
