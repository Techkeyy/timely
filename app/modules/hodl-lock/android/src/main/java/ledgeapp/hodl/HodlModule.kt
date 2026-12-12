package ledgeapp.hodl

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class HodlModule : Module() {
  private val ctx: Context
    get() = appContext.reactContext ?: throw IllegalStateException("No React ctx")

  override fun definition() = ModuleDefinition {
    // Internal name kept from the spike; the product is Timely.
    Name("LedgeHodl")

    AsyncFunction("start") {
      val c = ctx
      val intent = Intent(c, HodlWatcherService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) c.startForegroundService(intent) else c.startService(intent)
      true
    }

    AsyncFunction("stop") {
      val c = ctx
      c.stopService(Intent(c, HodlWatcherService::class.java))
    }

    AsyncFunction("checkNow") {
      val c = ctx
      if (HodlWatcherService.running) {
        val intent = Intent(c, HodlWatcherService::class.java).setAction(HodlWatcherService.ACTION_CHECK_NOW)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) c.startForegroundService(intent) else c.startService(intent)
        true
      } else {
        // AsyncFunction bodies run off the main thread, so a blocking one-off check is fine here.
        HodlChecker.check(c)
      }
    }

    // Blocking check that resolves when the fresh bag is stored (pull to refresh, connect).
    AsyncFunction("refreshNow") {
      HodlChecker.check(ctx)
    }

    Function("setLocked") { packages: List<String> ->
      HodlStore.setLockedPackages(ctx, packages)
      HodlStore.log(ctx, "set_locked", packages.joinToString(","))
    }

    // Old single-threshold API (Diagnostics): bag up = bag down = pct, other conditions kept.
    Function("setThreshold") { pct: Double ->
      HodlStore.setThresholdPct(ctx, pct.toFloat())
      HodlStore.log(ctx, "set_threshold", pct.toString())
    }

    // Rule JSON: {bagUpPct, bagDownPct, coinMoves[], priceCrosses[], window?{enabled,startMinute,durationMin}}.
    // Returns the stored (normalized) rule as JSON, same shape as getRules.
    Function("setRules") { json: String ->
      val c = ctx
      val o = JSONObject(json)
      HodlStore.setRules(c, HodlRules.fromJson(json))
      o.optJSONObject("window")?.let { w ->
        HodlStore.setWindow(
          c,
          w.optBoolean("enabled", HodlStore.windowEnabled(c)),
          w.optInt("startMinute", HodlStore.windowStartMinute(c)),
          w.optInt("durationMin", HodlStore.windowDurationMinutes(c)),
        )
      }
      HodlStore.log(c, "set_rules", HodlRules.describe(HodlStore.rules(c), HodlStore.owner(c) == null))
      rulesJson(c)
    }

    Function("getRules") { rulesJson(ctx) }

    // Strict mode until untilMs (epoch ms; 0 or past = off). While strict is running it can be
    // extended but not shortened: returns false and changes nothing.
    Function("setStrict") { untilMs: Double, signature: String? ->
      val c = ctx
      val now = System.currentTimeMillis()
      val until = if (untilMs.isNaN() || untilMs.isInfinite()) 0L else untilMs.toLong()
      if (HodlStore.isStrict(c, now) && until < HodlStore.strictUntil(c)) {
        HodlStore.log(c, "strict_refused", "until=$until")
        false
      } else {
        HodlStore.setStrict(c, until, signature?.trim()?.takeIf { it.isNotEmpty() })
        // The pledge is "paused until", so a leftover 10-minute open ends now.
        if (until > now) HodlStore.setUnlockedUntil(c, 0L)
        HodlStore.log(c, "strict", "until=$until signed=${signature != null}")
        true
      }
    }

    Function("getStats") { sinceMs: Double -> HodlEvents.stats(ctx, sinceMs.toLong()).toString() }

    Function("getBagHistory") { sinceMs: Double -> HodlEvents.bagHistory(ctx, sinceMs.toLong()).toString() }

    Function("setWalletPass") { untilMs: Double ->
      HodlStore.setWalletPassUntil(ctx, untilMs.toLong())
    }

    Function("setEnabled") { enabled: Boolean ->
      HodlStore.setLockEnabled(ctx, enabled)
      HodlStore.log(ctx, "set_enabled", enabled.toString())
    }

    Function("setOwner") { pubkey: String? ->
      val c = ctx
      val next = pubkey?.trim()?.takeIf { it.isNotEmpty() }
      if (next != HodlStore.owner(c)) {
        HodlStore.setOwnerRaw(c, next)
        // A different wallet (or SOL only) means a different bag: start a new lock from the next check.
        HodlStore.clearSnapshot(c)
        HodlStore.clearLastBag(c)
        HodlStore.clearRuleState(c)
        HodlEvents.clearBagHistory(c)
        HodlStore.setLastCheckAt(c, 0L)
        HodlStore.setUnlockedUntil(c, 0L)
        HodlStore.log(c, "set_owner", next ?: "none")
      }
    }

    AsyncFunction("lockNow") {
      val c = ctx
      HodlStore.clearSnapshot(c)
      HodlStore.clearRuleState(c)
      HodlStore.setUnlockedUntil(c, 0L)
      HodlStore.log(c, "lock_now")
      HodlChecker.check(c)
    }

    // Kept from the spike: same as lockNow without the check.
    Function("resetBaseline") {
      val c = ctx
      HodlStore.clearSnapshot(c)
      HodlStore.clearRuleState(c)
      HodlStore.setUnlockedUntil(c, 0L)
      HodlStore.log(c, "reset_baseline")
    }

    Function("setWindow") { enabled: Boolean, startMinute: Int, durationMin: Int ->
      HodlStore.setWindow(ctx, enabled, startMinute, durationMin)
      HodlStore.log(ctx, "set_window", "$enabled $startMinute+$durationMin")
    }

    Function("hasUsageAccess") { HodlForeground.hasUsageAccess(ctx) }

    Function("hasOverlay") { HodlForeground.hasOverlay(ctx) }

    Function("getInstalledApps") { candidates: List<String> ->
      val c = ctx
      candidates.map { pkg ->
        val info = appInfo(c, pkg)
        mapOf(
          "pkg" to pkg,
          "label" to (if (info != null) c.packageManager.getApplicationLabel(info).toString() else pkg),
          "installed" to (info != null),
        )
      }
    }

    Function("getState") {
      val c = ctx
      val now = System.currentTimeMillis()
      val usageAccess = HodlForeground.hasUsageAccess(c)
      val overlay = HodlForeground.hasOverlay(c)
      val rules = HodlStore.rules(c)
      mapOf(
        "lockEnabled" to HodlStore.lockEnabled(c),
        "watcherRunning" to HodlWatcherService.running,
        "usageAccess" to usageAccess,
        "overlay" to overlay,
        "canPause" to (usageAccess && overlay),
        "owner" to HodlStore.owner(c),
        "bagJson" to HodlStore.lastBagJson(c),
        "movePct" to HodlStore.movePct(c),
        "thresholdPct" to (rules.bagUpPct ?: rules.bagDownPct ?: 0.0),
        "rulesJson" to rulesJson(c),
        "ruleText" to HodlRules.describe(rules, HodlStore.owner(c) == null),
        "lastUnlockText" to HodlStore.lastUnlockText(c),
        "lastUnlockAt" to HodlStore.lastUnlockAt(c).toDouble(),
        "strictUntil" to HodlStore.strictUntil(c).toDouble(),
        "strictActive" to HodlStore.isStrict(c, now),
        "strictSignature" to HodlStore.strictSignature(c),
        "openAnywayToday" to HodlEvents.openAnywayToday(c),
        "windowEnabled" to HodlStore.windowEnabled(c),
        "windowStartMinute" to HodlStore.windowStartMinute(c),
        "windowDurationMinutes" to HodlStore.windowDurationMinutes(c),
        "inWindow" to HodlStore.isInWindow(c, now),
        "lockedAt" to HodlStore.lockedAt(c).toDouble(),
        "baselineUsd" to HodlStore.baselineUsd(c),
        "lastUsd" to HodlStore.lastUsd(c),
        "lastCheckAt" to HodlStore.lastCheckAt(c).toDouble(),
        "lastError" to HodlStore.lastError(c),
        "unlockedUntil" to HodlStore.unlockedUntil(c).toDouble(),
        "lockedPackages" to HodlStore.lockedPackages(c).toList(),
        "lastSeenPackage" to HodlStore.lastSeenPackage(c),
        "now" to now.toDouble(),
      )
    }

    Function("getLog") { HodlStore.readLog(ctx) }

    Function("isPackageInstalled") { pkg: String -> appInfo(ctx, pkg) != null }

    Function("openUsageAccessSettings") { openSettings(ctx, Settings.ACTION_USAGE_ACCESS_SETTINGS) }

    Function("openOverlaySettings") { openSettings(ctx, Settings.ACTION_MANAGE_OVERLAY_PERMISSION) }

    Function("openAppInfo") {
      val c = ctx
      c.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", c.packageName, null))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }

    Function("launchDemo") {
      val c = ctx
      val now = System.currentTimeMillis()
      HodlStore.log(c, "detect", "pkg=${HodlStore.DEMO_PACKAGE} src=demo")
      c.startActivity(
        Intent(c, HodlLockActivity::class.java).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION)
          putExtra(HodlLockActivity.EXTRA_PKG, HodlStore.DEMO_PACKAGE)
          putExtra(HodlLockActivity.EXTRA_DETECTED_AT, now)
        },
      )
    }
  }

  private fun rulesJson(c: Context): String =
    HodlRules.toJson(HodlStore.rules(c))
      .put(
        "window",
        JSONObject()
          .put("enabled", HodlStore.windowEnabled(c))
          .put("startMinute", HodlStore.windowStartMinute(c))
          .put("durationMin", HodlStore.windowDurationMinutes(c)),
      )
      .toString()

  /** Timely's own page when the phone supports it, otherwise the list of apps. */
  private fun openSettings(c: Context, action: String) {
    try {
      c.startActivity(Intent(action, Uri.fromParts("package", c.packageName, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (ignored: ActivityNotFoundException) {
      c.startActivity(Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }

  private fun appInfo(c: Context, pkg: String): ApplicationInfo? =
    try {
      if (Build.VERSION.SDK_INT >= 33) {
        c.packageManager.getApplicationInfo(pkg, PackageManager.ApplicationInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        c.packageManager.getApplicationInfo(pkg, 0)
      }
    } catch (ignored: PackageManager.NameNotFoundException) {
      null
    }
}
