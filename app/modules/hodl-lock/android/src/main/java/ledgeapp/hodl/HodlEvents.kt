package ledgeapp.hodl

import android.content.Context
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TreeMap
import org.json.JSONArray
import org.json.JSONObject

/**
 * Append-only stores for Insights, as JSON lines in the app's files dir:
 *  - events (card_shown, closed, open_anyway, emergency_open, auto_unlock, window_open, failopen,
 *    cancel), at most EVENTS_MAX and EVENTS_DAYS days;
 *  - a compact bag-value history (one point per check, at most one per HISTORY_SPACING_MS),
 *    at most HISTORY_MAX points.
 * Demo cards are never recorded.
 */
object HodlEvents {
  private const val EVENTS_FILE = "timely_events.jsonl"
  private const val HISTORY_FILE = "timely_bag_history.jsonl"
  private const val EVENTS_MAX = 2000
  private const val EVENTS_DAYS = 30
  private const val HISTORY_MAX = 1000
  private const val HISTORY_SPACING_MS = 10 * 60 * 1000L
  private const val DAY_MS = 24 * 60 * 60 * 1000L

  val REASONS = listOf("checking", "buy", "sell", "news", "bored")

  @Volatile private var lastHistoryAt = -1L

  // getState() is polled every few seconds: cache today's open-anyway count until the next event.
  private var openTodayDay = -1L
  private var openTodayCount = 0

  private fun file(c: Context, name: String) = File(c.applicationContext.filesDir, name)

  private fun readLines(f: File): List<String> =
    try {
      if (f.exists()) f.readLines().filter { it.isNotBlank() } else emptyList()
    } catch (e: Exception) {
      emptyList()
    }

  /** Appends one line; rewrites the file (trimmed) only when it has grown 20% past its cap. */
  private fun append(f: File, line: String, max: Int, keep: (String) -> Boolean) {
    try {
      f.appendText(line + "\n")
      val lines = readLinesIfLarge(f, max) ?: return
      val kept = lines.filter(keep).takeLast(max)
      f.writeText(if (kept.isEmpty()) "" else kept.joinToString("\n", postfix = "\n"))
    } catch (ignored: Exception) {
      // Insights are best effort; never break the lock over them.
    }
  }

  private fun readLinesIfLarge(f: File, max: Int): List<String>? {
    // Cheap size check first (lines are 40+ bytes) so small files are never re-read on append.
    if (f.length() < max * 40L) return null
    val lines = readLines(f)
    return if (lines.size > max + max / 5) lines else null
  }

  private fun parse(line: String): JSONObject? =
    try {
      JSONObject(line)
    } catch (e: Exception) {
      null
    }

  // --- Events ---

  @Synchronized
  fun record(c: Context, type: String, extra: Map<String, Any?> = emptyMap()) {
    val now = System.currentTimeMillis()
    val o = JSONObject().put("t", now).put("e", type)
    for ((k, v) in extra) if (v != null) o.put(k, v)
    val cutoff = now - EVENTS_DAYS * DAY_MS
    openTodayDay = -1L
    append(file(c, EVENTS_FILE), o.toString(), EVENTS_MAX) { (parse(it)?.optLong("t", 0L) ?: 0L) >= cutoff }
  }

  @Synchronized
  fun events(c: Context, sinceMs: Long): List<JSONObject> =
    readLines(file(c, EVENTS_FILE)).mapNotNull { parse(it) }.filter { it.optLong("t", 0L) >= sinceMs }

