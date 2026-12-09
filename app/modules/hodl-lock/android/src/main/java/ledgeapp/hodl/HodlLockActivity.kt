package ledgeapp.hodl

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import java.util.Locale

/** Plain native lock card (no React Native) so it can appear within a second of the locked app. */
class HodlLockActivity : Activity() {
  private val handler = Handler(Looper.getMainLooper())
  private var pkg: String = ""
  private var detectedAt = 0L
  private var shownLogged = false
  private var verifying = false
  private var verifyToken = 0

  // If the fresh check can't finish in 4 s, step aside: never trap the user.
  private val verifyDeadline = Runnable {
    if (verifying) {
      verifyToken++
      verifying = false
      failOpen("verify_timeout")
    }
  }

  private val staleWatch =
    object : Runnable {
      override fun run() {
        // Never trap the user: if the watcher goes quiet while the card is up, step aside.
        if (!isDemo() && HodlStore.isStale(this@HodlLockActivity)) {
          verify("card_open")
          handler.postDelayed(this, 30_000)
          return
        }
        render()
        handler.postDelayed(this, 30_000)
      }
    }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    readIntent(intent)
    if (!isDemo() && HodlStore.isStale(this)) {
      verify("card_create")
      return
    }
    render()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    readIntent(intent)
    shownLogged = false
    if (!isDemo() && HodlStore.isStale(this)) {
      verify("card_new_intent")
      return
    }
    render()
  }

  override fun onResume() {
    super.onResume()
    if (!shownLogged) {
      shownLogged = true
      val latency = if (detectedAt > 0) System.currentTimeMillis() - detectedAt else -1
      HodlStore.log(this, "shown", "pkg=$pkg latencyMs=$latency")
    }
    handler.removeCallbacks(staleWatch)
    handler.postDelayed(staleWatch, 30_000)
  }

  /** Data is stale (Doze froze the watcher): fetch a fresh price now, then decide. */
  private fun verify(src: String) {
    if (verifying) return
    verifying = true
    val token = ++verifyToken
    val started = System.currentTimeMillis()
    HodlStore.log(this, "verify_start", "pkg=$pkg src=$src")
    renderChecking()
    handler.removeCallbacks(verifyDeadline)
    handler.postDelayed(verifyDeadline, 4_000)
    val app = applicationContext
    Thread {
      val ok = try { HodlChecker.check(app, 3_000) } catch (e: Throwable) { false }
      handler.post { onVerified(token, ok, started) }
    }.start()
  }

  private fun onVerified(token: Int, ok: Boolean, started: Long) {
    if (token != verifyToken || isFinishing || isDestroyed) return
    verifying = false
    handler.removeCallbacks(verifyDeadline)
    val now = System.currentTimeMillis()
    val ms = now - started
    if (!ok || HodlStore.isStale(this, now)) {
      failOpen("verify_fail")
      return
    }
    if (now <= HodlStore.unlockedUntil(this)) {
      // The fresh price crossed the threshold: the apps are unlocked, let this one through.
      HodlStore.log(this, "verify_unlocked", "pkg=$pkg ms=$ms")
      finish()
      return
    }
    HodlStore.log(this, "verify_ok", "pkg=$pkg ms=$ms")
    render()
  }

  private fun failOpen(reason: String) {
    HodlStore.log(this, "failopen", "pkg=$pkg src=$reason")
    try {
      Toast.makeText(applicationContext, "Hodl Mode couldn't check your bag — opening", Toast.LENGTH_SHORT).show()
    } catch (ignored: Throwable) {
    }
    finish()
  }

  private fun renderChecking() {
    val fg = Color.parseColor("#F4EFE6")
    val muted = Color.parseColor("#A8A39A")
    val root =
      LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        setBackgroundColor(Color.parseColor("#111111"))
        setPadding(dp(28), dp(48), dp(28), dp(48))
      }
    root.addView(text("Pause.", 44f, fg, bold = true))
    root.addView(text("You opened ${appLabel()}.", 20f, fg))
    root.addView(text("Checking your bag…", 18f, muted))
    setContentView(root)
  }

  override fun onPause() {
    handler.removeCallbacks(staleWatch)
    super.onPause()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    goHome()
  }

  private fun readIntent(i: Intent?) {
    pkg = i?.getStringExtra(EXTRA_PKG) ?: ""
    detectedAt = i?.getLongExtra(EXTRA_DETECTED_AT, 0L) ?: 0L
  }

  private fun isDemo() = pkg == HodlStore.DEMO_PACKAGE

  private fun appLabel(): String {
    if (isDemo()) return "Phantom (demo)"
    return try {
      val info = packageManager.getApplicationInfo(pkg, 0)
      packageManager.getApplicationLabel(info).toString()
    } catch (ignored: Exception) {
      KNOWN_LABELS[pkg] ?: pkg
    }
  }

  private fun dp(v: Int): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

  private fun text(value: String, sizeSp: Float, color: Int, bold: Boolean = false): TextView =
    TextView(this).apply {
      text = value
      setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
      setTextColor(color)
      if (bold) typeface = Typeface.DEFAULT_BOLD
      setPadding(0, dp(6), 0, dp(6))
    }

  private fun button(label: String, filled: Boolean, onClick: () -> Unit): Button =
    Button(this).apply {
      text = label
      isAllCaps = false
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      setTextColor(if (filled) Color.parseColor("#111111") else Color.parseColor("#F4EFE6"))
      background =
        GradientDrawable().apply {
          cornerRadius = dp(14).toFloat()
          if (filled) setColor(Color.parseColor("#F4EFE6")) else setStroke(dp(1), Color.parseColor("#77F4EFE6"))
        }
      minHeight = dp(56)
      setOnClickListener { onClick() }
      layoutParams =
        LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
          topMargin = dp(12)
        }
    }

  private fun render() {
    val fg = Color.parseColor("#F4EFE6")
    val muted = Color.parseColor("#A8A39A")
    val now = System.currentTimeMillis()
    val last = HodlStore.lastUsd(this)
    val move = HodlStore.movePct(this)
    val checkedAt = HodlStore.lastCheckAt(this)

    val priceLine =
      if (last > 0) {
        val moveText = if (move != null) String.format(Locale.US, "%+.2f", move) else "0.00"
        String.format(Locale.US, "SOL $%.2f (%s%% since you locked)", last, moveText)
      } else {
        "SOL price not checked yet"
      }
    val checkedLine =
      if (checkedAt > 0) "Last checked ${(now - checkedAt) / 60_000} min ago" else "Not checked yet"

    val root =
      LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        setBackgroundColor(Color.parseColor("#111111"))
        setPadding(dp(28), dp(48), dp(28), dp(48))
      }
    root.addView(text("Pause.", 44f, fg, bold = true))
    root.addView(text("You opened ${appLabel()}.", 20f, fg))
    root.addView(text(priceLine, 18f, fg))
    root.addView(text(checkedLine, 15f, muted))
    root.addView(text("Nothing to do.", 20f, fg).apply { setPadding(0, dp(18), 0, dp(18)) })
    root.addView(button("Go back", filled = true) { goHome() })
    root.addView(
      button("Open anyway (deliberate)", filled = false) {
        HodlStore.setUnlockedUntil(this, System.currentTimeMillis() + HodlStore.UNLOCK_MS)
        HodlStore.log(this, "open_anyway", "pkg=$pkg")
        finish()
      },
    )
    setContentView(root)
  }

  private fun goHome() {
    HodlStore.log(this, "go_back", "pkg=$pkg")
    try {
      startActivity(
        Intent(Intent.ACTION_MAIN).apply {
          addCategory(Intent.CATEGORY_HOME)
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        },
      )
    } catch (ignored: Exception) {
    }
    finish()
  }

  companion object {
    const val EXTRA_PKG = "pkg"
    const val EXTRA_DETECTED_AT = "detectedAt"
    const val EXTRA_STALE_AT_DETECT = "staleAtDetect"

    val KNOWN_LABELS =
      mapOf(
        "app.phantom" to "Phantom",
        "com.solflare.mobile" to "Solflare",
        "ag.jup.mobile" to "Jupiter",
        "ag.jup.jupiter.android" to "Jupiter",
        "com.dexscreener" to "DEX Screener",
        "com.dexscreener.android" to "DEX Screener",
        "org.telegram.messenger" to "Telegram",
      )
  }
}
