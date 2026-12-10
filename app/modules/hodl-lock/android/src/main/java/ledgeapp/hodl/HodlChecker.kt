package ledgeapp.hodl

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import org.json.JSONObject

/**
 * One check: fetch the user's bag (or the SOL price when no wallet is connected) plus the BTC/ETH/SOL
 * market signals, store them, compute the move since lock from the snapshot, evaluate the rule
 * (HodlRules, ANY-of, edge-triggered) and lift the lock for 10 minutes when a condition fires.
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
      val market: List<MarketCoin>
      if (owner != null) {
        val url =
          "$PROXY/api/bag?owner=" + URLEncoder.encode(owner, "UTF-8") + "&src=timely&t=$now"
        val json = JSONObject(httpGet(url, timeoutMs))
        holdings = parseHoldings(json)
        val reported = json.optDouble("totalUsd", Double.NaN)
        val total = if (reported.isNaN() || reported.isInfinite()) holdings.sumOf { it.usd } else reported
        val asOf = json.optString("asOf", "")
        market = HodlRules.parseMarket(json.optJSONArray("market"))
        HodlStore.setLastBag(c, holdings, total, asOf, solOnly = false, other = json.optJSONObject("other"), market = market)
        HodlStore.setLastUsd(c, total)
        HodlStore.log(c, "check_ok", String.format(Locale.US, "bag=%.2f n=%d", total, holdings.size))
      } else {
        val json = JSONObject(httpGet("$PROXY/api/price?src=timely&t=$now", timeoutMs))
        val price = json.getDouble("solUsd")
        if (price.isNaN() || price <= 0.0) throw IllegalStateException("bad price $price")
        market = HodlRules.parseMarket(json.optJSONArray("market"))
        val solChange = market.firstOrNull { it.id == "solana" }?.change24hPct
        holdings = listOf(Holding(HodlStore.SOL_MINT, "SOL", "Solana", 1.0, price, price, solChange))
        HodlStore.setLastBag(c, holdings, price, "", solOnly = true, other = null, market = market)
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

      HodlEvents.recordBag(c, HodlStore.lastUsd(c), move)

      val fired = HodlRules.evaluate(c, HodlStore.rules(c), move, holdings, market, solOnly = owner == null)
      if (fired.isNotEmpty()) {
        val why = fired[0].text
        HodlStore.log(c, "rule_fired", fired.joinToString(";") { it.id })
        if (HodlStore.lockEnabled(c)) {
          HodlStore.setUnlockedUntil(c, now + HodlStore.UNLOCK_MS)
          HodlStore.setLastUnlock(c, why, now)
          HodlStore.log(c, "unlock", why)
          HodlEvents.record(c, "auto_unlock", mapOf("text" to why))
          notifyUnlock(c, why, owner != null)
        }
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

  /** Opens Timely at a deep link (scheme "timely", e.g. timely://home, timely://exit). */
  fun deepLinkIntent(c: Context, path: String): Intent =
    Intent(Intent.ACTION_VIEW, Uri.parse("timely://$path"))
      .setPackage(c.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)

  private fun pendingFlags(): Int =
    if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    else PendingIntent.FLAG_UPDATE_CURRENT

  /** "Timely: SOL fell 6.1% in 24h (CoinGecko) · trading apps open for 10 min", tap → home, action → Move to USDC. */
  private fun notifyUnlock(c: Context, why: String, canExit: Boolean) {
    try {
      val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val builder =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          if (manager.getNotificationChannel(ALERT_CHANNEL_ID) == null) {
            manager.createNotificationChannel(
              NotificationChannel(ALERT_CHANNEL_ID, "Timely: apps opened", NotificationManager.IMPORTANCE_DEFAULT),
            )
          }
          Notification.Builder(c, ALERT_CHANNEL_ID)
        } else {
          @Suppress("DEPRECATION")
          Notification.Builder(c)
        }
      val text = "$why · trading apps open for 10 min"
      builder
        .setContentTitle("Timely")
        .setContentText(text)
        .setStyle(Notification.BigTextStyle().bigText(text))
        .setSmallIcon(c.applicationInfo.icon)
        .setAutoCancel(true)
        .setContentIntent(PendingIntent.getActivity(c, REQ_HOME, deepLinkIntent(c, "home"), pendingFlags()))
      if (canExit) {
        val exit = PendingIntent.getActivity(c, REQ_EXIT, deepLinkIntent(c, "exit"), pendingFlags())
        if (Build.VERSION.SDK_INT >= 23) {
          builder.addAction(Notification.Action.Builder(Icon.createWithResource(c, c.applicationInfo.icon), "Move to USDC", exit).build())
        } else {
          @Suppress("DEPRECATION")
          builder.addAction(c.applicationInfo.icon, "Move to USDC", exit)
        }
      }
      manager.notify(ALERT_NOTIFICATION_ID, builder.build())
    } catch (ignored: Exception) {
      // POST_NOTIFICATIONS may not be granted; the unlock itself already happened.
    }
  }

  private const val REQ_HOME = 41
  private const val REQ_EXIT = 42
}
