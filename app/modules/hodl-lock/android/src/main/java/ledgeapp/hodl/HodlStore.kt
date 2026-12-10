package ledgeapp.hodl

import android.content.Context
import android.content.SharedPreferences
import java.util.Calendar
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

/** One priced holding, as stored for the card and the home screen. */
data class Holding(
  val mint: String,
  val symbol: String,
  val name: String,
  val amount: Double,
  val priceUsd: Double,
  val usd: Double,
  val change24hPct: Double?,
)

/** One line of the lock snapshot: how much of a mint the user held at lock time, and its price then. */
data class SnapshotItem(val mint: String, val amount: Double, val priceUsd: Double)

/**
 * SharedPreferences "hodl": settings, the lock snapshot, the last bag, and a small ring log used as
 * test evidence. (Internal names keep the spike's "hodl" prefix; the product is Timely.)
 */
object HodlStore {
  const val DEMO_PACKAGE = "demo.phantom"
  const val SOL_MINT = "So11111111111111111111111111111111111111112"
  const val STALE_MS = 5 * 60 * 1000L
  const val UNLOCK_MS = 10 * 60 * 1000L
  private const val LOG_MAX = 200
  private const val BAG_MAX_HOLDINGS = 40

  /** Installed wallet and DEX apps are locked by default; exchanges and Telegram only if the user ticks them. */
  val DEFAULT_LOCKED =
    setOf(
      "app.phantom",
      "com.solflare.mobile",
      "app.backpack.mobile",
      "ag.jup.jupiter.android",
      "com.dexscreener",
    )

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences("hodl", Context.MODE_PRIVATE)

  private fun getDouble(c: Context, key: String): Double =
    java.lang.Double.longBitsToDouble(prefs(c).getLong(key, 0L))

  private fun putDouble(c: Context, key: String, v: Double) =
    prefs(c).edit().putLong(key, java.lang.Double.doubleToRawLongBits(v)).apply()

  // --- Settings ---

  fun lockedPackages(c: Context): Set<String> = prefs(c).getStringSet("lockedPackages", null)?.toSet() ?: DEFAULT_LOCKED

  fun setLockedPackages(c: Context, v: Collection<String>) = prefs(c).edit().putStringSet("lockedPackages", v.toSet()).apply()

  /** Legacy single threshold (B6). Read only to migrate into rules; kept in step for old readers. */
  fun thresholdPct(c: Context): Float = prefs(c).getFloat("thresholdPct", 5f)

  /** Diagnostics / old API: a symmetric bag rule, keeping the other conditions. */
  fun setThresholdPct(c: Context, v: Float) {
    val pct = v.toDouble().coerceIn(0.0, 100.0)
    prefs(c).edit().putFloat("thresholdPct", pct.toFloat()).apply()
    setRules(c, rules(c).copy(bagUpPct = pct, bagDownPct = pct))
  }

  // --- Rules (see HodlRules) ---

  /** The user's rule. Before B7 there was only thresholdPct: it becomes bag up = bag down = threshold. */
  fun rules(c: Context): Rules {
    val raw = prefs(c).getString("rulesJson", null)
    if (raw != null) {
      try {
        return HodlRules.fromJson(raw)
      } catch (ignored: Exception) {
        // fall through to the migrated default
      }
    }
    val t = thresholdPct(c).toDouble()
    return Rules(bagUpPct = t, bagDownPct = t, coinMoves = emptyList(), priceCrosses = emptyList())
  }

  fun setRules(c: Context, r: Rules) {
    val legacy = (r.bagUpPct ?: r.bagDownPct)?.toFloat()
    val edit = prefs(c).edit().putString("rulesJson", HodlRules.toJson(r).toString())
    if (legacy != null) edit.putFloat("thresholdPct", legacy)
    edit.apply()
  }

  /** Last known boolean per condition id (edge trigger). Absent = unknown / re-armed. */
  fun ruleState(c: Context): JSONObject =
    try {
      JSONObject(prefs(c).getString("ruleState", null) ?: "{}")
    } catch (e: Exception) {
      JSONObject()
    }

  fun setRuleState(c: Context, v: JSONObject) = prefs(c).edit().putString("ruleState", v.toString()).apply()

  /** Re-arm every condition (Lock again from now, a new wallet). */
  fun clearRuleState(c: Context) = prefs(c).edit().remove("ruleState").apply()

  // --- Why it opened ---

  fun lastUnlockText(c: Context): String? = prefs(c).getString("lastUnlockText", null)

  fun lastUnlockAt(c: Context): Long = prefs(c).getLong("lastUnlockAt", 0L)

  fun setLastUnlock(c: Context, text: String, at: Long) =
    prefs(c).edit().putString("lastUnlockText", text).putLong("lastUnlockAt", at).apply()

  // --- Strict mode ---

  fun strictUntil(c: Context): Long = prefs(c).getLong("strictUntil", 0L)

  /** Base58 signature of the pledge (MWA signMessage), or null when strict was turned on unsigned. */
  fun strictSignature(c: Context): String? = prefs(c).getString("strictSignature", null)

