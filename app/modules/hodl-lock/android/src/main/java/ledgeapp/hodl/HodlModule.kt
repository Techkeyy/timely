package ledgeapp.hodl

import android.content.ComponentName
import android.content.Context
import android.content.Intent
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

    Function("resetBaseline") {
      val c = ctx
      HodlStore.setBaselineUsd(c, HodlStore.lastUsd(c))
      HodlStore.setUnlockedUntil(c, 0L)
      HodlStore.log(c, "reset_baseline", HodlStore.lastUsd(c).toString())
    }

    Function("getState") {
      val c = ctx
      mapOf(
        "lockedPackages" to HodlStore.lockedPackages(c).toList(),
        "thresholdPct" to HodlStore.thresholdPct(c).toDouble(),
        "baselineUsd" to HodlStore.baselineUsd(c),
        "lastUsd" to HodlStore.lastUsd(c),
        "lastCheckAt" to HodlStore.lastCheckAt(c).toDouble(),
        "lastError" to HodlStore.lastError(c),
        "unlockedUntil" to HodlStore.unlockedUntil(c).toDouble(),
        "lockEnabled" to HodlStore.lockEnabled(c),
        "lastSeenPackage" to HodlStore.lastSeenPackage(c),
        "isAccessibilityEnabled" to isAccessibilityEnabled(c),
        "watcherRunning" to HodlWatcherService.running,
        "now" to System.currentTimeMillis().toDouble(),
      )
    }

    Function("getLog") { HodlStore.readLog(ctx) }

    Function("isPackageInstalled") { pkg: String -> isInstalled(ctx, pkg) }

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

  private fun isInstalled(c: Context, pkg: String): Boolean =
    try {
      if (Build.VERSION.SDK_INT >= 33) {
        c.packageManager.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        c.packageManager.getPackageInfo(pkg, 0)
      }
      true
    } catch (ignored: PackageManager.NameNotFoundException) {
      false
    }
}
