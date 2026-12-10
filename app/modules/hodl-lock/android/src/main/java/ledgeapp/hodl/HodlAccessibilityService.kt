package ledgeapp.hodl

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.view.accessibility.AccessibilityEvent

/**
 * Sees only which app comes to the front (package name); shows the Pause card for locked apps
 * while the bag is quiet. It cannot read window content (canRetrieveWindowContent=false).
 */
class HodlAccessibilityService : AccessibilityService() {
  private var lastPkg: String? = null
  private var lastLaunchAt = 0L

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val pkg = event.packageName?.toString() ?: return
    if (pkg == packageName) return // our own lock card or the Timely app
    if (pkg == "com.android.systemui") return
    HodlStore.setLastSeenPackage(this, pkg)

    if (!HodlStore.lockEnabled(this)) return
    if (pkg !in HodlStore.lockedPackages(this)) return
    val now = System.currentTimeMillis()
    if (now <= HodlStore.unlockedUntil(this)) return
    if (now <= HodlStore.walletPassUntil(this)) {
      if (pkg != lastPkg || now - lastLaunchAt >= 1500) HodlStore.log(this, "wallet_pass", "pkg=$pkg")
      lastPkg = pkg
      lastLaunchAt = now
      return
    }
    // A single app open fires several window-state events; don't relaunch for the same app at once.
    if (pkg == lastPkg && now - lastLaunchAt < 1500) return
    if (HodlStore.isInWindow(this, now)) {
      // The user's daily open window: no card. Log once per open, not per window event.
      lastPkg = pkg
      lastLaunchAt = now
      HodlStore.log(this, "window_open", "pkg=$pkg")
      HodlEvents.record(this, "window_open", mapOf("pkg" to pkg))
      return
    }

    lastPkg = pkg
    lastLaunchAt = now
    val intent =
      Intent(this, HodlLockActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION)
        putExtra(HodlLockActivity.EXTRA_PKG, pkg)
        putExtra(HodlLockActivity.EXTRA_DETECTED_AT, now)
        putExtra(HodlLockActivity.EXTRA_STALE_AT_DETECT, HodlStore.isStale(this@HodlAccessibilityService, now))
      }
    try {
      startActivity(intent)
      HodlStore.log(this, "detect", "pkg=$pkg detectedAt=$now")
    } catch (e: Throwable) {
      HodlStore.log(this, "launch_fail", "${e.javaClass.simpleName}: ${e.message ?: ""}")
    }
  }

  override fun onInterrupt() {}

  override fun onServiceConnected() {
    super.onServiceConnected()
    HodlStore.log(this, "a11y_connected")
  }
}
