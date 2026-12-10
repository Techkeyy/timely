package ledgeapp.hodl

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import org.json.JSONObject

/**
 * One check: fetch the user's bag (or the SOL price when no wallet is connected), store it,
 * compute the move since lock from the snapshot, and lift the lock for 10 minutes when the move
 * passes the user's rule.
 */
object HodlChecker {
  // Same proxy as the app (EXPO_PUBLIC_PROXY_URL default). Keys live only in the proxy.
  private const val PROXY = "https://ledge-proxy.vercel.app"
  const val ALERT_CHANNEL_ID = "timely-unlocks"
  private const val ALERT_NOTIFICATION_ID = 4109

  @Synchronized
  fun check(context: Context, timeoutMs: Int = 8_000): Boolean {
    val c = context.applicationContext
    return try {
      val now = System.currentTimeMillis()
      val owner = HodlStore.owner(c)
      val holdings: List<Holding>
      if (owner != null) {
        val url =
          "$PROXY/api/bag?owner=" + URLEncoder.encode(owner, "UTF-8") + "&src=timely&t=$now"
        val json = JSONObject(httpGet(url, timeoutMs))
        holdings = parseHoldings(json)
        val reported = json.optDouble("totalUsd", Double.NaN)
        val total = if (reported.isNaN() || reported.isInfinite()) holdings.sumOf { it.usd } else reported
        val asOf = json.optString("asOf", "")
        HodlStore.setLastBag(c, holdings, total, asOf, solOnly = false, other = json.optJSONObject("other"))
        HodlStore.setLastUsd(c, total)
        HodlStore.log(c, "check_ok", String.format(Locale.US, "bag=%.2f n=%d", total, holdings.size))
      } else {
        val json = JSONObject(httpGet("$PROXY/api/price?src=timely&t=$now", timeoutMs))
        val price = json.getDouble("solUsd")
        if (price.isNaN() || price <= 0.0) throw IllegalStateException("bad price $price")
        holdings = listOf(Holding(HodlStore.SOL_MINT, "SOL", "Solana", 1.0, price, price, null))
        HodlStore.setLastBag(c, holdings, price, "", solOnly = true, other = null)
        HodlStore.setLastUsd(c, price)
        HodlStore.log(c, "check_ok", String.format(Locale.US, "sol=%.4f", price))
      }

      // Snapshot on the first check after a lock (or when the old one has nothing priced).
      val existing = HodlStore.snapshot(c)
      if (existing == null || existing.isEmpty()) {
        val snap = holdings.filter { it.priceUsd > 0.0 && it.amount > 0.0 }.map { SnapshotItem(it.mint, it.amount, it.priceUsd) }
        HodlStore.setSnapshot(c, snap, now)
        HodlStore.setBaselineUsd(c, snap.sumOf { it.amount * it.priceUsd })
        HodlStore.log(c, "snapshot", "n=${snap.size}")
      }

      val move = computeMovePct(HodlStore.snapshot(c) ?: emptyList(), holdings)
      HodlStore.setMovePct(c, move)
      HodlStore.setLastCheckAt(c, now)
      HodlStore.setLastError(c, null)

      val threshold = HodlStore.thresholdPct(c)
      if (move != null && HodlStore.lockEnabled(c) && Math.abs(move) >= threshold && now > HodlStore.unlockedUntil(c)) {
        HodlStore.setUnlockedUntil(c, now + HodlStore.UNLOCK_MS)
        HodlStore.log(c, "unlock", String.format(Locale.US, "move=%+.2f%% threshold=%.1f%%", move, threshold))
        notifyUnlock(c, move, owner == null)
      }
      true
    } catch (e: Exception) {
      val msg = "${e.javaClass.simpleName}: ${e.message ?: ""}"
      HodlStore.setLastError(c, msg)
      HodlStore.log(c, "check_fail", msg)
      false
    }
  }

