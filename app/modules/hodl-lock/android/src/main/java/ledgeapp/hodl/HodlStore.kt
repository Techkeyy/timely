package ledgeapp.hodl

import android.content.Context
import android.content.SharedPreferences

/** SharedPreferences "hodl": settings, last price check, and a small ring log used as test evidence. */
object HodlStore {
  const val DEMO_PACKAGE = "demo.phantom"
  const val STALE_MS = 5 * 60 * 1000L
  const val UNLOCK_MS = 10 * 60 * 1000L
  private const val LOG_MAX = 200

  val DEFAULT_LOCKED =
    setOf(
      "app.phantom",
      "com.solflare.mobile",
      "ag.jup.mobile",
      "ag.jup.jupiter.android",
      "com.dexscreener",
      "com.dexscreener.android",
      "org.telegram.messenger",
    )

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences("hodl", Context.MODE_PRIVATE)

  fun lockedPackages(c: Context): Set<String> = prefs(c).getStringSet("lockedPackages", null)?.toSet() ?: DEFAULT_LOCKED

  fun setLockedPackages(c: Context, v: Collection<String>) = prefs(c).edit().putStringSet("lockedPackages", v.toSet()).apply()

  fun thresholdPct(c: Context): Float = prefs(c).getFloat("thresholdPct", 5f)

  fun setThresholdPct(c: Context, v: Float) = prefs(c).edit().putFloat("thresholdPct", v).apply()

  fun baselineUsd(c: Context): Double = java.lang.Double.longBitsToDouble(prefs(c).getLong("baselineUsd", 0L))

  fun setBaselineUsd(c: Context, v: Double) =
    prefs(c).edit().putLong("baselineUsd", java.lang.Double.doubleToRawLongBits(v)).apply()

  fun lastUsd(c: Context): Double = java.lang.Double.longBitsToDouble(prefs(c).getLong("lastUsd", 0L))

  fun setLastUsd(c: Context, v: Double) = prefs(c).edit().putLong("lastUsd", java.lang.Double.doubleToRawLongBits(v)).apply()

  fun lastCheckAt(c: Context): Long = prefs(c).getLong("lastCheckAt", 0L)

  fun setLastCheckAt(c: Context, v: Long) = prefs(c).edit().putLong("lastCheckAt", v).apply()

  fun lastError(c: Context): String? = prefs(c).getString("lastError", null)

  fun setLastError(c: Context, v: String?) = prefs(c).edit().putString("lastError", v).apply()

  fun unlockedUntil(c: Context): Long = prefs(c).getLong("unlockedUntil", 0L)

  fun setUnlockedUntil(c: Context, v: Long) = prefs(c).edit().putLong("unlockedUntil", v).apply()

  fun lockEnabled(c: Context): Boolean = prefs(c).getBoolean("lockEnabled", false)

  fun setLockEnabled(c: Context, v: Boolean) = prefs(c).edit().putBoolean("lockEnabled", v).apply()

  /** Last foreground package other than Ledge, to discover real package ids (e.g. Jupiter) on the device. */
  fun lastSeenPackage(c: Context): String? = prefs(c).getString("lastSeenPackage", null)

  fun setLastSeenPackage(c: Context, v: String) = prefs(c).edit().putString("lastSeenPackage", v).apply()

  fun isStale(c: Context, now: Long = System.currentTimeMillis()): Boolean {
    val last = lastCheckAt(c)
    return last <= 0L || now - last > STALE_MS
  }

  fun movePct(c: Context): Double? {
    val base = baselineUsd(c)
    val last = lastUsd(c)
    if (base <= 0.0 || last <= 0.0) return null
    return (last - base) / base * 100.0
  }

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
