package ledgeapp.hodl

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.view.accessibility.AccessibilityEvent
import android.widget.Toast

/** Watches which app comes to the front; shows the lock card for locked apps while the bag is quiet. */
class HodlAccessibilityService : AccessibilityService() {
  private var lastPkg: String? = null
  private var lastLaunchAt = 0L

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val pkg = event.packageName?.toString() ?: return
    if (pkg == packageName) return // our own lock card or the Ledge app
    if (pkg == "com.android.systemui") return
    HodlStore.setLastSeenPackage(this, pkg)

    if (!HodlStore.lockEnabled(this)) return
    if (pkg !in HodlStore.lockedPackages(this)) return
    val now = System.currentTimeMillis()
    if (now <= HodlStore.unlockedUntil(this)) return
    // A single app open fires several window-state events; don't relaunch for the same app at once.
    if (pkg == lastPkg && now - lastLaunchAt < 1500) return

    if (HodlStore.isStale(this, now)) {
      lastPkg = pkg
      lastLaunchAt = now
      HodlStore.log(this, "failopen", "pkg=$pkg src=a11y lastCheckAt=${HodlStore.lastCheckAt(this)}")
      try {
        Toast.makeText(this, "Hodl Mode couldn't check your bag — opening", Toast.LENGTH_SHORT).show()
      } catch (ignored: Throwable) {
      }
      return
    }

    lastPkg = pkg
    lastLaunchAt = now
    val intent =
      Intent(this, HodlLockActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NO_ANIMATION)
        putExtra(HodlLockActivity.EXTRA_PKG, pkg)
        putExtra(HodlLockActivity.EXTRA_DETECTED_AT, now)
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
