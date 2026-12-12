package ledgeapp.hodl

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.Process
import android.provider.Settings

/**
 * Notices which app comes to the front (package name only) through Android's usage access, and
 * shows the Pause card over locked apps while the bag is quiet. Runs inside HodlWatcherService and
 * looks for opened apps only while the screen is on. Starting the card from the background needs
 * "Display over other apps".
 */
class HodlForeground(private val context: Context) {
  private val usage = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
  private val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
  private var thread: HandlerThread? = null
  private var handler: Handler? = null

  // queryEvents() can hang for seconds just as an app is launched from the home screen: before it
  // answers, Android asks its shortcut service, which the launcher is keeping busy. While one hangs,
  // this second thread asks queryUsageStats() instead, which skips that step.
  private var backupThread: HandlerThread? = null
  private var backup: Handler? = null
  @Volatile private var queryStartedAt = 0L

  // Guards handledAt, lastPkg and lastLaunchAt, which both threads use.
  private val lock = Any()
  private var handledAt = 0L
  private var lookFrom = 0L
  private var lastPkg: String? = null
  private var lastLaunchAt = 0L
  private var lastLookAt = 0L
  private var gapMs = 0L

  private val tick =
    object : Runnable {
      override fun run() {
        // Screen off: only check whether it is back on. The SCREEN_ON broadcast calls wake(), but
        // Android can deliver it seconds late, so the loop never depends on it alone.
        if (!power.isInteractive) {
          lastLookAt = 0L
          handler?.postDelayed(this, SCREEN_OFF_MS)
          return
        }
        var next = IDLE_MS
        try {
          if (HodlStore.lockEnabled(context) && canPause(context)) {
            look()
            next = POLL_MS
          }
        } catch (e: Throwable) {
          HodlStore.log(context, "look_fail", "${e.javaClass.simpleName}: ${e.message ?: ""}")
        }
        handler?.postDelayed(this, next)
      }
    }

  private val backupTick =
    object : Runnable {
      override fun run() {
        val started = queryStartedAt
        if (started == 0L) return // the query came back in time
        try {
          lookByStats()
        } catch (e: Throwable) {
          HodlStore.log(context, "backup_fail", "${e.javaClass.simpleName}: ${e.message ?: ""}")
        }
        if (queryStartedAt == started) backup?.postDelayed(this, POLL_MS)
      }
    }

  fun start() {
    if (thread != null) return
    // Look back a little: after a reboot or an update the app may have opened before we started.
    val now = System.currentTimeMillis()
    handledAt = now - START_LOOKBACK_MS
    lookFrom = handledAt
    // Above normal, so a trading app's own heavy start-up doesn't hold up the card.
    val t = HandlerThread("timely-foreground", Process.THREAD_PRIORITY_DISPLAY).also { it.start() }
    thread = t
    handler = Handler(t.looper)
    val b = HandlerThread("timely-foreground-2", Process.THREAD_PRIORITY_DISPLAY).also { it.start() }
    backupThread = b
    backup = Handler(b.looper)
    wake()
  }

  /** (Re)start the loop: service start, screen on, unlock. */
  fun wake() {
    val h = handler ?: return
    h.removeCallbacks(tick)
    h.post(tick)
  }

  fun stop() {
    handler?.removeCallbacksAndMessages(null)
    handler = null
    thread?.quitSafely()
    thread = null
    backup?.removeCallbacksAndMessages(null)
    backup = null
    backupThread?.quitSafely()
    backupThread = null
  }

  private fun look() {
    val now = System.currentTimeMillis()
    // The clock was set back: start again from now rather than ignore every new event.
    synchronized(lock) { if (handledAt > now + 1_000) handledAt = now }
    gapMs = if (lastLookAt > 0) now - lastLookAt else -1
    lastLookAt = now
    // Always reach back past the previous look (up to a minute), so a stalled phone can't make us miss an open.
    val from = minOf(lookFrom, now - LOOKBACK_MS).coerceAtLeast(now - START_LOOKBACK_MS)
    queryStartedAt = now
    backup?.postDelayed(backupTick, SLOW_QUERY_MS)
    val events =
      try {
        usage.queryEvents(from, now + 1_000)
      } finally {
        queryStartedAt = 0L
        backup?.removeCallbacks(backupTick)
      } ?: return
    lookFrom = now - 1_000
    val e = UsageEvents.Event()
    var pkg: String? = null
    var at = 0L
    while (events.hasNextEvent()) {
      events.getNextEvent(e)
      // Same value as ACTIVITY_RESUMED (API 29+).
      @Suppress("DEPRECATION")
      if (e.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND && e.timeStamp >= at) {
        pkg = e.packageName
        at = e.timeStamp
      }
    }
    if (pkg != null) front(pkg, at, now, "events")
  }

