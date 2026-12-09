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
import java.util.Locale

/** Plain native lock card (no React Native) so it can appear within a second of the locked app. */
class HodlLockActivity : Activity() {
  private val handler = Handler(Looper.getMainLooper())
  private var pkg: String = ""
  private var detectedAt = 0L
  private var shownLogged = false

  private val staleWatch =
    object : Runnable {
      override fun run() {
        // Never trap the user: if the watcher goes quiet while the card is up, step aside.
        if (!isDemo() && HodlStore.isStale(this@HodlLockActivity)) {
          HodlStore.log(this@HodlLockActivity, "failopen", "pkg=$pkg src=card_open")
          finish()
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
      HodlStore.log(this, "failopen", "pkg=$pkg src=card_create")
      finish()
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
      HodlStore.log(this, "failopen", "pkg=$pkg src=card_new_intent")
      finish()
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