  fun isStrict(c: Context, now: Long = System.currentTimeMillis()): Boolean = strictUntil(c) > now

  fun setStrict(c: Context, until: Long, signature: String?) =
    prefs(c).edit().putLong("strictUntil", until).putString("strictSignature", signature).apply()

  fun lockEnabled(c: Context): Boolean = prefs(c).getBoolean("lockEnabled", false)

  fun setLockEnabled(c: Context, v: Boolean) = prefs(c).edit().putBoolean("lockEnabled", v).apply()

  /** Wallet address whose bag is watched; null = watch SOL only. */
  fun owner(c: Context): String? = prefs(c).getString("owner", null)

  fun setOwnerRaw(c: Context, v: String?) = prefs(c).edit().putString("owner", v).apply()

  fun windowEnabled(c: Context): Boolean = prefs(c).getBoolean("windowEnabled", false)

  fun windowStartMinute(c: Context): Int = prefs(c).getInt("windowStartMinute", 20 * 60)

  fun windowDurationMinutes(c: Context): Int = prefs(c).getInt("windowDurationMinutes", 15)

  fun setWindow(c: Context, enabled: Boolean, startMinute: Int, durationMinutes: Int) {
    val start = ((startMinute % 1440) + 1440) % 1440
    val duration = durationMinutes.coerceIn(1, 720)
    prefs(c)
      .edit()
      .putBoolean("windowEnabled", enabled)
      .putInt("windowStartMinute", start)
      .putInt("windowDurationMinutes", duration)
      .apply()
  }

  /** True while the daily open window is running (local time; windows may cross midnight). */
  fun isInWindow(c: Context, now: Long = System.currentTimeMillis()): Boolean {
    if (!windowEnabled(c)) return false
    val cal = Calendar.getInstance().apply { timeInMillis = now }
    val minute = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    val start = windowStartMinute(c)
    val elapsed = ((minute - start) % 1440 + 1440) % 1440
    return elapsed < windowDurationMinutes(c)
  }

  fun formatMinute(minuteOfDay: Int): String {
    val m = ((minuteOfDay % 1440) + 1440) % 1440
    return String.format(Locale.US, "%02d:%02d", m / 60, m % 60)
  }

  // --- Check results ---

  /** Total USD value of the last bag (or the SOL price in SOL-only mode). */
  fun lastUsd(c: Context): Double = getDouble(c, "lastUsd")

  fun setLastUsd(c: Context, v: Double) = putDouble(c, "lastUsd", v)

  /** Value of the snapshot at lock time (Σ amount × price at lock). Informational only. */
  fun baselineUsd(c: Context): Double = getDouble(c, "baselineUsd")

  fun setBaselineUsd(c: Context, v: Double) = putDouble(c, "baselineUsd", v)

  fun lastCheckAt(c: Context): Long = prefs(c).getLong("lastCheckAt", 0L)

  fun setLastCheckAt(c: Context, v: Long) = prefs(c).edit().putLong("lastCheckAt", v).apply()

  fun lastError(c: Context): String? = prefs(c).getString("lastError", null)

  fun setLastError(c: Context, v: String?) = prefs(c).edit().putString("lastError", v).apply()

  fun unlockedUntil(c: Context): Long = prefs(c).getLong("unlockedUntil", 0L)

  fun setUnlockedUntil(c: Context, v: Long) = prefs(c).edit().putLong("unlockedUntil", v).apply()

  /** While Timely itself has sent the user to their wallet to sign (MWA), no card: Timely asked for it. */
  fun walletPassUntil(c: Context): Long = prefs(c).getLong("walletPassUntil", 0L)

  fun setWalletPassUntil(c: Context, v: Long) = prefs(c).edit().putLong("walletPassUntil", v).apply()

  /** Move since lock in percent, as computed at the last check; null when it can't be computed. */
  fun movePct(c: Context): Double? = prefs(c).getString("lastMovePct", null)?.toDoubleOrNull()

  fun setMovePct(c: Context, v: Double?) =
    prefs(c).edit().putString("lastMovePct", if (v == null || v.isNaN() || v.isInfinite()) null else v.toString()).apply()

  /** Last foreground package other than Timely, to discover real package ids on the device. */
  fun lastSeenPackage(c: Context): String? = prefs(c).getString("lastSeenPackage", null)

  fun setLastSeenPackage(c: Context, v: String) = prefs(c).edit().putString("lastSeenPackage", v).apply()

  fun isStale(c: Context, now: Long = System.currentTimeMillis()): Boolean {
    val last = lastCheckAt(c)
    return last <= 0L || now - last > STALE_MS
  }

  // --- Lock snapshot ---

  fun lockedAt(c: Context): Long = prefs(c).getLong("lockedAt", 0L)