  /** The backup look: the package used last is the one in front. */
  private fun lookByStats() {
    val first = lastUsed() ?: return
    if (synchronized(lock) { first.second <= handledAt }) return
    // Leaving an app also counts as using it, so make sure it is still the latest a moment later.
    Thread.sleep(CONFIRM_MS)
    if (lastUsed() == first) front(first.first, first.second, System.currentTimeMillis(), "stats")
  }

  private fun lastUsed(): Pair<String, Long>? {
    val now = System.currentTimeMillis()
    return usage
      .queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - START_LOOKBACK_MS, now + 1_000)
      ?.maxByOrNull { it.lastTimeUsed }
      ?.let { it.packageName to it.lastTimeUsed }
  }

  private fun front(pkg: String, at: Long, now: Long, src: String) =
    synchronized(lock) {
      if (at > handledAt && onFront(pkg, at, now, src)) handledAt = at
    }

  /** False = look at this same event again on the next tick. */
  private fun onFront(pkg: String, at: Long, now: Long, src: String): Boolean {
    if (pkg == context.packageName) return true // our own card or the Timely app
    HodlStore.setLastSeenPackage(context, pkg)
    if (pkg !in HodlStore.lockedPackages(context)) return true
    if (now <= HodlStore.unlockedUntil(context)) return true
    if (pkg == passPkg && now <= passUntil) return true // the card just failed open for this app
    if (now <= HodlStore.walletPassUntil(context)) {
      HodlStore.log(context, "wallet_pass", "pkg=$pkg")
      return true
    }
    if (HodlStore.isInWindow(context, now)) {
      // The user's daily open window: no card. An app can resume more than once per open.
      if (pkg != lastPkg || now - lastLaunchAt >= RELAUNCH_MS) {
        HodlStore.log(context, "window_open", "pkg=$pkg")
        HodlEvents.record(context, "window_open", mapOf("pkg" to pkg))
      }
      lastPkg = pkg
      lastLaunchAt = now
      return true
    }
    // An app opening can resume several screens in a row. If one lands on top of the card we just
    // started, wait a moment and look again: the card comes back only if the app is still in front.
    if (pkg == lastPkg && now - lastLaunchAt < RELAUNCH_MS) return false

    lastPkg = pkg
    lastLaunchAt = now
    val intent =
      Intent(context, HodlLockActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION)
        putExtra(HodlLockActivity.EXTRA_PKG, pkg)
        // When the app itself came to the front, so the logged latency includes our polling delay.
        putExtra(HodlLockActivity.EXTRA_DETECTED_AT, at)
        putExtra(HodlLockActivity.EXTRA_STALE_AT_DETECT, HodlStore.isStale(context, now))
      }
    try {
      context.startActivity(intent)
      HodlStore.log(context, "detect", "pkg=$pkg afterMs=${now - at} gapMs=$gapMs src=$src")
    } catch (e: Throwable) {
      HodlStore.log(context, "launch_fail", "${e.javaClass.simpleName}: ${e.message ?: ""}")
    }
    return true
  }

  companion object {
    const val POLL_MS = 250L
    const val IDLE_MS = 2_000L
    const val SCREEN_OFF_MS = 1_000L
    const val SLOW_QUERY_MS = 120L
    const val CONFIRM_MS = 80L
    const val LOOKBACK_MS = 5_000L
    const val START_LOOKBACK_MS = 60_000L
    const val RELAUNCH_MS = 1_500L
    const val FAIL_OPEN_PASS_MS = 60_000L

    @Volatile private var passPkg: String? = null
    @Volatile private var passUntil = 0L

    /** The card couldn't check prices and let the user in: don't put it straight back up. */
    fun passAfterFailOpen(pkg: String) {
      passPkg = pkg
      passUntil = System.currentTimeMillis() + FAIL_OPEN_PASS_MS
    }

    fun hasUsageAccess(c: Context): Boolean {
      val ops = c.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode =
        if (Build.VERSION.SDK_INT >= 29) {
          ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.packageName)
        } else {
          @Suppress("DEPRECATION")
          ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.packageName)
        }
      return mode == AppOpsManager.MODE_ALLOWED
    }

    fun hasOverlay(c: Context): Boolean = Settings.canDrawOverlays(c)

    fun canPause(c: Context): Boolean = hasUsageAccess(c) && hasOverlay(c)
  }
}