  /**
   * move% = Σ amount_lock × price_now / Σ amount_lock × price_lock − 1, over mints that still have a
   * current price. Deposits and withdrawals after the lock don't count, only price moves.
   */
  fun computeMovePct(snapshot: List<SnapshotItem>, now: List<Holding>): Double? {
    val prices = HashMap<String, Double>()
    for (h in now) if (h.priceUsd > 0.0) prices[h.mint] = h.priceUsd
    var valueNow = 0.0
    var valueLock = 0.0
    for (s in snapshot) {
      val p = prices[s.mint] ?: continue
      valueNow += s.amount * p
      valueLock += s.amount * s.priceUsd
    }
    if (valueLock <= 0.0) return null
    val move = (valueNow / valueLock - 1.0) * 100.0
    return if (move.isNaN() || move.isInfinite()) null else move
  }

  private fun parseHoldings(json: JSONObject): List<Holding> {
    val arr = json.optJSONArray("holdings") ?: return emptyList()
    val out = ArrayList<Holding>(arr.length())
    for (i in 0 until arr.length()) {
      val o = arr.optJSONObject(i) ?: continue
      val mint = o.optString("mint", "")
      if (mint.isEmpty()) continue
      val amount = o.optDouble("amount", Double.NaN)
      val price = o.optDouble("priceUsd", Double.NaN)
      if (amount.isNaN() || price.isNaN()) continue
      if (amount.isInfinite() || price.isInfinite()) continue
      val usd = o.optDouble("usd", amount * price)
      val change = if (o.isNull("change24hPct")) null else o.optDouble("change24hPct", Double.NaN).takeIf { !it.isNaN() && !it.isInfinite() }
      out.add(
        Holding(
          mint = mint,
          symbol = o.optString("symbol", "?"),
          name = o.optString("name", ""),
          amount = amount,
          priceUsd = price,
          usd = if (usd.isNaN() || usd.isInfinite()) amount * price else usd,
          change24hPct = change,
        ),
      )
    }
    return out
  }

  private fun httpGet(url: String, timeoutMs: Int): String {
    var conn: HttpURLConnection? = null
    try {
      conn = URL(url).openConnection() as HttpURLConnection
      conn.connectTimeout = timeoutMs
      conn.readTimeout = timeoutMs
      conn.requestMethod = "GET"
      conn.useCaches = false
      val code = conn.responseCode
      if (code !in 200..299) throw IllegalStateException("HTTP $code")
      return conn.inputStream.bufferedReader().use { it.readText() }
    } finally {
      conn?.disconnect()
    }
  }

  /** "−6.2%" with a real minus sign, or "+6.2%". */
  fun signedPct(v: Double, digits: Int = 1): String {
    val body = String.format(Locale.US, "%.${digits}f", Math.abs(v))
    return (if (v < 0) "−" else "+") + body + "%"
  }

  private fun notifyUnlock(c: Context, move: Double, solOnly: Boolean) {
    try {
      val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val builder =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          if (manager.getNotificationChannel(ALERT_CHANNEL_ID) == null) {
            manager.createNotificationChannel(
              NotificationChannel(ALERT_CHANNEL_ID, "Timely: apps opened", NotificationManager.IMPORTANCE_DEFAULT),
            )
          }
          android.app.Notification.Builder(c, ALERT_CHANNEL_ID)
        } else {
          @Suppress("DEPRECATION")
          android.app.Notification.Builder(c)
        }
      val what = if (solOnly) "SOL" else "Your bag"
      builder
        .setContentTitle("Timely")
        .setContentText("$what moved ${signedPct(move)} · trading apps open for 10 min")
        .setSmallIcon(c.applicationInfo.icon)
        .setAutoCancel(true)
      val launch = c.packageManager.getLaunchIntentForPackage(c.packageName)
      if (launch != null) {
        val flags =
          if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
          else PendingIntent.FLAG_UPDATE_CURRENT
        builder.setContentIntent(PendingIntent.getActivity(c, 0, launch, flags))
      }
      manager.notify(ALERT_NOTIFICATION_ID, builder.build())
    } catch (ignored: Exception) {
      // POST_NOTIFICATIONS may not be granted; the unlock itself already happened.
    }
  }
}