  fun snapshot(c: Context): List<SnapshotItem>? {
    val raw = prefs(c).getString("snapshot", null) ?: return null
    return try {
      val arr = JSONArray(raw)
      val out = ArrayList<SnapshotItem>(arr.length())
      for (i in 0 until arr.length()) {
        val o = arr.optJSONObject(i) ?: continue
        val mint = o.optString("mint", "")
        val amount = o.optDouble("amount", Double.NaN)
        val price = o.optDouble("priceUsd", Double.NaN)
        if (mint.isEmpty() || amount.isNaN() || price.isNaN()) continue
        out.add(SnapshotItem(mint, amount, price))
      }
      out
    } catch (e: Exception) {
      null
    }
  }

  fun setSnapshot(c: Context, items: List<SnapshotItem>, at: Long) {
    val arr = JSONArray()
    for (s in items) {
      arr.put(JSONObject().put("mint", s.mint).put("amount", s.amount).put("priceUsd", s.priceUsd))
    }
    prefs(c).edit().putString("snapshot", arr.toString()).putLong("lockedAt", at).apply()
  }

  fun clearSnapshot(c: Context) =
    prefs(c).edit().remove("snapshot").putLong("lockedAt", 0L).remove("lastMovePct").putLong("baselineUsd", 0L).apply()

  // --- Last bag ---

  /** The last bag as normalized JSON (see writeBag). Read by the card and passed to the RN screens. */
  fun lastBagJson(c: Context): String? = prefs(c).getString("lastBag", null)

  fun setLastBag(
    c: Context,
    holdings: List<Holding>,
    totalUsd: Double,
    asOf: String,
    solOnly: Boolean,
    other: JSONObject?,
    market: List<MarketCoin> = emptyList(),
  ) {
    val arr = JSONArray()
    for (h in holdings.take(BAG_MAX_HOLDINGS)) {
      val o =
        JSONObject()
          .put("mint", h.mint)
          .put("symbol", h.symbol)
          .put("name", h.name)
          .put("amount", h.amount)
          .put("priceUsd", h.priceUsd)
          .put("usd", h.usd)
      o.put("change24hPct", h.change24hPct ?: JSONObject.NULL)
      arr.put(o)
    }
    val bag =
      JSONObject()
        .put("asOf", asOf)
        .put("totalUsd", totalUsd)
        .put("solOnly", solOnly)
        .put("holdingCount", holdings.size)
        .put("holdings", arr)
    if (other != null) bag.put("other", other)
    bag.put("market", HodlRules.marketToJson(market))
    prefs(c).edit().putString("lastBag", bag.toString()).apply()
  }

  fun clearLastBag(c: Context) = prefs(c).edit().remove("lastBag").putLong("lastUsd", 0L).apply()

  /** Parsed holdings of the last bag (for the card); empty when there is none. */
  fun lastBagHoldings(c: Context): List<Holding> {
    val raw = lastBagJson(c) ?: return emptyList()
    return try {
      val arr = JSONObject(raw).optJSONArray("holdings") ?: return emptyList()
      val out = ArrayList<Holding>(arr.length())
      for (i in 0 until arr.length()) {
        val o = arr.optJSONObject(i) ?: continue
        out.add(
          Holding(
            mint = o.optString("mint", ""),
            symbol = o.optString("symbol", "?"),
            name = o.optString("name", ""),
            amount = o.optDouble("amount", 0.0),
            priceUsd = o.optDouble("priceUsd", 0.0),
            usd = o.optDouble("usd", 0.0),
            change24hPct = if (o.isNull("change24hPct")) null else o.optDouble("change24hPct", Double.NaN).takeIf { !it.isNaN() && !it.isInfinite() },
          ),
        )
      }
      out
    } catch (e: Exception) {
      emptyList()
    }
  }

  /** BTC/ETH/SOL market signals from the last check (empty when the proxy didn't send them). */
  fun lastMarket(c: Context): List<MarketCoin> {
    val raw = lastBagJson(c) ?: return emptyList()
    return try {
      HodlRules.parseMarket(JSONObject(raw).optJSONArray("market"))
    } catch (e: Exception) {
      emptyList()
    }
  }

  fun lastBagSolOnly(c: Context): Boolean {
    val raw = lastBagJson(c) ?: return owner(c) == null
    return try {
      JSONObject(raw).optBoolean("solOnly", false)
    } catch (e: Exception) {
      false
    }
  }

  // --- Log ---

  @Synchronized
  fun log(c: Context, event: String, detail: String = "") {
    val p = prefs(c)
    val line = "${System.currentTimeMillis()}|$event|${detail.replace('\n', ' ').replace('|', '/')}"
    val existing = p.getString("log", "") ?: ""
    val lines = if (existing.isEmpty()) mutableListOf() else existing.split('\n').toMutableList()
    lines.add(line)
    val trimmed = if (lines.size > LOG_MAX) lines.subList(lines.size - LOG_MAX, lines.size) else lines
    p.edit().putString("log", trimmed.joinToString("\n")).commit()
  }

  @Synchronized
  fun readLog(c: Context): List<String> {
    val existing = prefs(c).getString("log", "") ?: ""
    return if (existing.isEmpty()) emptyList() else existing.split('\n')
  }
}