  fun startOfToday(now: Long = System.currentTimeMillis()): Long =
    Calendar.getInstance()
      .apply {
        timeInMillis = now
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      .timeInMillis

  /** Completed "open anyway" today (local day); sets the countdown: 10 s, 30 s, then 60 s. */
  @Synchronized
  fun openAnywayToday(c: Context): Int {
    val day = startOfToday()
    if (day != openTodayDay) {
      openTodayCount = events(c, day).count { it.optString("e") == "open_anyway" }
      openTodayDay = day
    }
    return openTodayCount
  }

  fun stats(c: Context, sinceMs: Long): JSONObject {
    val list = events(c, sinceMs)
    var shown = 0
    var closed = 0
    var opened = 0
    var emergency = 0
    var auto = 0
    var window = 0
    var failopen = 0
    var waited = 0L
    val reasons = LinkedHashMap<String, Int>().apply { for (r in REASONS) put(r, 0) }
    val days = TreeMap<String, IntArray>() // shown, closed, openedAnyway
    val dayFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    var first = Long.MAX_VALUE
    for (e in list) {
      val t = e.optLong("t", 0L)
      if (t < first) first = t
      val day = days.getOrPut(dayFmt.format(Date(t))) { IntArray(3) }
      when (e.optString("e")) {
        "card_shown" -> {
          shown++
          day[0]++
        }
        "closed" -> {
          closed++
          day[1]++
        }
        "open_anyway" -> {
          opened++
          day[2]++
          waited += e.optLong("waitedS", 0L)
          val r = e.optString("reason", "")
          if (reasons.containsKey(r)) reasons[r] = (reasons[r] ?: 0) + 1
        }
        "emergency_open" -> emergency++
        "auto_unlock" -> auto++
        "window_open" -> window++
        "failopen" -> failopen++
      }
    }
    val perDay = JSONArray()
    for ((d, v) in days) perDay.put(JSONObject().put("day", d).put("shown", v[0]).put("closed", v[1]).put("openedAnyway", v[2]))
    val reasonsJson = JSONObject()
    for ((k, v) in reasons) reasonsJson.put(k, v)
    val firstAt = if (first == Long.MAX_VALUE) null else first
    return JSONObject()
      .put("sinceMs", sinceMs)
      .put("shown", shown)
      .put("closed", closed)
      .put("openedAnyway", opened)
      .put("emergency", emergency)
      .put("autoUnlocks", auto)
      .put("windowOpens", window)
      .put("failOpens", failopen)
      .put("waitedSTotal", waited)
      .put("reasons", reasonsJson)
      .put("perDay", perDay)
      .put("firstEventAt", firstAt ?: JSONObject.NULL)
      .put("bagMoveSinceFirstEvent", firstAt?.let { bagMoveSince(c, it) } ?: JSONObject.NULL)
  }

  // --- Bag history ---

  @Synchronized
  fun recordBag(c: Context, totalUsd: Double, movePct: Double?) {
    if (totalUsd.isNaN() || totalUsd.isInfinite()) return
    val now = System.currentTimeMillis()
    val f = file(c, HISTORY_FILE)
    if (lastHistoryAt < 0L) {
      lastHistoryAt = readLines(f).lastOrNull()?.let { parse(it)?.optLong("t", 0L) } ?: 0L
    }
    if (now - lastHistoryAt < HISTORY_SPACING_MS) return
    lastHistoryAt = now
    val o = JSONObject().put("t", now).put("usd", totalUsd)
    if (movePct != null && !movePct.isNaN() && !movePct.isInfinite()) o.put("move", movePct)
    append(f, o.toString(), HISTORY_MAX) { true }
  }

  @Synchronized
  fun bagHistory(c: Context, sinceMs: Long): JSONArray {
    val arr = JSONArray()
    for (line in readLines(file(c, HISTORY_FILE))) {
      val o = parse(line) ?: continue
      if (o.optLong("t", 0L) < sinceMs) continue
      arr.put(o)
    }
    return arr
  }

  /** Clears the history (a different wallet is a different bag). */
  @Synchronized
  fun clearBagHistory(c: Context) {
    try {
      file(c, HISTORY_FILE).delete()
    } catch (ignored: Exception) {
    }
    lastHistoryAt = -1L
  }

  /**
   * Change of the bag's total USD value from the first history point at or after sinceMs to the
   * latest point, in percent. Includes deposits and withdrawals (total value, not the lock move).
   */
  private fun bagMoveSince(c: Context, sinceMs: Long): Double? {
    val h = bagHistory(c, sinceMs)
    if (h.length() < 2) return null
    val first = h.optJSONObject(0)?.optDouble("usd", Double.NaN) ?: return null
    val last = h.optJSONObject(h.length() - 1)?.optDouble("usd", Double.NaN) ?: return null
    if (first.isNaN() || last.isNaN() || first <= 0.0) return null
    val v = (last / first - 1.0) * 100.0
    return if (v.isNaN() || v.isInfinite()) null else v
  }
}
