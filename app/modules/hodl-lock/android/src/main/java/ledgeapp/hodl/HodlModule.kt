package ledgeapp.hodl

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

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

    Function("setThreshold") { pct: Double ->
      HodlStore.setThresholdPct(ctx, pct.toFloat())
      HodlStore.log(ctx, "set_threshold", pct.toString())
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
        HodlStore.setLastCheckAt(c, 0L)
        HodlStore.setUnlockedUntil(c, 0L)
        HodlStore.log(c, "set_owner", next ?: "none")
      }
    }

    AsyncFunction("lockNow") {
      val c = ctx
      HodlStore.clearSnapshot(c)
      HodlStore.setUnlockedUntil(c, 0L)
      HodlStore.log(c, "lock_now")
      HodlChecker.check(c)
    }

    // Kept from the spike: same as lockNow without the check.
    Function("resetBaseline") {
      val c = ctx
      HodlStore.clearSnapshot(c)
      HodlStore.setUnlockedUntil(c, 0L)
      HodlStore.log(c, "reset_baseline")
    }

    Function("setWindow") { enabled: Boolean, startMinute: Int, durationMin: Int ->
      HodlStore.setWindow(ctx, enabled, startMinute, durationMin)
      HodlStore.log(ctx, "set_window", "$enabled $startMinute+$durationMin")
    }

    Function("isAccessibilityEnabled") { isAccessibilityEnabled(ctx) }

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
      val a11y = isAccessibilityEnabled(c)
      mapOf(
        "lockEnabled" to HodlStore.lockEnabled(c),
        "watcherRunning" to HodlWatcherService.running,
        "a11yEnabled" to a11y,
        "isAccessibilityEnabled" to a11y,
        "owner" to HodlStore.owner(c),
        "bagJson" to HodlStore.lastBagJson(c),
        "movePct" to HodlStore.movePct(c),
        "thresholdPct" to HodlStore.thresholdPct(c).toDouble(),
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

    Function("openAccessibilitySettings") {
      ctx.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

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

  private fun isAccessibilityEnabled(c: Context): Boolean {
    val enabled = Settings.Secure.getString(c.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
    val component = ComponentName(c, HodlAccessibilityService::class.java)
    val full = component.flattenToString()
    val short = component.flattenToShortString()
    return enabled.split(':').any { it.equals(full, ignoreCase = true) || it.equals(short, ignoreCase = true) }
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
